import type { ReactNode } from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { Gate, ScanLine, Tab } from "@/projects/explainer/components/assessment/gate";
import { camera } from "@/projects/explainer/components/assessment/path";
import { SubmissionCard } from "@/projects/explainer/components/assessment/submission";
import { fade, submissions } from "@/projects/explainer/components/assessment/timing";
import { clamp } from "@/projects/explainer/components/motion";
import { Stage } from "@/projects/explainer/components/stage";
import { useFormat, type VersionProps } from "@/projects/explainer/format";

/**
 * The shortlisted candidates' task submissions queue up and pass through Xhire's gate one by
 * one, the gate lighting up with each verdict. Genuine work gets a blue check and stacks in a
 * column; poor work, like AI output passed off unchecked, is flagged red and drops out. In
 * landscape the lane runs right to left, the column on the left; in portrait it runs top to
 * bottom, the column under the gate, and the camera follows the work down.
 */
export function Assessment({ format, theme, language }: VersionProps) {
	return (
		<Stage
			format={format}
			theme={theme}
			language={language}
		>
			<Fade>
				<Camera>
					<Gate />
					<Submissions />
					<ScanLines />
					<Tab />
				</Camera>
			</Fade>
		</Stage>
	);
}

/**
 * The scene's content fading to the plain canvas over its last frames. Its own component, so
 * the fade's frames are read once Stage has set the language they depend on.
 */
function Fade({ children }: { children: ReactNode }) {
	const frame = useCurrentFrame();
	const opacity = interpolate(frame, [fade.from, fade.to], [1, 0], clamp);
	return <AbsoluteFill style={{ opacity }}>{children}</AbsoluteFill>;
}

/**
 * Moves the whole lane up or down so what is on screen stays centred (path.ts). Landscape has
 * no camera, so its parts sit straight on the frame.
 */
function Camera({ children }: { children: ReactNode }) {
	const frame = useCurrentFrame();
	const format = useFormat();
	if (format === "landscape") return children;
	return (
		<AbsoluteFill style={{ translate: `0 ${camera({ frame, format })}px` }}>
			{children}
		</AbsoluteFill>
	);
}

/** The cards, back of the queue first so the front card sits on top. */
function Submissions() {
	const ordered = submissions.map((submission, index) => ({ submission, index })).reverse();

	return ordered.map(({ submission, index }) => (
		<SubmissionCard
			key={submission.file}
			submission={submission}
			index={index}
		/>
	));
}

/** One scan line per card, each shown only while its card settles in the gate. */
function ScanLines() {
	return submissions.map((submission) => (
		<ScanLine
			key={submission.file}
			submission={submission}
		/>
	));
}
