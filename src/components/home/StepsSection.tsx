import { ArrowRight } from 'lucide-react';

import { HomeArt } from '@/components/brand/HomeArt';
import { HomeStepArt } from '@/components/brand/HomeScene';

const STEPS = [
  {
    step: '1',
    marker: 'gt-06-step-1',
    art: 'step-shopping',
    title: 'เลือกสินค้า',
    desc: 'เลือกประเภทบัตรและราคาที่ต้องการจากหน้าร้านของเรา',
  },
  {
    step: '2',
    marker: 'gt-06-step-2',
    art: 'step-payment',
    title: 'ชำระเงิน',
    desc: 'โอนเงินแล้วส่งสลิปยืนยัน',
  },
  {
    step: '3',
    marker: 'gt-06-step-3',
    art: 'step-celebration',
    title: 'รับโค้ด',
    desc: 'รับโค้ดหลังยืนยันการชำระเงิน',
  },
] as const;

/**
 * วิธีการสั่งซื้อ — the V2 three-step band.
 *
 * The transparent alpha cutouts (v2-shopping-steps-alpha-r1) carry the painted
 * mascot without its old floor: each art file ends at the character's own lower
 * body, so the card pins it to the bottom edge (`background-position: center
 * bottom`, no bottom padding) and the character stands on the card instead of
 * on a painted ellipse. The card therefore closes on the artwork, which is what
 * removed the empty strip the plate used to hold.
 *
 * The วิธีการสั่งซื้อ destination in the desktop navigation anchors to the
 * `#steps` wrapper page.tsx puts around this band (a page file may keep literal
 * ids; components derive them, per gate R6).
 */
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

        <div className="nk-step-grid mt-3 grid grid-cols-3 items-stretch gap-2 md:mt-5 md:gap-5">
          {STEPS.map((item, i) => (
            <div
              key={item.step}
              className="nk-step-card group relative flex flex-col items-center rounded-xl border border-[#f4dfcd] bg-[#fffcf5] px-2 pb-0 pt-2 text-center shadow-[0_3px_10px_-6px_rgb(124_45_18_/_0.35)] md:flex-row md:items-stretch md:gap-0 md:rounded-2xl md:px-4 md:pb-0 md:pt-2.5 md:text-left"
            >
              {/* Phone: the disc, then the copy beneath it at full card width.
                  Desktop: the same disc above the copy in the left column. */}
              <div className="flex flex-col items-center gap-0.5 md:w-[52%] md:shrink-0 md:items-start md:justify-center md:gap-1">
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

              <HomeStepArt step={item.art} />

              {i < STEPS.length - 1 && (
                <span aria-hidden="true" className="nk-step-arrow">
                  {/* Thin chocolate in Cozy Day, warm cream at night — the
                      reference draws a delicate connector, not a bold glyph. */}
                  <ArrowRight size={16} strokeWidth={2} />
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
