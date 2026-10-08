import { Action } from "@/projects/cover/components/action";
import { copy } from "@/projects/cover/components/copy";
import { BLOCK, LOGO } from "@/projects/cover/components/layout";
import { ArabicLogo } from "@/shared/brand";
import { color, space } from "@/shared/theme";
import { arabic } from "@/shared/type";

// The landing page's hero, read right to left: the logo, the slogan, the tagline, and the call
// to join the waitlist. Every line starts on the same right edge.
export function Headline() {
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
			<ArabicLogo height={LOGO} />
			<Slogan />
			<Tagline />
			<Action />
		</div>
	);
}

// One line, 64 on 80.
function Slogan() {
	return (
		<div style={{ ...arabic("heading-lg"), marginTop: space("md"), color: color("ink") }}>
			{copy.slogan}
		</div>
	);
}

// One line, 28 on 40.
function Tagline() {
	return (
		<div style={{ ...arabic("body-md"), marginTop: space("xs"), color: color("body") }}>
			{copy.tagline}
		</div>
	);
}
