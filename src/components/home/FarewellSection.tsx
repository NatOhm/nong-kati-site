import { HomeArt } from '@/components/brand/HomeArt';
import { MascotArt } from '@/components/brand/MascotArt';

/**
 * คำถามที่พบบ่อย + the farewell — the reference's last band before the cocoa
 * footer.
 *
 * Desktop puts the FAQ accordion on the left and the farewell composition on
 * the right (GT-10 lettering, Celebrate V5, the gold flourish). A phone runs
 * the FAQ full width and then a compact centred farewell, which is what the
 * mobile reference draws — the thank-you lettering keeps its own artwork (and
 * therefore its readability) instead of shrinking into body text.
 *
 * Everything functional stays functional: the accordion is the same component
 * with the same admin-managed rows and the same disclosure semantics.
 */
export function FarewellSection({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <section className="nk-farewell relative px-3 pb-2 pt-0 md:px-8 md:pb-8">
      <div className="mx-auto grid max-w-[1200px] items-start gap-4 md:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] md:gap-10">
        <div className="min-w-0">{children}</div>

        {/* One composition, not three loose objects: flourish, lettering,
            mascot and heart share a tight column that the phone centres and
            the desktop seats beside the FAQ. */}
        <div className="nk-farewell-compose relative flex flex-col items-center justify-center gap-0">
          <HomeArt asset="gt-10-farewell-flourish" className="nk-farewell-flourish absolute" />
          <HomeArt
            asset="gt-10-thank-you"
            className="nk-heading-art relative h-auto w-[230px] md:w-[320px]"
          />
          <h2 className="sr-only">ขอบคุณที่สนับสนุนครับ จาก น้องกะทิ</h2>
          <MascotArt
            asset="celebrate"
            fallbackSize={128}
            sizes="(min-width: 768px) 190px, 132px"
            className="mascot-celebrate h-[152px] w-[152px] md:h-[210px] md:w-[210px]"
          />
          <HomeArt asset="he-04-pink-heart" className="nk-farewell-heart absolute" />
        </div>
      </div>
    </section>
  );
}
