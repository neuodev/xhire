import { copy } from "@/projects/cover/components/copy";
import { BUTTON } from "@/projects/cover/components/layout";
import { color, radius, space, text } from "@/shared/theme";
import { arabic } from "@/shared/type";

/**
 * The call to action: DESIGN.md's black marketing pill, and beside it, on its own, the address
 * to type. The cover is an image and cannot be clicked, so the address does the button's job.
 */
export function Action() {
	return (
		<div
			style={{
				marginTop: space("lg"),
				display: "flex",
				alignItems: "center",
				gap: space("lg"),
			}}
		>
			<Button />
			<Address />
		</div>
	);
}

/** «انضم إلى قائمة الانتظار» */
function Button() {
	return (
		<div
			style={{
				...arabic("button-lg"),
				height: BUTTON,
				paddingInline: space("xl"),
				display: "flex",
				alignItems: "center",
				borderRadius: radius("pill"),
				background: color("primary"),
				color: color("on-primary"),
			}}
		>
			{copy.cta}
		</div>
	);
}

/**
 * Small and grey, so the button stays the one thing to act on. Latin, so it sets left to right;
 * in the right-to-left row it still sits after the button.
 */
function Address() {
	return (
		<div style={{ ...text("body-lg"), direction: "ltr", color: color("mute") }}>{copy.address}</div>
	);
}
