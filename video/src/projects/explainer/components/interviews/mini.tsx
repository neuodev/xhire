import { random } from "remotion";
import { Avatar } from "@/projects/explainer/components/avatar";
import { float } from "@/projects/explainer/components/card";
import { MINI } from "@/projects/explainer/components/interviews/layout";
import { Wave } from "@/projects/explainer/components/interviews/wave";
import { reading } from "@/projects/explainer/language";
import { Mark } from "@/shared/brand";
import { border, color, radius } from "@/shared/theme";

const SHADES = [0, 1, 2] satisfies Array<0 | 1 | 2>;

const PANEL = {
	width: (MINI.width - MINI.pad * 2 - MINI.gap) / 2,
	height: MINI.height - MINI.pad * 2,
};

/**
 * One live call, small: the candidate first (on the right in Arabic, the left in English), the
 * Xhire interviewer beside them with its voice moving. Drawn at its own size (150 by 96); the
 * caller places and scales it.
 */
export function MiniCall({ seed }: { seed: string }) {
	return (
		<div
			style={{
				width: MINI.width,
				height: MINI.height,
				padding: MINI.pad,
				boxSizing: "border-box",
				display: "flex",
				flexDirection: "row",
				direction: reading(),
				gap: MINI.gap,
				background: color("canvas-elevated"),
				border: border(),
				borderRadius: radius("sm"),
				boxShadow: float(),
			}}
		>
			<Candidate seed={seed} />
			<Interviewer seed={seed} />
		</div>
	);
}

/** The candidate's panel: a face on the soft grey, each call a different person. */
function Candidate({ seed }: { seed: string }) {
	const shade = SHADES.at(Math.floor(random(`${seed}-shade`) * SHADES.length));

	return (
		<div
			style={{
				...PANEL,
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				background: color("hairline-soft"),
				borderRadius: radius("sm") / 2,
			}}
		>
			<Avatar
				size={MINI.avatar}
				shade={shade}
			/>
		</div>
	);
}

/** The interviewer's panel: the white mark on an ink circle over its live voice. */
function Interviewer({ seed }: { seed: string }) {
	return (
		<div
			style={{
				...PANEL,
				boxSizing: "border-box",
				display: "flex",
				flexDirection: "column",
				alignItems: "center",
				justifyContent: "center",
				gap: MINI.gap,
				border: border(),
				borderRadius: radius("sm") / 2,
			}}
		>
			<div
				style={{
					width: MINI.tile,
					height: MINI.tile,
					display: "flex",
					alignItems: "center",
					justifyContent: "center",
					borderRadius: "50%",
					background: color("ink"),
				}}
			>
				<Mark
					height={MINI.mark}
					inverted
				/>
			</div>
			<Wave
				seed={seed}
				bars={5}
				width={4}
				gap={3}
				height={18}
				color={color("ink")}
				level={1}
			/>
		</div>
	);
}
