import { ArrowRight } from 'lucide-react';

import { HomeArt } from '@/components/brand/HomeArt';

/**
 * วิธีการสั่งซื้อ — the reference's three-step band (GT-05 heading, GT-06
 * markers, Shopping V2 / Payment V7 / Celebrate V5 art).
 *
 * Correction 01: the band sits closer to the hero, the cards lose most of their
 * padding and shadow, the character art grows, the ground ellipses shrink to a
 * low hill, and the directional arrows are drawn again — between the cards on
 * desktop and above the gaps on a phone. The three-up composition is kept on
 * mobile (the reference draws three compact columns, not a vertical stack).
 *
 * All live text: step numbers, labels and descriptions are real DOM (the GT-06
 * discs are decorative markers beside them), and the order matches the real
 * purchase flow: choose → pay → receive the code.
 */
const STEPS = [
  {
    step: '1',
    marker: 'gt-06-step-1',
    art: 'mascot-shopping-v2',
    title: 'เลือกสินค้า',
    desc: 'เลือกประเภทบัตรและราคาที่ต้องการจากหน้าร้านของเรา',
  },
  {
    step: '2',
    marker: 'gt-06-step-2',
    art: 'mascot-payment-v7',
    title: 'ชำระเงิน',
    desc: 'โอนเงินแล้วส่งสลิปยืนยัน',
  },
  {
    step: '3',
    marker: 'gt-06-step-3',
    art: 'mascot-celebrate-v5',
    title: 'รับโค้ด',
    desc: 'รับโค้ดหลังยืนยันการชำระเงิน',
  },
] as const;

export function StepsSection(): React.JSX.Element {
  return (
    <section className="nk-steps relative px-3 pb-4 pt-3 md:px-8 md:pb-7 md:pt-4">
      <div className="mx-auto max-w-[1200px]">
        <div className="flex justify-center">
          <div className="relative inline-flex items-center">
            <HomeArt asset="steps-paw" className="mr-1 h-4 w-4 shrink-0 md:h-6 md:w-6" />
            <HomeArt asset="gt-05-steps-heading" className="h-8 w-auto md:h-12" />
            <h2 className="sr-only">วิธีการสั่งซื้อ ง่ายๆ ใน 3 ขั้นตอน</h2>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-3 items-stretch gap-2 md:mt-5 md:gap-5">
          {STEPS.map((item, i) => (
            <div
              key={item.step}
              className="nk-step-card group relative flex flex-col items-center rounded-xl border border-[#f4dfcd] bg-[#fffcf5] px-2 pb-0 pt-2 text-center shadow-[0_3px_10px_-6px_rgb(124_45_18_/_0.35)] md:flex-row md:items-center md:gap-2 md:rounded-2xl md:px-4 md:pb-1.5 md:pt-2 md:text-left"
            >
              {/* Phone: the disc, then the copy beneath it at full card width.
                  Desktop: the same disc above the copy in the left column. */}
              <div className="flex flex-col items-center gap-0.5 md:w-[56%] md:shrink-0 md:items-start md:gap-1.5">
                <span className="flex items-center gap-1">
                  <HomeArt asset={item.marker} className="h-5 w-5 md:h-6 md:w-6" />
                  <span className="sr-only">ขั้นตอนที่ {item.step}</span>
                </span>
                <div className="min-w-0">
                  <h3 className="nk-t-step text-[12px] font-extrabold leading-tight text-[#5b3726] md:text-lg">
                    {item.title}
                  </h3>
                  <p className="mt-0.5 text-[10px] leading-tight text-[#8a6248] md:mt-1 md:text-[13px] md:leading-snug">
                    {item.desc}
                  </p>
                </div>
              </div>

                              <span className="relative mt-auto flex w-full flex-1 justify-center md:mt-0 md:w-auto">
                <span aria-hidden="true" className="step-hill" />
                {/* Correction 10: the approved characters carry more of each
                    card (the audit read them as smaller than the reference)
                    and the text block above sheds the padding that made room
                    for nothing. */}
                <HomeArt
                  asset={item.art}
                  className="relative z-10 h-[128px] w-auto translate-y-[4px] drop-shadow-[0_6px_8px_rgba(147,107,73,0.18)] transition-transform duration-moderate ease-out-quart group-hover:-translate-y-0.5 md:h-[204px] md:translate-y-0"
                />
              </span>

              {i < STEPS.length - 1 && (
                <span aria-hidden="true" className="nk-step-arrow">
                  <ArrowRight size={16} strokeWidth={3} />
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
