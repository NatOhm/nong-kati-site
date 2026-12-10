import { HomeScene, HomeThemeLettering } from '@/components/brand/HomeScene';

export function FarewellSection({
  children,
  help,
  className,
}: {
  children?: React.ReactNode;
  /** Desktop-only compact help block (Desktop Correction 01). */
  help?: React.ReactNode;
  className?: string;
}): React.JSX.Element {
  return (
    <section className={`nk-farewell relative ${className ?? ''}`}>
      <div className="nk-v2-farewell-inner relative mx-auto max-w-[1200px]">
        {children && <div className="nk-v2-faq relative z-10 min-w-0">{children}</div>}
        <div className="nk-v2-farewell-stage">
          <HomeScene
            scene="farewell"
            className="nk-v2-farewell-scene absolute inset-x-0 bottom-0"
          />
          <HomeThemeLettering
            light="gt-10-thank-you"
            dark="gt-10-thank-you-night-cream"
            className="nk-v2-thanks absolute z-10 block"
          />
          <h2 className="sr-only">ขอบคุณที่สนับสนุนครับ จาก น้องกะทิ</h2>
          {help}
        </div>
      </div>
    </section>
  );
}
