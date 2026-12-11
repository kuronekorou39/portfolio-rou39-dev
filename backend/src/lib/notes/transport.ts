import { createCipheriv, createDecipheriv, createECDH, createHash, createHmac, hkdfSync, randomBytes } from 'crypto';
import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { badRequest } from '../response';
import { ipHashBaseKey } from './access-log';
import { noStore } from './http';

/**
 * メモ API(/m/*)の本文を、経路上で読めないように包む層(2026-12)。
 *
 * 目的は「通信を覗き見るプロキシ」から中身を隠すこと。HTTPS は TLS を終端して中身を見る
 * プロキシ(社内の検査プロキシ、ルート証明書を入れた端末)の前では素通しになるため、
 * その内側でもう一段暗号化する。運営者(サーバ)は従来どおり読める。
 *
 * 方式: サーバの固定 P-256 鍵 × 端末が画面ごとに作る使い捨て鍵で ECDH し、
 *   key = HKDF-SHA256(共有秘密, salt = 端末公開鍵 || サーバ公開鍵, info = INFO)
 * で AES-256-GCM 鍵を得る。経路に出るのは公開鍵と暗号文だけ。AAD にパスを入れて、
 * 別エンドポイントへの付け替えを防ぐ。応答も同じ鍵で暗号化する(409 のサーバ内容等も含む)。
 *
 * 限界: 配信する JS 自体を書き換える「能動的な」中間者には効かない(ブラウザの仕組み上、
 * 何をしても防げない)。また同じ封筒をそのまま送り直す再送は弾かない(保存は version の
 * 楽観ロックで 409 になり、応答は再送者には読めないので実害が小さい)。
 *
 * サーバ秘密鍵は Secret を増やさず(固定費)、既存の notes/ip-hash-secret から用途ラベル付きの
 * HMAC で派生する。秘密が変わると公開鍵も変わるが、端末は unknown_kid を見て取り直す。
 */
const INFO = Buffer.from('stash-notes transport v1');
const REQ_AAD = 'req:';
const RES_AAD = 'res:';
const IV_LEN = 12;
const TAG_LEN = 16;

interface ServerKey {
  ecdhPriv: Buffer;
  pub: Buffer; // 非圧縮 65 バイト
  kid: string;
}

let cachedKey: Promise<ServerKey> | null = null;

function serverKey(): Promise<ServerKey> {
  if (!cachedKey) {
    const p = ipHashBaseKey().then((base) => {
      const ecdhPriv = createHmac('sha256', base).update('notes-transport-key-v1').digest();
      const ecdh = createECDH('prime256v1');
      ecdh.setPrivateKey(ecdhPriv); // 32 バイトが曲線の位数以上になる確率は約 2^-32
      const pub = ecdh.getPublicKey();
      const kid = createHash('sha256').update(pub).digest('hex').slice(0, 16);
      return { ecdhPriv, pub, kid };
    });
    p.catch(() => {
      if (cachedKey === p) cachedKey = null;
    });
    cachedKey = p;
  }
  return cachedKey;
}

/** 公開鍵(端末が暗号化に使う)。 */
export async function transportPublicKey(): Promise<{ kid: string; pub: string }> {
  const k = await serverKey();
  return { kid: k.kid, pub: k.pub.toString('base64') };
}

// 同じ画面からの連続リクエストは同じ端末鍵で来るので、導出結果を覚えておく(上限はサニティ値)
const SESSION_CACHE_MAX = 500;
const sessionKeys = new Map<string, Buffer>();

async function sessionKey(epkB64: string): Promise<Buffer> {
  const hit = sessionKeys.get(epkB64);
  if (hit) return hit;
  const k = await serverKey();
  const epk = Buffer.from(epkB64, 'base64');
  const ecdh = createECDH('prime256v1');
  ecdh.setPrivateKey(k.ecdhPriv);
  const shared = ecdh.computeSecret(epk); // 不正な点ならここで例外
  const key = Buffer.from(hkdfSync('sha256', shared, Buffer.concat([epk, k.pub]), INFO, 32));
  if (sessionKeys.size >= SESSION_CACHE_MAX) sessionKeys.clear();
  sessionKeys.set(epkB64, key);
  return key;
}

function decrypt(key: Buffer, ivB64: string, ctB64: string, aad: string): string {
  const iv = Buffer.from(ivB64, 'base64');
  const data = Buffer.from(ctB64, 'base64');
  if (iv.length !== IV_LEN || data.length < TAG_LEN) throw new Error('bad envelope');
  const d = createDecipheriv('aes-256-gcm', key, iv);
  d.setAAD(Buffer.from(aad));
  d.setAuthTag(data.subarray(data.length - TAG_LEN));
  return Buffer.concat([d.update(data.subarray(0, data.length - TAG_LEN)), d.final()]).toString('utf8');
}

function encrypt(key: Buffer, plain: string, aad: string): { iv: string; ct: string } {
  const iv = randomBytes(IV_LEN);
  const c = createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final(), c.getAuthTag()]);
  return { iv: iv.toString('base64'), ct: ct.toString('base64') };
}

interface Envelope {
  v: 1;
  kid: string;
  epk: string;
  iv: string;
  ct: string;
}

function asEnvelope(body: string | null): Envelope | null {
  if (!body) return null;
  let o: unknown;
  try {
    o = JSON.parse(body);
  } catch {
    return null;
  }
  const e = o as Partial<Envelope>;
  return e && e.v === 1 && typeof e.kid === 'string' && typeof e.epk === 'string' &&
    typeof e.iv === 'string' && typeof e.ct === 'string'
    ? (e as Envelope)
    : null;
}

type Handler = (event: APIGatewayProxyEvent) => Promise<APIGatewayProxyResult>;

/**
 * ハンドラを暗号化層で包む。封筒で来たら復号して中身を渡し、応答も暗号化して返す。
 * 封筒でない(平文の)リクエストはそのまま通す(SW にキャッシュされた旧版の画面を壊さないため)。
 */
export function sealed(inner: Handler): Handler {
  // 包むのはモジュール読み込み時なので、ここで鍵の取得を init フェーズに先行させる
  void serverKey().catch(() => {});
  return async (event) => {
    const env = asEnvelope(event.body);
    if (!env) return inner(event);

    const path = event.resource; // 例: /m/tabs/save(CloudFront が /api を剥がした後のパス)
    let key: Buffer;
    let plain: string;
    try {
      const k = await serverKey();
      if (env.kid !== k.kid) return noStore(badRequest('unknown_kid')); // 鍵が変わった。端末が取り直す
      key = await sessionKey(env.epk);
      plain = decrypt(key, env.iv, env.ct, REQ_AAD + path);
    } catch (err) {
      console.warn('transport: unseal failed:', (err as Error)?.message);
      return noStore(badRequest('bad_envelope'));
    }

    const res = await inner({ ...event, body: plain });
    return {
      ...res,
      headers: { ...res.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ sealed: encrypt(key, res.body ?? '', RES_AAD + path) }),
    };
  };
}
