import { AbsoluteFill } from "remotion";
import { Discount } from "@/projects/cover/components/discount";
import { Headline } from "@/projects/cover/components/headline";
import type { CoverProps } from "@/projects/cover/components/layout";
import { color, Themed } from "@/shared/theme";

/**
 * A LinkedIn cover, a still, for Ahmed's profile or for the company page: the landing page's
 * hero (its slogan and waitlist call) on plain canvas on the right, and the waitlist discount
 * in the top left corner. layout.ts holds both sizes, what each leaves out, and how every
 * position adds up.
 */
export function Cover({ format, theme }: CoverProps) {
	return (
		<Themed theme={theme}>
			<Canvas format={format} />
		</Themed>
	);
}

function Canvas({ format }: Pick<CoverProps, "format">) {
	return (
		<AbsoluteFill style={{ background: color("canvas"), overflow: "hidden" }}>
			<Headline format={format} />
			<Discount format={format} />
		</AbsoluteFill>
	);
}
