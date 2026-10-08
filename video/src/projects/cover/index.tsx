import { AbsoluteFill } from "remotion";
import { Discount } from "@/projects/cover/components/discount";
import { Headline } from "@/projects/cover/components/headline";
import { color } from "@/shared/theme";

// The LinkedIn cover for Ahmed's profile, a still: the landing page's hero (its slogan, tagline
// and waitlist call) on plain canvas, kept to the right of the profile photo, and the waitlist
// discount in the top left corner. layout.ts holds the size, the area the photo covers, and how
// every position adds up.
export function Cover() {
	return (
		<AbsoluteFill style={{ background: color("canvas"), overflow: "hidden" }}>
			<Headline />
			<Discount />
		</AbsoluteFill>
	);
}
