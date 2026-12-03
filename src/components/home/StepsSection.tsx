import { HomeArt } from '@/components/brand/HomeArt';

/**
 * วิธีการสั่งซื้อ — the reference's three-step band (GT-05 heading, GT-06
 * markers, Shopping V2 / Payment V7 / Celebrate V5 art).
 *
 * The approved composition is a heading capsule with its own paw, then three
 * cards whose text sits to the LEFT and whose character art sits on the RIGHT,
 * joined by directional arrows. On a phone the same three steps become three
 * compact columns with the copy above a large character, which is what the
 * mobile reference draws — no vertical stack, no empty band.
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
    <section className="nk-steps relative px-3 py-6 md:px-8 md:py-10">
      <div className="mx-auto max-w-[1200px]">
        <div className="flex justify-center">
          <div className="relative inline-flex items-center">
            <HomeArt asset="steps-paw" className="mr-1 h-5 w-5 shrink-0 md:h-7 md:w-7" />
            <HomeArt
              asset="gt-05-steps-heading"
              className="h-9 w-auto md:h-14"
            />
            <h2 className="sr-only">วิธีการสั่งซื้อ ง่ายๆ ใน 3 ขั้นตอน</h2>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 items-stretch gap-2 md:mt-7 md:gap-6">
          {STEPS.map((item, i) => (
            <div
              key={item.step}
              className="nk-step-card group relative flex flex-col items-center rounded-2xl border border-line-subtle bg-surface px-2 pb-0 pt-3 text-center shadow-clay md:flex-row md:items-center md:gap-3 md:px-5 md:pb-4 md:pt-4 md:text-left"
            >
              {/* Phone: the disc, then the copy beneath it at full card width.
                  Desktop: the same disc above the copy in the left column. The
                  number is never repeated as live text beside the disc, which
                  on a 3-up phone card used to squeeze the Thai copy into a
                  narrow column and break it mid-word. */}
              <div className="flex flex-col items-center gap-1 md:w-[58%] md:shrink-0 md:items-start md:gap-2">
                <span className="flex items-center gap-1">
                  <HomeArt asset={item.marker} className="h-5 w-5 md:h-6 md:w-6" />
                  <span className="sr-only">ขั้นตอนที่ {item.step}</span>
                </span>
                <div className="min-w-0">
                  <h3 className="text-[11px] font-bold leading-tight text-fg md:text-lg">
                    {item.title}
                  </h3>
                  {/* The mobile reference keeps a readable one-line promise
                      under each step name, not an empty card. */}
                  <p className="mt-0.5 text-[10px] leading-tight text-fg-muted md:mt-1 md:text-[13px] md:leading-snug">
                    {item.desc}
                  </p>
                </div>
              </div>

              <span className="relative mt-auto flex w-full flex-1 justify-center md:mt-0 md:w-auto">
                <span aria-hidden="true" className="step-hill" />
                <HomeArt
                  asset={item.art}
                  className="relative z-10 h-[84px] w-auto translate-y-[6px] drop-shadow-[0_6px_8px_rgba(147,107,73,0.18)] transition-transform duration-moderate ease-out-quart group-hover:-translate-y-0.5 md:h-[150px] md:translate-y-0"
                />
              </span>

              {i < STEPS.length - 1 && (
                <span
                  aria-hidden="true"
                  className="absolute -right-[11px] top-1/2 hidden -translate-y-1/2 text-lg font-black text-peach-400 md:block"
                >
                  →
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
