import { type SVGProps, useLayoutEffect, useRef } from "react";

export type IconProps = Omit<SVGProps<SVGSVGElement>, "width" | "height"> & {
	/** Height in px. The width follows the icon's shape, so wide logos get no empty padding. */
	size?: number;
	/** Draws an outline icon's strokes, from 0 (hidden) to 1 (complete). */
	draw?: number;
};

type IconData = { body: string; width: number; height: number };

const SHAPES = "path, circle, ellipse, line, polyline, polygon, rect";

/** Turns Iconify icon data into a component. Stroke and fill follow `color` (currentColor). */
export function createIcon({ body, width, height }: IconData) {
	return function Icon({ size = 24, draw, ...props }: IconProps) {
		const ref = useRef<SVGSVGElement>(null);

		useLayoutEffect(() => {
			const svg = ref.current;
			if (draw === undefined || !svg) return;
			const shapes = svg.querySelectorAll<SVGGeometryElement>(SHAPES);
			for (const shape of shapes) {
				shape.setAttribute("pathLength", "1");
				shape.style.strokeDasharray = "1";
				shape.style.strokeDashoffset = String(1 - draw);
				// Round line caps still show at zero length.
				shape.style.opacity = draw > 0 ? "" : "0";
			}
			// Restores the full icon once `draw` is dropped.
			return () => {
				for (const shape of shapes) {
					shape.removeAttribute("pathLength");
					shape.style.strokeDasharray = "";
					shape.style.strokeDashoffset = "";
					shape.style.opacity = "";
				}
			};
		}, [draw]);

		return (
			<svg
				ref={ref}
				viewBox={`0 0 ${width} ${height}`}
				width={(size * width) / height}
				height={size}
				{...props}
				// biome-ignore lint/security/noDangerouslySetInnerHtml: our own saved Iconify data
				dangerouslySetInnerHTML={{ __html: body }}
			/>
		);
	};
}
