import { useEffect, useState } from 'react';

// 解読前に流す文字。日本語に混ぜても幅がぶれないよう全角だけにする。
const GLYPHS = '▓▒░■＃％＆＊０１アカサタナハマヤラワ';
const TICK_MS = 45; // 乱字を入れ替える間隔
const START_MS = 250; // 最初の1文字が確定するまで
const STEP_MS = 110; // 1文字ごとの確定の間隔

function randomGlyph() {
  return GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
}

/**
 * 黒塗りの記録が読み解かれるように、乱字から左へ順に1文字ずつ確定させる。
 * hi(強調語)は確定したあと一度だけ赤く滲む(.decode-hi-done)。
 * 動きを減らす設定の利用者には、最初から確定した文字を出す。
 */
export default function DecodeText({ pre, hi, post, hiColor }: { pre: string; hi: string; post: string; hiColor: string }) {
  const chars = [...pre, ...hi, ...post];
  const hiStart = [...pre].length;
  const hiEnd = hiStart + [...hi].length;

  const [elapsed, setElapsed] = useState(() =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ? Infinity : 0,
  );
  const doneAt = START_MS + chars.length * STEP_MS;

  useEffect(() => {
    if (elapsed >= doneAt) return;
    const t0 = performance.now();
    const id = window.setInterval(() => {
      const e = performance.now() - t0;
      setElapsed(e);
      if (e >= doneAt) window.clearInterval(id);
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, []); // 開始時に一度だけ走らせる

  const settled = (i: number) => elapsed >= START_MS + i * STEP_MS;
  const hiDone = settled(hiEnd - 1);

  return (
    // 読み上げには最初から確定した文言を渡す(乱字は読ませない)
    <span aria-label={pre + hi + post}>
      {chars.map((c, i) => {
        const isHi = i >= hiStart && i < hiEnd;
        if (!settled(i)) {
          return (
            <span key={i} aria-hidden className="decode-glyph">
              {randomGlyph()}
            </span>
          );
        }
        return (
          <span
            key={i}
            aria-hidden
            className={isHi && hiDone ? 'decode-hi-done' : undefined}
            style={isHi ? { color: hiColor } : undefined}
          >
            {c}
          </span>
        );
      })}
    </span>
  );
}
