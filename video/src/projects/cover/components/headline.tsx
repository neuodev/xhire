import { Action } from "@/projects/cover/components/action";
import { copy } from "@/projects/cover/components/copy";
import { BLOCK, type Format, LAYOUTS, LOGO } from "@/projects/cover/components/layout";
import { ArabicLogo } from "@/shared/brand";
import { color, space } from "@/shared/theme";
import { arabic } from "@/shared/type";

/**
 * The landing page's hero, read right to left: the logo, the slogan, the tagline, and the call
 * to join the waitlist. Every line starts on the same right edge. The company cover leaves out
 * the logo and the tagline (see layout.ts).
 */
export function Headline({ format }: { format: Format }) {
	return (
		<div
			style={{
				position: "absolute",
				right: BLOCK.right,
				top: 0,
				bottom: 0,
				width: BLOCK.width,
				display: "flex",
				flexDirection: "column",
				alignItems: "flex-start",
				justifyContent: "center",
				direction: "rtl",
			}}
		>
			<Logo format={format} />
			<Slogan format={format} />
			<Tagline format={format} />
			<Action />
		</div>
	);
}

function Logo({ format }: { format: Format }) {
	if (!LAYOUTS[format].logo) return null;
	return <ArabicLogo height={LOGO} />;
}

/** One line, 64 on 80, 32 under the logo when there is one. */
function Slogan({ format }: { format: Format }) {
	const gap = LAYOUTS[format].logo ? space("md") : 0;

	return (
		<div style={{ ...arabic("heading-lg"), marginTop: gap, color: color("ink") }}>
			{copy.slogan}
		</div>
	);
}

/** One line, 28 on 40. */
function Tagline({ format }: { format: Format }) {
	if (!LAYOUTS[format].tagline) return null;

	return (
		<div style={{ ...arabic("body-md"), marginTop: space("xs"), color: color("body") }}>
			{copy.tagline}
		</div>
	);
}
