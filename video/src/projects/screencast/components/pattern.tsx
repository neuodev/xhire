import markText from "@repo/brand/white/mark.svg?raw";
import { boxOf } from "@/shared/brand";
import { space } from "@/shared/theme";

/** The mark's height in each cell of the pattern, in px. */
const MARK = 20;

/** The distance between two marks' centres, across and down: space("lg") = 48 px. */
const PITCH = space("lg");

/**
 * How much of the white mark shows at the pattern's centre, from 0 to 1. It fades from there
 * to nothing at the pattern's edges, so the marks sit in the canvas as a faint texture.
 */
const STRENGTH = 0.18;

/**
 * The mark file's own markup without its <svg> wrapper and its <title>, to draw inside the
 * pattern's cell: the file's paths and fill as they are, never redrawn or recoloured.
 *   '<svg …><title>Xhire</title><path fill="#ffffff" d="M1.715…"/></svg>' → '<path …/>'
 */
const markup = markText
	.replace(/^[\s\S]*?<svg[^>]*>/, "")
	.replace(/<title>[\s\S]*?<\/title>/, "")
	.replace(/<\/svg>\s*$/, "");

/** The mark file's size in its own units: 72.858 x 75.284. */
const box = boxOf(markText);

/**
 * The scale from the file's units to MARK px tall, and the offset that centres the mark in
 * its PITCH-wide cell.
 *   20 / 75.284 = 0.266 → 19.4 x 20 px;  (48 − 19.4) / 2 = 14.3 across, (48 − 20) / 2 = 14 down
 */
const scale = MARK / box.height;
const offset = { x: (PITCH - box.width * scale) / 2, y: (PITCH - MARK) / 2 };

/**
 * A grid of the white mark filling its box, a mark centred on the box's centre, fading out in
 * an ellipse toward the box's edges, as Linear's empty states set their icon grid behind a
 * heading. One SVG pattern tiles it, however large the box.
 *   the cell's origin at the box's centre (x, y 50%), moved back half a cell, so the centre
 *   cell's mark sits on the centre
 */
export function Pattern() {
	return (
		<svg
			aria-hidden
			width="100%"
			height="100%"
			style={{
				display: "block",
				opacity: STRENGTH,
				maskImage: "radial-gradient(closest-side, black, transparent)",
			}}
		>
			<defs>
				<pattern
					id="screencast-marks"
					patternUnits="userSpaceOnUse"
					x="50%"
					y="50%"
					width={PITCH}
					height={PITCH}
					patternTransform={`translate(${-PITCH / 2} ${-PITCH / 2})`}
				>
					<g
						transform={`translate(${offset.x} ${offset.y}) scale(${scale})`}
						// biome-ignore lint/security/noDangerouslySetInnerHtml: the brand's own mark file, bundled with the code
						dangerouslySetInnerHTML={{ __html: markup }}
					/>
				</pattern>
			</defs>
			<rect
				width="100%"
				height="100%"
				fill="url(#screencast-marks)"
			/>
		</svg>
	);
}
