import type { CSSProperties } from "react";
import { Easing, useCurrentFrame } from "remotion";
import { CARD } from "@/projects/explainer/components/assessment/layout";
import { place, span } from "@/projects/explainer/components/assessment/path";
import { STEPS, type Submission, sent } from "@/projects/explainer/components/assessment/timing";
import { Card } from "@/projects/explainer/components/card";
import { ease } from "@/projects/explainer/components/motion";
import { useFormat } from "@/projects/explainer/format";
import { pick, prose } from "@/projects/explainer/language";
import { LucideCheck, LucideFileCode } from "@/shared/icons";
import { color, radius, space, text } from "@/shared/theme";

type SubmissionProps = { submission: Submission; index: number };

/** One candidate's task submission on its trip through the gate. */
export function SubmissionCard({ submission, index }: SubmissionProps) {
	const frame = useCurrentFrame();
	const format = useFormat();
	const { x, y, rotate, opacity } = place({ frame, submission, index, format });
	const verdict = span({
		frame,
		from: submission.at + 1,
		to: submission.at + 1 + STEPS.verdict,
		easing: ease,
	});

	return (
		<Card
			style={{
				position: "absolute",
				left: 0,
				top: 0,
				width: CARD.width,
				height: CARD.height,
				boxSizing: "border-box",
				padding: `0 ${space("sm")}px`,
				display: "flex",
				alignItems: "center",
				gap: space("xs"),
				translate: `${x - CARD.width / 2}px ${y - CARD.height / 2}px`,
				rotate: `${rotate}deg`,
				opacity,
			}}
		>
			<Outline
				submission={submission}
				progress={verdict}
			/>
			<FileIcon />
			<Details submission={submission} />
			<Verdict
				submission={submission}
				progress={verdict}
			/>
		</Card>
	);
}

/** The file icon, drawn in as the task is sent. */
function FileIcon() {
	const frame = useCurrentFrame();
	const draw = span({ frame, from: sent(), to: sent() + 10, easing: ease });

	return (
		<LucideFileCode
			size={40}
			color={color("ink")}
			draw={draw}
			style={{ flexShrink: 0 }}
		/>
	);
}

/** The submitted file's name above the candidate's name. */
function Details({ submission }: { submission: Submission }) {
	const frame = useCurrentFrame();
	const shown = span({ frame, from: sent() + 3, to: sent() + 9, easing: Easing.linear });

	return (
		<div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
			<span style={{ ...text("code"), color: color("ink"), direction: "ltr", opacity: shown }}>
				{submission.file}
			</span>
			<span style={{ ...prose("body-sm"), color: color("mute") }}>{submission.name}</span>
		</div>
	);
}

type MarkProps = { submission: Submission; progress: number };

/** The red outline that marks poor work. */
function Outline({ submission, progress }: MarkProps) {
	if (submission.verdict !== "poor" || progress <= 0) return null;

	return (
		<div
			style={{
				position: "absolute",
				inset: -2,
				borderRadius: radius("md"),
				border: `4px solid ${color("error")}`,
				opacity: progress,
			}}
		/>
	);
}

/**
 * The verdict at the card's end: a blue check for genuine work, a red low-quality chip otherwise.
 * Using AI is not the fault: poor work is, so the chip names the quality.
 */
function Verdict({ submission, progress }: MarkProps) {
	if (progress <= 0) return null;

	const style = {
		position: "absolute",
		insetInlineEnd: space("sm"),
		top: "50%",
		translate: "0 -50%",
		opacity: progress,
		scale: String(0.7 + 0.3 * progress),
	} satisfies CSSProperties;

	if (submission.verdict === "poor") return <Flag style={style} />;
	return <Check style={style} />;
}

type BadgeProps = { style: CSSProperties };

/** A blue disc with a check. */
function Check({ style }: BadgeProps) {
	return (
		<div
			style={{
				...style,
				width: 44,
				height: 44,
				borderRadius: radius("pill"),
				background: color("link"),
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
			}}
		>
			<LucideCheck
				size={28}
				color={color("canvas-elevated")}
			/>
		</div>
	);
}

/** A red chip reading "جودة رديئة", "Poor quality". */
function Flag({ style }: BadgeProps) {
	return (
		<div
			style={{
				...style,
				height: 48,
				boxSizing: "border-box",
				padding: `0 ${space("sm")}px`,
				borderRadius: radius("pill"),
				background: `${color("error")}14`,
				color: color("error"),
				display: "flex",
				alignItems: "center",
				gap: space("xxs"),
			}}
		>
			<span style={{ ...prose("label-sm"), whiteSpace: "nowrap" }}>
				{pick({ ar: "جودة رديئة", en: "Poor quality" })}
			</span>
		</div>
	);
}
