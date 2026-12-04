import { HomeArt } from '@/components/brand/HomeArt';
import { MascotArt } from '@/components/brand/MascotArt';

/**
 * คำถามที่พบบ่อย + the farewell — the reference's last band before the cocoa
 * footer.
 *
 * Desktop puts the FAQ accordion on the left and the farewell composition on
 * the right; a phone runs the FAQ full width and then the same composition
 * centred. The thank-you lettering keeps its own artwork (and therefore its
 * readability) instead of shrinking into body text.
 *
 * Correction 16 — the four pieces are ONE cluster, grouped the way the
 * reference groups them: the lettering and the mascot sit side by side (the
 * mascot a head taller, so it is the anchor and the text supports it), the pink
 * doodle is an underline under the lettering's second line, and the heart sits
 * in the gap between the text and the mascot. They used to be a vertical stack
 * with two absolute accents parked at the column's edges — a gold swoosh 115 px
 * left of the text and a heart 200 px right of it — which is what made the
 * block read as four floating objects.
 *
 * Everything functional stays functional: the accordion is the same component
 * with the same admin-managed rows and the same disclosure semantics.
 */
export function FarewellSection({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <section className="nk-farewell relative px-3 pb-2 pt-0 md:px-8 md:pb-8">
      <div className="mx-auto grid max-w-[1200px] items-center gap-4 md:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] md:items-end md:gap-10">
        <div className="min-w-0">{children}</div>

        <div className="nk-farewell-compose relative flex items-center justify-center gap-2 md:gap-4">
          {/* Lettering + its doodle: the swoosh is positioned against the
              lettering, not against the whole column, so it stays an underline
              at every width. */}
          <div className="nk-farewell-lockup relative">
            <HomeArt
              asset="gt-10-thank-you"
              className="nk-farewell-lettering nk-heading-art h-auto w-full"
            />
            <HomeArt asset="gt-10-farewell-flourish" className="nk-farewell-flourish absolute" />
          </div>
          <h2 className="sr-only">ขอบคุณที่สนับสนุนครับ จาก น้องกะทิ</h2>
          <MascotArt
            asset="celebrate"
            fallbackSize={128}
            sizes="(min-width: 1280px) 200px, (min-width: 768px) 150px, 130px"
            className="nk-farewell-mascot mascot-celebrate h-auto"
          />
          <HomeArt asset="he-04-pink-heart" className="nk-farewell-heart absolute" />
        </div>
      </div>
    </section>
  );
}
