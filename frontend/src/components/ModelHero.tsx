import { motion } from 'framer-motion';
import walkImg from '@/assets/akatsume/walk.webp';
import stillImg from '@/assets/akatsume/still.webp';
import carpetImg from '@/assets/akatsume/carpet.webp';

// じゅうたんとキャラクターは、同じカメラで撮った 1464×690 の場面から切り出してある。
// 2 つの層で同じ位置に置くと足元が合う。スマホでは場面を固定の幅にして、キャラクターの中心(左から 72%)をカードの中央に置く
const SCENE = 'absolute left-1/2 top-[-44px] aspect-[1464/690] w-[732px] -translate-x-[72%] md:bottom-0 md:left-0 md:top-auto md:w-full md:translate-x-0';
const CARPET_FADE = 'radial-gradient(52% 78% at 72% 88%, black 45%, transparent 100%)';

/** 3D モデルのページへの入口。キャラクターがカードの上へはみ出して歩き続ける */
export default function ModelHero() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 40 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-10%' }}
      transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
    >
      {/* /models/ は SPA の外の静的なページなので、Link ではなく a で開く */}
      <a
        href="/models/akatsume/"
        className="group relative block rounded-3xl pt-[296px] outline-offset-4 md:aspect-[976/350] md:pt-0"
      >
        <div className="absolute inset-0 overflow-hidden rounded-3xl border border-white/[0.12] bg-[#140b10] transition-colors duration-500 group-hover:border-[#d9a441]/50">
          <div
            className="absolute inset-0 opacity-70 transition-opacity duration-700 group-hover:opacity-100"
            style={{
              background:
                'radial-gradient(ellipse 45% 80% at 72% 40%, rgba(217,164,65,0.34), transparent 70%), radial-gradient(ellipse 70% 90% at 15% 100%, rgba(168,31,37,0.30), transparent 70%)',
            }}
          />
          {/* スマホでは場面の下に文が続くので、じゅうたんの下端もぼかす */}
          <div className={`${SCENE} max-md:[mask-image:linear-gradient(to_bottom,black_76%,transparent)]`}>
            <img
              src={carpetImg}
              alt=""
              className="h-full w-full"
              style={{ WebkitMaskImage: CARPET_FADE, maskImage: CARPET_FADE }}
              loading="lazy"
            />
          </div>
        </div>

        <div className={`${SCENE} pointer-events-none`}>
          <picture>
            <source media="(prefers-reduced-motion: reduce)" srcSet={stillImg} />
            <img
              src={walkImg}
              alt=""
              // 場面の幅 1464 のうち、左から 734 の所に幅 720 で切り出した
              className="absolute left-[50.14%] top-0 h-full w-[49.18%] max-w-none origin-[46%_95%] transition-transform duration-500 group-hover:scale-[1.04]"
              loading="lazy"
              draggable={false}
            />
          </picture>
        </div>

        <div className="relative z-10 p-6 pt-2 md:flex md:h-full md:w-[54%] md:flex-col md:justify-center md:p-10 lg:p-12">
          <h3 className="text-4xl font-black tracking-tight text-white md:text-5xl lg:text-6xl">アカツメ</h3>
          <p className="mt-3 text-sm leading-relaxed text-white/60 lg:mt-4 lg:text-base">
            歩いて、転んで、目を回す自作の3Dモデル。
            <br />
            カメラは自由に動かせる。
          </p>
          <span className="mt-5 inline-flex w-fit items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-bold text-black transition-colors group-hover:bg-[#f2c25a] lg:mt-7">
            動かしてみる
            <span className="transition-transform group-hover:translate-x-1">→</span>
          </span>
        </div>
      </a>
    </motion.div>
  );
}
