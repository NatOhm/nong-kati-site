import Link from 'next/link';

interface HomeHelpProps {
  /**
   * The shop's configured LINE destination (`StoreSetting.lineUrl`, read from
   * the same source as the floating LINE button). No value means no LINE
   * button: this block never invents a contact channel.
   */
  lineUrl?: string | null | undefined;
  /**
   * The in-page anchor the desktop header's ช่วยเหลือ destination points at.
   * Owned by the page (components do not hardcode DOM ids).
   */
  anchorId?: string | undefined;
}

/**
 * Compact help and contact block — Desktop Correction 01.
 *
 * The approved composition replaces the long FAQ in the farewell band with a
 * short card: what the block answers, then the shop's real destinations. Every
 * route here already exists and is used elsewhere on the storefront (order
 * lookup, the support desk, the owner-configured LINE account), so nothing is a
 * placeholder link. The card is positioned by storefront-desktop.css and is
 * hidden below 1024 px, where the published mobile farewell stays unchanged.
 */
export function HomeHelp({ lineUrl, anchorId }: HomeHelpProps): React.JSX.Element {
  return (
    <div id={anchorId} className="nk-help">
      <h2>ช่วยเหลือและติดต่อเรา</h2>
      <p>สอบถามเกี่ยวกับสินค้า หรือเช็กสถานะคำสั่งซื้อ</p>
      <div className="nk-help-actions">
        {lineUrl && (
          <a href={lineUrl} target="_blank" rel="noopener noreferrer" className="nk-help-primary">
            แชตทาง LINE
          </a>
        )}
        <Link href="/orders/lookup">ติดตามคำสั่งซื้อ</Link>
        <Link href="/account/support">ติดต่อฝ่ายสนับสนุน</Link>
      </div>
    </div>
  );
}
