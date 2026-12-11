import { Fragment, createContext, useContext, useRef, useState } from 'react';
import type { ReactNode, CSSProperties } from 'react';
import SectionLabel from '../components/bar/SectionLabel';
import Ornament from '../components/bar/Ornament';
import { useIsNarrow } from '../lib/useIsNarrow';

/**
 * はじめての送金ガイド。図・表・カード中心。文章は最小限。
 * ステップ番号は概要(1買う/2送る/3受け取る)と説明アコーディオンを一致させる。
 * 概要の矩形はボタンで、押すと該当ステップを開いてそこまでスクロールする(revealStep)。
 * アイコン・擬似スクショはすべてインライン SVG / DOM(外部リクエストなし=CSP 準拠)。
 * 比較表は狭い画面(<=720px)でもセル内で折り返して収める(CmpTable)。
 * 個人情報はページに書かない(第三者登録が要る人は contact 経由=案B)。手数料等の変動値は断定しない。
 */

const CONTACT = 'contact@rou39.com';
const CONTACT_MAILTO = 'mailto:' + CONTACT + '?subject=' + encodeURIComponent('uraneko 送金について');

// 擬似スクショに出す見本の注文。実在の注文ではない(アドレスは伏せ字=誤送金を防ぐ)。
const SAMPLE = {
  jpy: '12,000',
  amount: '0.00031250',
  address: 'bc1q' + '●'.repeat(34),
};

// ---------- コインアイコン(インライン SVG) ----------
function CoinIcon({ coin, size = 30 }: { coin: 'btc' | 'ltc'; size?: number }) {
  const isBtc = coin === 'btc';
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label={isBtc ? 'Bitcoin' : 'Litecoin'}>
      <circle cx="16" cy="16" r="16" fill={isBtc ? '#F7931A' : '#345D9D'} />
      <g transform={isBtc ? 'rotate(-8 16 16)' : ''}>
        <text x="16" y="16" textAnchor="middle" dominantBaseline="central" fontFamily="Arial, Helvetica, sans-serif" fontWeight="700" fontSize="19" fill="#fff">
          {isBtc ? '₿' : 'Ł'}
        </text>
      </g>
    </svg>
  );
}

// ---------- 図記号(インライン SVG・線画で統一) ----------
const GLYPH = 'var(--color-gold-bright)';
// 取引所=温色 / ウォレット=寒色 で色分け(役割カード・比較見出し・ルート図で共通)。
// 円・送金先は「どのルートも共通の端点」なので中立色のまま。色が付くのは中間の2つだけ。
const EXCHANGE = { fg: '#caa25a', line: 'rgba(202,162,90,0.55)', wash: 'rgba(202,162,90,0.08)' };
const WALLET = { fg: '#6aa0b8', line: 'rgba(106,160,184,0.55)', wash: 'rgba(106,160,184,0.08)' };
// 番号ふせん(①②③…)の色。灰より視認しやすい温かい金にする。
const PIN_BG = '#d6b76e';

// STEP 2 / 送金先。QR の見た目(ファインダ3つ + データ)を記号化したもの。
function QrIcon({ size = 26, color = GLYPH }: { size?: number; color?: string }) {
  const finder = (x: number, y: number) => (
    <Fragment key={`${x}-${y}`}>
      <rect x={x + 0.9} y={y + 0.9} width={8.2} height={8.2} fill="none" stroke={color} strokeWidth={1.8} />
      <rect x={x + 3.5} y={y + 3.5} width={3} height={3} fill={color} />
    </Fragment>
  );
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label="QR コード">
      {finder(1, 1)}
      {finder(21, 1)}
      {finder(1, 21)}
      <g fill={color}>
        <rect x={14} y={2} width={3} height={3} />
        <rect x={14} y={8} width={3} height={3} />
        <rect x={2} y={14} width={3} height={3} />
        <rect x={8} y={14} width={3} height={3} />
        <rect x={14} y={14} width={3} height={3} />
        <rect x={20} y={14} width={3} height={3} />
        <rect x={27} y={14} width={3} height={3} />
        <rect x={20} y={20} width={4} height={4} />
        <rect x={27} y={21} width={3} height={3} />
        <rect x={21} y={27} width={3} height={3} />
        <rect x={26} y={26} width={4} height={4} />
      </g>
    </svg>
  );
}

// STEP 3。動画ファイル + 下向き矢印で「作品が手元に落ちてくる」を表す。
function VideoDownloadIcon({ size = 26, color = GLYPH }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label="動画ファイルのダウンロード">
      <g fill="none" stroke={color} strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round">
        {/* 動画ファイル(右上は角折れ) */}
        <path d="M7 2 H19 L25 8 V18 H7 Z" />
        <path d="M19 2 V8 H25" />
        {/* ダウンロード矢印 */}
        <path d="M16 20 V29" />
        <path d="M11.5 24.5 L16 29 L20.5 24.5" />
      </g>
      {/* 再生マーク */}
      <path d="M13 8 L19 11.5 L13 15 Z" fill={color} />
    </svg>
  );
}

// 取引所 = 円で買う・換金する場所。古典的な両替所(破風と列柱)。
function ExchangeIcon({ size = 26, color = GLYPH }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label="取引所">
      <g fill="none" stroke={color} strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round">
        <path d="M16 4 L29 11.5 H3 Z" />
        <path d="M8 14 V24 M16 14 V24 M24 14 V24" />
        <path d="M4.5 24.5 H27.5 M2.5 28.5 H29.5" />
      </g>
    </svg>
  );
}

// ウォレット = 持つ・送る道具。札入れ(仕切りとカードスロット)。
function WalletIcon({ size = 26, color = GLYPH }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label="ウォレット">
      <g fill="none" stroke={color} strokeWidth={1.8} strokeLinejoin="round">
        <rect x="3" y="8" width="26" height="18" />
        <path d="M3 13 H29" />
        <rect x="19.5" y="16" width="9.5" height="5.5" />
      </g>
    </svg>
  );
}

// 円。取引所に入っていく側を表す。
function YenIcon({ size = 26, color = GLYPH }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label="日本円">
      <circle cx="16" cy="16" r="13.5" fill="none" stroke={color} strokeWidth={1.8} />
      <text x="16" y="16" textAnchor="middle" dominantBaseline="central" fontFamily="Arial, Helvetica, sans-serif" fontWeight="700" fontSize="17" fill={color}>
        ¥
      </text>
    </svg>
  );
}

/**
 * 取引所・ウォレットの識別タイル。公式ロゴは使わず、頭文字 + 各社サイトの印象に寄せた色で描く
 * (=第三者の商標画像を同梱しない)。色は行を見分けるためのもので、正確なブランド指定色ではない。
 */
const BRAND = {
  gmo: { mark: 'G', color: '#0b5fa5' },
  coincheck: { mark: 'C', color: '#1667d4' },
  bitflyer: { mark: 'bF', color: '#27406e' },
  bitbank: { mark: 'b', color: '#0f8a7e' },
  trust: { mark: 'T', color: '#3375bb' },
  exodus: { mark: 'E', color: '#6b4de6' },
  metamask: { mark: 'M', color: '#e2761b' },
  ledger: { mark: 'L', color: '#4b4b57' },
} as const;

function BrandRow({ brand, name }: { brand: { mark: string; color: string }; name: string }) {
  const size = 18;
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <span
        aria-hidden
        style={{
          display: 'inline-grid',
          placeItems: 'center',
          width: size,
          height: size,
          flexShrink: 0,
          background: brand.color,
          border: '1px solid rgba(255,255,255,0.16)',
          color: '#fff',
          fontFamily: 'var(--font-sans)',
          fontWeight: 700,
          fontSize: brand.mark.length > 1 ? 8 : 10,
          lineHeight: 1,
        }}
      >
        {brand.mark}
      </span>
      <span style={{ minWidth: 0 }}>{name}</span>
    </span>
  );
}

/**
 * 擬似スクショ用の QR 風パターン。実データを持たないので読み取っても何も出ない
 * (本物の QR は注文ごとに決済ページが生成する)。式で決めるので毎回同じ見た目になる。
 */
function FakeQr({ size = 96 }: { size?: number }) {
  const n = 21;
  const inFinder = (x: number, y: number) =>
    (x < 8 && y < 8) || (x > n - 9 && y < 8) || (x < 8 && y > n - 9);
  const modules: ReactNode[] = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (inFinder(x, y)) continue;
      if ((x * 5 + y * 11 + ((x * y) % 7)) % 3 === 0) {
        modules.push(<rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} />);
      }
    }
  }
  const finder = (x: number, y: number) => (
    <Fragment key={`f${x}-${y}`}>
      <rect x={x + 0.5} y={y + 0.5} width={6} height={6} fill="none" stroke="#0a0a0b" strokeWidth={1} />
      <rect x={x + 2} y={y + 2} width={3} height={3} />
    </Fragment>
  );
  return (
    <svg
      width={size}
      height={size}
      viewBox="-2 -2 25 25"
      role="img"
      aria-label="送金先 QR(見本)"
      style={{ background: '#fff', display: 'block', flexShrink: 0, borderRadius: 2 }}
    >
      <g fill="#0a0a0b">
        {modules}
        {finder(0, 0)}
        {finder(14, 0)}
        {finder(0, 14)}
      </g>
    </svg>
  );
}

// ---------- 小物 ----------
function Accordion({
  n,
  title,
  defaultOpen = false,
  open: openProp,
  onToggle,
  anchorRef,
  children,
}: {
  n?: string;
  title: string;
  defaultOpen?: boolean;
  /** 渡すと開閉を親が持つ(概要の矩形から開けるようにするため)。省略時は自前で持つ。 */
  open?: boolean;
  onToggle?: () => void;
  anchorRef?: (el: HTMLDivElement | null) => void;
  children: ReactNode;
}) {
  const [openState, setOpenState] = useState(defaultOpen);
  const open = openProp ?? openState;
  const toggle = onToggle ?? (() => setOpenState((o) => !o));
  return (
    <div ref={anchorRef} style={{ borderTop: '1px solid var(--faint)' }}>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        style={{ width: '100%', background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 12, padding: '16px 4px', textAlign: 'left' }}
      >
        {n && <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, letterSpacing: 2, color: 'var(--color-gold)', minWidth: 48 }}>{n}</span>}
        <span style={{ flex: 1, fontFamily: 'var(--font-serif-jp)', fontSize: n ? 16 : 14, fontWeight: 400, letterSpacing: n ? 3 : 1, color: 'var(--color-fg)' }}>{title}</span>
        <span style={{ color: 'var(--color-gold)', fontSize: 13, transform: open ? 'rotate(90deg)' : 'none', transition: 'transform .2s' }}>▸</span>
      </button>
      {open && (
        <div className="anim-soft" style={{ padding: '0 4px 22px', fontFamily: 'var(--font-serif-jp)', fontSize: 13.5, lineHeight: 2, color: 'var(--muted)', fontWeight: 400 }}>
          {children}
        </div>
      )}
    </div>
  );
}

function Sub({ children }: { children: ReactNode }) {
  return <div style={{ fontFamily: 'var(--font-serif-jp)', fontSize: 13.5, letterSpacing: 1, color: 'var(--color-fg)', margin: '16px 0 6px' }}>■ {children}</div>;
}

function Warn({ children }: { children: ReactNode }) {
  return (
    <div style={{ margin: '14px 0', padding: '12px 14px', border: '1px solid rgba(168,67,63,0.4)', background: 'rgba(168,67,63,0.06)', fontSize: 13, lineHeight: 1.9, color: 'var(--color-fg)' }}>
      ⚠ {children}
    </div>
  );
}

function Head({ label, title }: { label: string; title: string }) {
  return (
    <div style={{ marginTop: 44, marginBottom: 14 }}>
      <SectionLabel style={{ marginBottom: 6 }}>— {label}</SectionLabel>
      <h2 style={{ fontFamily: 'var(--font-serif-jp)', fontSize: 'clamp(18px, 4.5vw, 22px)', fontWeight: 300, letterSpacing: 3, margin: 0, color: 'var(--color-fg)' }}>{title}</h2>
    </div>
  );
}

function Mk({ good, children }: { good?: boolean; children: ReactNode }) {
  return <span style={{ color: good ? 'var(--color-gold-bright)' : 'var(--dim)' }}>{children}</span>;
}

// ---------- 擬似スクショ(実画面を JSX で再現し、番号で指し示す) ----------
function Shot({ title, caption, children }: { title: string; caption?: ReactNode; children: ReactNode }) {
  return (
    <figure style={{ margin: '12px 0 6px' }}>
      <div style={{ border: '1px solid rgba(168,166,158,0.3)', background: 'var(--color-deep)' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '7px 10px',
            borderBottom: '1px solid rgba(168,166,158,0.18)',
            fontFamily: 'var(--font-mono)',
            fontSize: 10,
            letterSpacing: 2,
            color: 'var(--dim)',
          }}
        >
          <span aria-hidden style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
            {[0, 1, 2].map((i) => (
              <span key={i} style={{ width: 5, height: 5, border: '1px solid rgba(168,166,158,0.45)' }} />
            ))}
          </span>
          {title}
        </div>
        <div style={{ padding: '16px 14px' }}>{children}</div>
      </div>
      {caption && (
        <figcaption style={{ fontSize: 11, lineHeight: 1.8, color: 'var(--dim)', marginTop: 6 }}>{caption}</figcaption>
      )}
    </figure>
  );
}

// 擬似スクショ上の番号ふせん。PinShot の中ではボタンになり、押すとその番号の説明だけを出す
// (説明を全部並べると文字の壁になるので、1つずつ見せる)。
type PinNote = { n: number; t: string; d: ReactNode };
const PinCtx = createContext<{ active: number; select: (n: number) => void } | null>(null);

const pinBase: CSSProperties = {
  display: 'inline-grid',
  placeItems: 'center',
  width: 18,
  height: 18,
  flexShrink: 0,
  borderRadius: '50%',
  background: PIN_BG,
  color: 'var(--color-deep)',
  fontFamily: 'var(--font-mono)',
  fontSize: 10,
  fontWeight: 700,
  lineHeight: 1,
};

function Pin({ n, style }: { n: number; style?: CSSProperties }) {
  const ctx = useContext(PinCtx);
  if (!ctx) return <span style={{ ...pinBase, ...style }}>{n}</span>;
  const on = ctx.active === n;
  return (
    <button
      type="button"
      onClick={() => ctx.select(n)}
      aria-pressed={on}
      aria-label={`説明 ${n} を見る`}
      // 未選択のふせんは外周がゆっくり広がり、押せることを示す
      className={on ? undefined : 'pin-ping'}
      style={{
        ...pinBase,
        border: 'none',
        padding: 0,
        cursor: 'pointer',
        position: 'relative',
        opacity: on ? 1 : 0.75,
        boxShadow: on ? '0 0 0 3px rgba(214,183,110,0.35)' : 'none',
        ...style,
      }}
    >
      {n}
    </button>
  );
}

function PinShot({ title, caption, notes, children }: { title: string; caption?: ReactNode; notes: PinNote[]; children: ReactNode }) {
  const [active, setActive] = useState(notes[0].n);
  const note = notes.find((x) => x.n === active) ?? notes[0];
  return (
    <PinCtx.Provider value={{ active, select: setActive }}>
      <Shot title={title} caption={caption}>
        {children}
      </Shot>
      <div
        key={note.n}
        className="anim-soft"
        style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '10px 12px', borderLeft: `2px solid ${PIN_BG}`, background: 'rgba(214,183,110,0.05)', margin: '4px 0 6px' }}
      >
        <span style={{ ...pinBase, marginTop: 3 }}>{note.n}</span>
        <div style={{ flex: 1, minWidth: 0, fontSize: 13, lineHeight: 1.8, color: 'var(--muted)' }}>
          <b style={{ color: 'var(--color-fg)', fontWeight: 500 }}>{note.t}</b>
          <br />
          {note.d}
        </div>
      </div>
      <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, letterSpacing: 1, color: 'var(--dim)', marginBottom: 6 }}>
        番号をタップで切り替え
      </div>
    </PinCtx.Provider>
  );
}

// 擬似スクショ内の入力欄(実画面の inputStyle に寄せた見た目のみのダミー)
function FakeField({ value, caret, style }: { value: string; caret?: boolean; style?: CSSProperties }) {
  return (
    <div
      style={{
        padding: '8px 10px',
        border: '1px solid rgba(168,166,158,0.25)',
        fontFamily: 'var(--font-mono)',
        fontSize: 11,
        letterSpacing: 1,
        color: 'var(--color-fg)',
        overflowWrap: 'anywhere',
        ...style,
      }}
    >
      {value}
      {caret && <span style={{ color: 'var(--color-gold)' }}> ▾</span>}
    </div>
  );
}

function FakeLabel({ children }: { children: ReactNode }) {
  return (
    <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, letterSpacing: 2, color: 'var(--color-gold)', margin: '12px 0 5px' }}>
      {children}
    </div>
  );
}

// ---------- ルート図 ----------
type NodeKind = 'yen' | 'exchange' | 'wallet' | 'dest';

const NODE_LABEL: Record<NodeKind, string> = {
  yen: '円',
  exchange: '取引所',
  wallet: 'ウォレット',
  dest: '送金先',
};

function NodeGlyph({ kind, size }: { kind: NodeKind; size: number }) {
  if (kind === 'yen') return <YenIcon size={size} />;
  if (kind === 'exchange') return <ExchangeIcon size={size} color={EXCHANGE.fg} />;
  if (kind === 'wallet') return <WalletIcon size={size} color={WALLET.fg} />;
  return <QrIcon size={size} />;
}

// 中間(取引所/ウォレット)だけ色付き。端点(円/送金先)は中立で、強調しない。
function nodeStyle(kind: NodeKind): { line: string; wash: string; fg: string } {
  if (kind === 'exchange') return EXCHANGE;
  if (kind === 'wallet') return WALLET;
  return { line: 'var(--faint)', wash: 'transparent', fg: 'var(--color-fg)' };
}

/**
 * 隣り合うノード間の矢印。行き来できる関係は両向き(↔)、片道は(→)。
 * ↔ = 円⇄取引所(買う/換金)、取引所⇄ウォレット(出し入れ)。
 * → = 送金先へ向かう最後の1本、および 円→ウォレット(ウォレットからは直接円に戻せない)。
 */
function arrowBetween(a: NodeKind, b: NodeKind): '↔' | '→' {
  if (a === 'yen' && b === 'exchange') return '↔';
  if (a === 'exchange' && b === 'wallet') return '↔';
  return '→';
}

/**
 * ルート1本を「記号の鎖」で表す。最長は4ノード(円→取引所→ウォレット→送金先)で、
 * これが 320px 幅でも1行に収まるよう、極狭(<=400px)ではノードと矢印を詰める。
 * 折り返すと矢印が行末で宙に浮き「送金先」が鎖から切れて見えるため、収めることを優先する
 * (flexWrap は万一収まらなかったときに横スクロールを出さないための保険)。
 */
function RouteCard({
  title,
  who,
  nodes,
  note,
  isNarrow,
  isTiny,
}: {
  title: string;
  who: string;
  nodes: NodeKind[];
  note: ReactNode;
  isNarrow: boolean;
  isTiny: boolean;
}) {
  const iconSize = isTiny ? 16 : isNarrow ? 18 : 22;
  return (
    <div style={{ border: '1px solid var(--faint)', background: 'var(--color-panel)', padding: isNarrow ? '14px 12px' : '16px 18px', marginBottom: 10 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
        <span style={{ fontFamily: 'var(--font-serif-jp)', fontSize: 14, letterSpacing: 2, color: 'var(--color-fg)' }}>{title}</span>
        <span style={{ fontFamily: 'var(--font-serif-jp)', fontSize: 10.5, letterSpacing: 1, color: 'var(--color-gold)', border: '1px solid rgba(168,166,158,0.3)', padding: '2px 7px' }}>
          {who}
        </span>
      </div>
      <div style={{ display: 'flex', alignItems: 'stretch', flexWrap: 'wrap', marginBottom: 10 }}>
        {nodes.map((kind, i) => {
          const ns = nodeStyle(kind);
          return (
            <Fragment key={`${kind}-${i}`}>
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 5,
                  padding: isTiny ? '7px 3px' : isNarrow ? '8px 5px' : '10px 8px',
                  minWidth: isTiny ? 40 : isNarrow ? 54 : 72,
                  border: `1px solid ${ns.line}`,
                  background: ns.wash,
                }}
              >
                <NodeGlyph kind={kind} size={iconSize} />
                <span style={{ fontFamily: 'var(--font-serif-jp)', fontSize: isTiny ? 9 : isNarrow ? 9.5 : 11, letterSpacing: isTiny ? 0 : 0.5, color: ns.fg, whiteSpace: 'nowrap' }}>
                  {NODE_LABEL[kind]}
                </span>
              </div>
              {i < nodes.length - 1 && (
                <span
                  aria-hidden
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    color: 'var(--color-gold)',
                    fontSize: isTiny ? 12 : 14,
                    padding: isTiny ? '0 2px' : isNarrow ? '0 4px' : '0 7px',
                  }}
                >
                  {arrowBetween(kind, nodes[i + 1])}
                </span>
              )}
            </Fragment>
          );
        })}
      </div>
      <div style={{ fontSize: 12, lineHeight: 1.8, color: 'var(--muted)' }}>{note}</div>
    </div>
  );
}

// ---------- 比較(表のまま維持。狭い画面はセル内で折り返す) ----------
const th: CSSProperties = {
  textAlign: 'left',
  fontFamily: 'var(--font-mono)',
  fontSize: 10,
  letterSpacing: 1,
  color: 'var(--color-gold)',
  padding: '9px 8px',
  borderBottom: '1px solid rgba(168,166,158,0.3)',
  whiteSpace: 'nowrap',
};
const td: CSSProperties = {
  fontSize: 12.5,
  fontWeight: 400,
  color: 'var(--muted)',
  padding: '10px 8px',
  borderBottom: '1px solid var(--faint)',
  verticalAlign: 'top',
  lineHeight: 1.7,
  overflowWrap: 'anywhere',
};
const tdName: CSSProperties = { ...td, color: 'var(--color-fg)' };

function CmpTable({ columns, rows }: { columns: string[]; rows: ReactNode[][] }) {
  // 表は表のまま維持。minWidth を持たせず、狭い画面ではセル内で折り返して収める
  // (横スクロールバーを出さない)。overflowX は万一の保険。
  return (
    <div style={{ overflowX: 'auto', margin: '6px 0' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: 'var(--font-serif-jp)' }}>
        <thead>
          <tr>{columns.map((c, i) => <th key={i} style={th}>{c}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, ri) => (
            <tr key={ri}>{r.map((c, ci) => <td key={ci} style={ci === 0 ? tdName : td}>{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * 概要の矩形 → 詳細アコーディオンへ。ヘッダー高ぶんの余白を空けて着地させる。
 * (Layout のヘッダーは position:sticky 指定だが、index.css の html/body の overflow-x:hidden で
 *  overflow-y が auto になり、現状は実際には貼り付かず流れて消える。貼り付くようになっても
 *  見出しが隠れないよう、この余白は確保しておく。)
 */
function scrollToAnchor(el: HTMLDivElement | null) {
  if (!el) return;
  const headerH = document.querySelector('header')?.getBoundingClientRect().height ?? 0;
  const top = window.scrollY + el.getBoundingClientRect().top - headerH - 12;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: Math.max(0, top), behavior: reduce ? 'auto' : 'smooth' });
}

// STEP 1 の分岐。「もう持っているか」だけを聞き、合うルートだけを見せる。
type Have = 'yes' | 'no' | null;

function Choice({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      style={{
        flex: 1,
        padding: '12px 10px',
        border: `1px solid ${on ? 'var(--color-gold-bright)' : 'rgba(168,166,158,0.35)'}`,
        background: on ? 'rgba(184,181,172,0.1)' : 'transparent',
        color: on ? 'var(--color-fg)' : 'var(--muted)',
        fontFamily: 'var(--font-serif-jp)',
        fontSize: 14,
        letterSpacing: 1,
        cursor: 'pointer',
        transition: 'background .15s, border-color .15s, color .15s',
      }}
    >
      {children}
    </button>
  );
}

const strong = { color: 'var(--color-fg)', fontWeight: 500 } as const;

export default function GuidePage() {
  const isNarrow = useIsNarrow();
  // 小型スマホ(iPhone SE 等)。4ノードのルート図を1行に収めるためだけの追加ブレークポイント。
  const isTiny = useIsNarrow(400);
  const arrow = isNarrow ? '↓' : '→';
  const [have, setHave] = useState<Have>(null);

  // STEP の開閉は概要の矩形からも操作するので親で持つ。初期は STEP 1 だけ開く。
  const [openSteps, setOpenSteps] = useState<Record<string, boolean>>({ '1': true });
  const stepRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const stepProps = (n: string) => ({
    open: !!openSteps[n],
    onToggle: () => setOpenSteps((s) => ({ ...s, [n]: !s[n] })),
    anchorRef: (el: HTMLDivElement | null) => {
      stepRefs.current[n] = el;
    },
  });

  // 概要の矩形は「開いて、そこへ送る」。閉じはしない(押して閉じると迷子になる)。
  function revealStep(n: string) {
    setOpenSteps((s) => ({ ...s, [n]: true }));
    requestAnimationFrame(() => scrollToAnchor(stepRefs.current[n]));
  }

  const steps = [
    {
      n: '1',
      t: '買う',
      d: 'BTC / LTC を用意',
      icon: (
        <>
          <CoinIcon coin="btc" size={22} />
          <CoinIcon coin="ltc" size={22} />
        </>
      ),
    },
    { n: '2', t: '送る', d: 'QR を読んで送金', icon: <QrIcon size={26} /> },
    { n: '3', t: '受け取る', d: '自動でダウンロード', icon: <VideoDownloadIcon size={26} /> },
  ];

  const exRows: ReactNode[][] = [
    [<BrandRow brand={BRAND.gmo} name="GMOコイン" />, '手数料が比較的安い', <Mk good>◎</Mk>],
    [<BrandRow brand={BRAND.coincheck} name="Coincheck" />, 'アプリが分かりやすい', <Mk good>◎</Mk>],
    [<BrandRow brand={BRAND.bitflyer} name="bitFlyer" />, 'BTC 取引量が国内トップ級', <Mk good>○</Mk>],
    [<BrandRow brand={BRAND.bitbank} name="bitbank" />, '取扱通貨が多い', <Mk good>○</Mk>],
  ];

  const wRows: ReactNode[][] = [
    [<BrandRow brand={BRAND.trust} name="Trust Wallet" />, 'スマホ', <Mk good>BTC・LTC</Mk>],
    [<BrandRow brand={BRAND.exodus} name="Exodus" />, 'スマホ / PC', <Mk good>BTC・LTC</Mk>],
    [<BrandRow brand={BRAND.metamask} name="MetaMask" />, 'スマホ / 拡張', <span style={{ color: 'var(--color-accent)' }}>BTC のみ</span>],
    [<BrandRow brand={BRAND.ledger} name="Ledger" />, '専用機器(有料)', <Mk good>BTC・LTC</Mk>],
  ];

  return (
    <div style={{ maxWidth: 780, margin: '0 auto' }}>
      {/* ヒーロー */}
      <SectionLabel style={{ marginBottom: 12 }}>— PAYMENT GUIDE</SectionLabel>
      <h1 style={{ fontFamily: 'var(--font-serif-jp)', fontSize: 'clamp(24px, 6vw, 34px)', fontWeight: 200, letterSpacing: 4, margin: '0 0 12px', color: 'var(--color-fg)' }}>
        はじめての送金ガイド
      </h1>
      <p style={{ fontFamily: 'var(--font-serif-jp)', fontSize: 14, lineHeight: 1.9, color: 'var(--muted)', margin: '0 0 28px' }}>
        支払いは BTC / LTC。<b style={strong}>3ステップ</b>で終わります。
      </p>

      {/* 3ステップ概要(矩形を押すと、その詳細を開いてそこまでスクロールする) */}
      <div className="anim-reveal" style={{ display: 'flex', flexDirection: isNarrow ? 'column' : 'row', alignItems: 'stretch' }}>
        {steps.map((s, i) => (
          <Fragment key={s.n}>
            <button
              type="button"
              onClick={() => revealStep(s.n)}
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: isNarrow ? 'row' : 'column',
                alignItems: 'center',
                gap: isNarrow ? 14 : 0,
                border: '1px solid var(--faint)',
                background: 'var(--color-panel)',
                padding: isNarrow ? '14px 16px' : '20px 16px',
                textAlign: isNarrow ? 'left' : 'center',
                font: 'inherit',
                color: 'inherit',
                cursor: 'pointer',
              }}
            >
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, letterSpacing: 3, color: 'var(--color-gold)', marginBottom: isNarrow ? 0 : 8, minWidth: isNarrow ? 44 : undefined }}>STEP {s.n}</div>
              <div style={{ flex: isNarrow ? 1 : undefined }}>
                <div style={{ fontFamily: 'var(--font-serif-jp)', fontSize: isNarrow ? 18 : 22, fontWeight: 300, letterSpacing: 4, color: 'var(--color-fg)', marginBottom: 4 }}>{s.t}</div>
                <div style={{ fontFamily: 'var(--font-serif-jp)', fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.7 }}>{s.d}</div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 8, height: 32, marginTop: isNarrow ? 0 : 12 }}>{s.icon}</div>
            </button>
            {i < steps.length - 1 && (
              <div aria-hidden style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-gold)', fontSize: 16, padding: isNarrow ? '4px 0' : '0 12px' }}>{arrow}</div>
            )}
          </Fragment>
        ))}
      </div>

      {/* 手順を詳しく */}
      <SectionLabel style={{ marginTop: 40, marginBottom: 2 }}>— 手順を詳しく</SectionLabel>
      <div>
        {/* STEP 1 買う:持っているかどうかで分岐 */}
        <Accordion n="STEP 1" title="買う" {...stepProps('1')}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
            <CoinIcon coin="btc" size={22} />
            <CoinIcon coin="ltc" size={22} />
            <span>
              BTC か LTC、<b style={strong}>どちらでも</b>払えます。
            </span>
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--dim)', marginBottom: 16 }}>LTC は着金が速め(約2.5分)。ETH・USDT などは未対応。</div>

          <Sub>もう持っていますか?</Sub>
          <div style={{ display: 'flex', gap: 10, margin: '8px 0 14px' }}>
            <Choice on={have === 'yes'} onClick={() => setHave('yes')}>持っている</Choice>
            <Choice on={have === 'no'} onClick={() => setHave('no')}>まだ持っていない</Choice>
          </div>

          {have === 'yes' && (
            <div className="anim-soft">
              <RouteCard
                title="ウォレットから送るだけ"
                who="いちばん速い"
                nodes={['wallet', 'dest']}
                note="取引所に置いたままでも、そこから直接送れます。"
                isNarrow={isNarrow}
                isTiny={isTiny}
              />
              <button
                type="button"
                onClick={() => revealStep('2')}
                style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: 'var(--font-mono)', fontSize: 11, letterSpacing: 2, color: 'var(--color-gold-bright)' }}
              >
                STEP 2「送る」へ →
              </button>
            </div>
          )}

          {have === 'no' && (
            <div className="anim-soft">
              <RouteCard
                title="取引所で買って、そのまま送る"
                who="はじめてならこれ"
                nodes={['yen', 'exchange', 'dest']}
                note={<>初回だけ<b style={strong}>本人確認</b>と<b style={strong}>送金審査</b>があります(数日かかることも)。</>}
                isNarrow={isNarrow}
                isTiny={isTiny}
              />
              <Accordion title="取引所をくらべる">
                <CmpTable columns={['取引所', '特徴', '初心者']} rows={exRows} />
                <div style={{ fontSize: 12, color: 'var(--dim)', lineHeight: 1.8, marginTop: 6 }}>
                  ※ 手数料・対応コインは変わるので各公式で確認を。左のタイルは目印で、公式ロゴではありません。
                </div>
              </Accordion>
              <Accordion title="自分のウォレットも使いたい">
                <RouteCard
                  title="取引所 → ウォレット → 送る"
                  who="慣れている人向け"
                  nodes={['yen', 'exchange', 'wallet', 'dest']}
                  note="ウォレットからの送金は審査がないぶん速い。円に戻せるのは取引所だけ。"
                  isNarrow={isNarrow}
                  isTiny={isTiny}
                />
                <CmpTable columns={['ウォレット', 'タイプ', '対応']} rows={wRows} />
              </Accordion>
            </div>
          )}
        </Accordion>

        {/* STEP 2 送る */}
        <Accordion n="STEP 2" title="送る" {...stepProps('2')}>
          <div>
            決済ページの <b style={strong}>QR を読む</b>だけ。送金先と数量が自動で入ります。
          </div>

          <Sub>決済ページ</Sub>
          <PinShot
            title="uraneko · 決済ページ(送金待ち)"
            notes={[
              { n: 1, t: '数量', d: '円ではなく BTC / LTC の数量。表示どおりそのまま送ります。' },
              { n: 2, t: 'QR', d: '送金先と数量が両方入っています。手入力のミスを防げます。' },
              { n: 3, t: '送金先アドレス', d: 'QR が使えないとき用。注文ごとに変わるので、必ずその画面のものを。' },
              { n: 4, t: '送金待ち', d: '送るとこの画面のまま自動で切り替わります。' },
            ]}
          >
            <SectionLabel style={{ marginBottom: 10 }}>— PAYMENT · 送金</SectionLabel>
            <div style={{ fontFamily: 'var(--font-serif-jp)', fontSize: 13, letterSpacing: 1, color: 'var(--color-fg)', marginBottom: 4 }}>
              BTC で ¥{SAMPLE.jpy} を送金
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 17, fontWeight: 300, color: 'var(--color-gold-bright)' }}>{SAMPLE.amount} BTC</span>
              <Pin n={1} />
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, marginBottom: 12 }}>
              <FakeQr size={96} />
              <Pin n={2} style={{ marginTop: 4 }} />
            </div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, letterSpacing: 2, color: 'var(--color-gold)' }}>送金先アドレス(BTC ネットワーク)</div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'stretch', marginTop: 6, flexWrap: 'wrap' }}>
              <code
                style={{
                  flex: '1 1 180px',
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11,
                  color: 'var(--color-fg)',
                  background: 'rgba(168,166,158,0.08)',
                  border: '1px solid rgba(168,166,158,0.25)',
                  padding: '8px 10px',
                  wordBreak: 'break-all',
                  lineHeight: 1.6,
                }}
              >
                {SAMPLE.address}
              </code>
              <span
                style={{
                  display: 'grid',
                  placeItems: 'center',
                  flex: '0 0 auto',
                  border: '1px solid rgba(214,183,110,0.5)',
                  color: 'var(--color-gold)',
                  fontFamily: 'var(--font-mono)',
                  fontSize: 10,
                  letterSpacing: 2,
                  padding: '0 14px',
                }}
              >
                コピー
              </span>
              <Pin n={3} style={{ alignSelf: 'center' }} />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 16, fontFamily: 'var(--font-mono)', fontSize: 10, letterSpacing: 2, color: 'var(--muted)' }}>
              <span className="wait-dot" style={{ width: 8, height: 8 }} />
              送金を待っています…
              <Pin n={4} />
            </div>
          </PinShot>

          <Sub>取引所 / ウォレットの送金画面</Sub>
          <PinShot
            title="送金画面(共通イメージ)"
            caption="※ 呼び方は各社で違います(「出金」「送付」など)。"
            notes={[
              { n: 5, t: '送付先の種類', d: '「プライベートウォレット」を選びます。' },
              { n: 6, t: '保有者', d: '「ご本人さま(自分)」を選べば、受取人の氏名は不要です。' },
              { n: 7, t: 'ネットワーク', d: 'BTC は Bitcoin、LTC は Litecoin。QR を読めば通常は自動です。' },
            ]}
          >
            <FakeLabel>送付先の種類</FakeLabel>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <FakeField value="プライベートウォレット" caret style={{ flex: '1 1 auto' }} />
              <Pin n={5} />
            </div>

            <FakeLabel>保有者</FakeLabel>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
              {[
                { label: '第三者', on: false },
                { label: 'ご本人さま', on: true },
              ].map((o) => (
                <span key={o.label} style={{ display: 'flex', alignItems: 'center', gap: 6, fontFamily: 'var(--font-serif-jp)', fontSize: 12, color: o.on ? 'var(--color-fg)' : 'var(--dim)' }}>
                  <span
                    aria-hidden
                    style={{
                      width: 12,
                      height: 12,
                      borderRadius: '50%',
                      border: `1px solid ${o.on ? 'var(--color-gold-bright)' : 'rgba(168,166,158,0.5)'}`,
                      display: 'grid',
                      placeItems: 'center',
                    }}
                  >
                    {o.on && <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--color-gold-bright)' }} />}
                  </span>
                  {o.label}
                </span>
              ))}
              <Pin n={6} />
            </div>

            <FakeLabel>宛先アドレス</FakeLabel>
            <FakeField value={SAMPLE.address} />

            <FakeLabel>通貨 / ネットワーク</FakeLabel>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <FakeField value="BTC · Bitcoin" caret style={{ flex: '1 1 auto' }} />
              <Pin n={7} />
            </div>

            <FakeLabel>数量</FakeLabel>
            <FakeField value={`${SAMPLE.amount} BTC`} />

            <div
              style={{
                marginTop: 14,
                padding: '9px 0',
                textAlign: 'center',
                border: '1px solid rgba(168,166,158,0.5)',
                fontFamily: 'var(--font-mono)',
                fontSize: 10,
                letterSpacing: 3,
                color: 'var(--color-gold-bright)',
              }}
            >
              送金する
            </div>
          </PinShot>

          {/* 事故につながる注意だけは、タップしなくても見える赤枠で残す */}
          <Warn>
            <b style={strong}>別のネットワーク(BEP-20 など)で送らない。</b>届かず、戻りません。
          </Warn>
          <Warn>
            <b style={strong}>受取人に架空の名前を入れない。</b>口座凍結の原因になります。
          </Warn>
          <div style={{ fontSize: 12.5, lineHeight: 1.9, color: 'var(--dim)' }}>
            「受取人(第三者)情報」が必要と言われたら →{' '}
            <a href={CONTACT_MAILTO} style={{ color: 'var(--color-gold-bright)' }}>{CONTACT}</a>
          </div>
        </Accordion>

        {/* STEP 3 受け取る */}
        <Accordion n="STEP 3" title="受け取る" {...stepProps('3')}>
          <div>
            着金すると、開いたままの画面が<b style={strong}>自動でダウンロードに切り替わります</b>。
          </div>

          <Sub>切り替わったあと</Sub>
          <PinShot
            title="uraneko · 決済ページ(送金の検知後)"
            notes={[
              { n: 1, t: 'すぐ押せる', d: 'ブロックチェーンの最終確認を待たずに保存できます。' },
              { n: 2, t: '期限が切れても大丈夫', d: 'LIBRARY(購入記録)から何度でも取り直せます。' },
            ]}
          >
            <SectionLabel style={{ marginBottom: 8 }}>— DELIVERED · CONFIRMING</SectionLabel>
            <div style={{ fontFamily: 'var(--font-serif-jp)', fontSize: 24, fontWeight: 200, letterSpacing: 4, color: 'var(--color-fg)', lineHeight: 1.3 }}>受け渡し可能</div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, letterSpacing: 2, color: 'var(--muted)', marginTop: 6 }}>payment detected — download now.</div>
            <Ornament style={{ margin: '16px 0', maxWidth: 200 }} />
            <SectionLabel style={{ marginBottom: 10 }}>— FILE · 受け渡し</SectionLabel>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span
                style={{
                  display: 'inline-block',
                  padding: '11px 22px',
                  border: '1px solid var(--color-gold-bright)',
                  background: 'rgba(184,181,172,0.08)',
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11,
                  letterSpacing: 3,
                  color: 'var(--color-gold-bright)',
                }}
              >
                ↓ DOWNLOAD · 取得
              </span>
              <Pin n={1} />
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, marginTop: 12 }}>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, letterSpacing: 1, color: 'var(--dim)', lineHeight: 1.9 }}>
                ※ このリンクは購入者専用。共有不可。
                <br />※ 有効期限 15 分。
              </span>
              <Pin n={2} style={{ marginTop: 14 }} />
            </div>
          </PinShot>

          <div style={{ marginTop: 10 }}>
            メールにもリンクが届くので、<b style={strong}>送金後は画面を閉じても大丈夫</b>です。
          </div>
        </Accordion>
      </div>

      {/* FAQ */}
      <Head label="FAQ" title="よくある質問" />
      <div>
        <Accordion title="送金待ちが「時間切れ」になった">
          アドレスは<b style={strong}>約7日間有効</b>。着金すれば自動でお渡しします。
          迷ったら、新しい注文を作ってそちらに<b style={strong}>1回だけ</b>送るのが確実です(二重送金に注意)。
        </Accordion>
        <Accordion title="取引所で出金が「保留 / 審査中」">
          取引所の初回審査です(30分前後)。終わって着金すれば、自動でお渡しします。
        </Accordion>
        <Accordion title="アドレスが前と変わっている">
          注文ごとに<b style={strong}>アドレスと数量はセット</b>で変わります。どれか1つの注文にだけ送ってください。
        </Accordion>
        <Accordion title="BTC で払ったのに LTC で届いた">
          ¥2,700 未満のごく少額のときだけ、自動で変換されることがあります。通常は BTC のままです。
        </Accordion>
        <Accordion title="送金したのに反映されない">
          取引所の<b style={strong}>出金履歴</b>で「保留」でないか確認を。数時間たっても届かなければ、<b style={strong}>注文番号</b>を添えてご連絡ください。
        </Accordion>
      </div>

      <Ornament style={{ margin: '36px 0 24px' }} />

      {/* 困ったら連絡 */}
      <div style={{ padding: '18px 20px', border: '1px solid rgba(214,183,110,0.35)', background: 'rgba(214,183,110,0.05)' }}>
        <div style={{ fontFamily: 'var(--font-serif-jp)', fontSize: 14, fontWeight: 400, letterSpacing: 1, color: 'var(--color-gold-bright)', marginBottom: 8 }}>
          こまったら、気軽に連絡してね
        </div>
        <p style={{ fontFamily: 'var(--font-serif-jp)', fontSize: 13, lineHeight: 2, color: 'var(--muted)', margin: 0 }}>
          はじめての暗号資産でも、一緒に確認します。
          <br />
          <a href={CONTACT_MAILTO} style={{ color: 'var(--color-gold-bright)', textDecoration: 'underline' }}>{CONTACT}</a>
        </p>
      </div>
    </div>
  );
}
