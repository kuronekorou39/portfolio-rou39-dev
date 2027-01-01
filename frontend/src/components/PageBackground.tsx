// 夜景の背景(frontend/public/bg/bg-1〜8.webp)。ページを読み込むたびに1枚選ぶ。
// モジュールの読み込み時に決めるので、サイト内を移動している間は同じ絵のまま変わらない。
const PATTERN_COUNT = 8;
const chosen = 1 + Math.floor(Math.random() * PATTERN_COUNT);

// サイトの地の色(#060608)のベールを全体に重ねる。下ほど濃くして本文側を沈める
const VEIL = 'linear-gradient(rgba(6, 6, 8, 0.72), rgba(6, 6, 8, 0.9))';

// 中身の後ろだけ、さらに暗くしてぼかす。街灯や星の点が文字と同じ大きさなので、残すと読む邪魔になる。
// 左右の端は、境目が見えないよう中身の外側で少しずつ薄める
const EDGE_MASK = 'linear-gradient(90deg, transparent, #000 6rem, #000 calc(100% - 6rem), transparent)';

/**
 * 親に `relative isolate` を付けて使う。isolate が無いと -z-10 が Layout の地の色の裏に回って見えなくなる。
 * background-attachment: fixed は iOS で効かないので、fixed の要素として敷く。
 * width には、そのページの中身と同じ幅のクラスを渡す。夜景が明るく見えるのは、その外側だけになる。
 */
export default function PageBackground({ width = 'max-w-6xl' }: { width?: string }) {
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-cover bg-center"
      style={{ backgroundImage: `${VEIL}, url("/bg/bg-${chosen}.webp")` }}
    >
      <div className={`relative mx-auto h-full ${width}`}>
        <div
          className="absolute inset-y-0 -inset-x-24 bg-[#060608]/55 backdrop-blur-[28px]"
          style={{ maskImage: EDGE_MASK, WebkitMaskImage: EDGE_MASK }}
        />
      </div>
    </div>
  );
}
