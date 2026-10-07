import type { ComponentType } from "react";
import { useCurrentFrame } from "remotion";
import { progress } from "@/projects/explainer/components/motion";
import { arabic } from "@/projects/explainer/components/type";
import type { IconProps } from "@/shared/icons/icon";
import { color, radius, space } from "@/shared/theme";

type ChipProps = { icon: ComponentType<IconProps>; label: string; at: number };

// A small red pill naming what is wrong with a piece of evidence; it settles in at `at`.
export function Chip({ icon: Icon, label, at }: ChipProps) {
	const frame = useCurrentFrame();
	const shown = progress({ frame, at, frames: 8 });

	return (
		<div
			style={{
				...arabic("label-sm"),
				display: "inline-flex",
				alignItems: "center",
				gap: space("xxs"),
				padding: `${space("xxs")}px ${space("xs")}px`,
				borderRadius: radius("pill"),
				background: `${color("error")}14`,
				color: color("error-deep"),
				whiteSpace: "nowrap",
				opacity: shown,
				scale: 0.9 + 0.1 * shown,
			}}
		>
			<Icon
				size={28}
				color={color("error")}
			/>
			<span>{label}</span>
		</div>
	);
}
