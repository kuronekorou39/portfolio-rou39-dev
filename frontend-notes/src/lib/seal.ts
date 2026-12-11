/**
 * メモ API(/m/*)の本文を、経路上で読めないように包む(サーバ側は backend/src/lib/notes/transport.ts)。
 *
 * HTTPS を終端して中身を見るプロキシにもトークン・PIN・本文が見えないよう、その内側で
 * もう一段暗号化する。画面ごとに使い捨ての P-256 鍵を作り、サーバ公開鍵と ECDH して
 * HKDF-SHA256 で AES-256-GCM 鍵を得る。経路に出るのは公開鍵と暗号文だけ。
 * 秘密鍵は取り出せない形(extractable: false)で作り、どこにも保存しない。
 *
 * 暗号化できない環境では平文に落とさず失敗させる(黙って平文で送ると意味が無い)。
 */

const INFO = new TextEncoder().encode('stash-notes transport v1');
const REQ_AAD = 'req:';
const RES_AAD = 'res:';
const SERVER_KEY_STORAGE = 'notes_transport_key';

interface ServerKey {
  kid: string;
  pub: string; // base64(非圧縮 65 バイト)
}

interface Session {
  kid: string;
  epk: string;
  key: CryptoKey;
}

function toB64(bytes: Uint8Array): string {
  let s = '';
  const CHUNK = 0x8000; // 大きな本文で引数上限を超えないよう分けて変換する
  for (let i = 0; i < bytes.length; i += CHUNK) {
    s += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(s);
}

function fromB64(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function fetchServerKey(baseUrl: string): Promise<ServerKey> {
  const res = await fetch(`${baseUrl}/m/key`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`transport key ${res.status}`);
  const k = (await res.json()) as ServerKey;
  try {
    localStorage.setItem(SERVER_KEY_STORAGE, JSON.stringify(k));
  } catch {
    /* 覚えられなくても毎回取るだけ */
  }
  return k;
}

function rememberedServerKey(): ServerKey | null {
  try {
    const s = localStorage.getItem(SERVER_KEY_STORAGE);
    return s ? (JSON.parse(s) as ServerKey) : null;
  } catch {
    return null;
  }
}

async function makeSession(server: ServerKey): Promise<Session> {
  const subtle = crypto.subtle;
  const mine = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  const epk = new Uint8Array(await subtle.exportKey('raw', mine.publicKey));
  const spk = fromB64(server.pub);
  const serverPub = await subtle.importKey('raw', spk, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = await subtle.deriveBits({ name: 'ECDH', public: serverPub }, mine.privateKey, 256);
  const hkdf = await subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey']);
  const salt = new Uint8Array(epk.length + spk.length);
  salt.set(epk);
  salt.set(spk, epk.length);
  const key = await subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt, info: INFO },
    hkdf,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
  return { kid: server.kid, epk: toB64(epk), key };
}

let sessionP: Promise<Session> | null = null;

function session(baseUrl: string, refresh = false): Promise<Session> {
  if (!sessionP || refresh) {
    const p = (async () => {
      const known = refresh ? null : rememberedServerKey();
      return makeSession(known ?? (await fetchServerKey(baseUrl)));
    })();
    p.catch(() => {
      if (sessionP === p) sessionP = null; // 失敗は覚えない(次のリクエストで作り直す)
    });
    sessionP = p;
  }
  return sessionP;
}

async function seal(s: Session, path: string, plain: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(REQ_AAD + path) },
    s.key,
    new TextEncoder().encode(plain),
  );
  return JSON.stringify({ v: 1, kid: s.kid, epk: s.epk, iv: toB64(iv), ct: toB64(new Uint8Array(ct)) });
}

async function unseal(s: Session, path: string, env: { iv: string; ct: string }): Promise<string> {
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromB64(env.iv), additionalData: new TextEncoder().encode(RES_AAD + path) },
    s.key,
    fromB64(env.ct),
  );
  return new TextDecoder().decode(plain);
}

/**
 * 本文を暗号化して POST し、応答を復号して返す。戻り値は平文の Response 相当
 * (status と JSON 本文)。サーバの鍵が変わっていたら(unknown_kid)一度だけ取り直す。
 */
export async function sealedFetch(
  baseUrl: string,
  path: string,
  plainBody: string,
  init: RequestInit,
): Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }> {
  for (let attempt = 0; ; attempt++) {
    const s = await session(baseUrl, attempt > 0);
    const res = await fetch(`${baseUrl}${path}`, { ...init, body: await seal(s, path, plainBody) });
    const body = (await res.json().catch(() => ({}))) as { sealed?: { iv: string; ct: string }; error?: string };
    if (res.status === 400 && body.error === 'unknown_kid' && attempt === 0) continue;
    // 暗号化層より手前(WAF・API Gateway)で返った応答は封筒に入っていない。中身は無いのでそのまま扱う
    const plain = body.sealed ? JSON.parse(await unseal(s, path, body.sealed)) : body;
    return { ok: res.ok, status: res.status, json: async () => plain };
  }
}

/** 封筒込みの本文の大きさ(keepalive の上限判定用)。base64 で約 4/3 倍 + 鍵等の固定分。 */
export function sealedSize(plainBody: string): number {
  return Math.ceil((new Blob([plainBody]).size + 16) / 3) * 4 + 256;
}
