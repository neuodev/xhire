import type { ComponentType } from "react";
import { useCurrentFrame } from "remotion";
import { progress } from "@/projects/explainer/components/motion";
import { prose } from "@/projects/explainer/language";
import type { IconProps } from "@/shared/icons/icon";
import { color, radius, space } from "@/shared/theme";

/**
 * What a chip says about the evidence: "error" names what is wrong with it, in red; "neutral"
 * states a plain fact without judging it, in grey (that the code was written with AI is not
 * the fault; its poor quality is).
 */
type Tone = "error" | "neutral";

type ChipProps = { icon: ComponentType<IconProps>; label: string; at: number; tone?: Tone };

const TONES: Record<Tone, { fill: string; text: string; icon: string }> = {
	error: { fill: `${color("error")}14`, text: color("error-deep"), icon: color("error") },
	neutral: { fill: color("hairline-soft"), text: color("body"), icon: color("mute") },
};

/** A small pill naming a fact about a piece of evidence; it settles in at `at`. */
export function Chip({ icon: Icon, label, at, tone = "error" }: ChipProps) {
	const frame = useCurrentFrame();
	const shown = progress({ frame, at, frames: 8 });
	const look = TONES[tone];

	return (
		<div
			style={{
				...prose("label-sm"),
				display: "inline-flex",
				alignItems: "center",
				gap: space("xxs"),
				padding: `${space("xxs")}px ${space("xs")}px`,
				borderRadius: radius("pill"),
				background: look.fill,
				color: look.text,
				whiteSpace: "nowrap",
				opacity: shown,
				scale: 0.9 + 0.1 * shown,
			}}
		>
			<Icon
				size={28}
				color={look.icon}
			/>
			<span>{label}</span>
		</div>
	);
}
