import { cx } from "class-variance-authority";
import Image, { type StaticImageData } from "next/image";

/**
 * The drawings are drawn light; on a dark page, inverting them turns white faces black and ink
 * lines white. The theme is <html>'s data-theme, or the device's under "system".
 */
const THEMED = "in-data-[theme=dark]:invert dark:in-data-[theme=system]:invert";

/**
 * A line drawing from an .svg file, in DESIGN.md's ink and greys: the call's problems
 * (call/drawing.tsx), and the applications' pictures. It is decorative, so hidden from screen
 * readers, and shown at its own size, shrinking only on a narrow screen.
 *
 *   <Picture src={review} />
 *   <Picture src={empty} className="rtl:-scale-x-100" />
 */
export function Picture({ src, className }: { src: StaticImageData; className?: string }) {
	return <Image src={src} alt="" className={cx("h-auto max-w-full", THEMED, className)} />;
}
