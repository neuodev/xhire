import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { Gate, ScanLine, Tab } from "@/projects/explainer/components/assessment/gate";
import { SubmissionCard } from "@/projects/explainer/components/assessment/submission";
import { fade, submissions } from "@/projects/explainer/components/assessment/timing";
import { clamp } from "@/projects/explainer/components/motion";
import { Stage } from "@/projects/explainer/components/stage";

// The shortlisted candidates' task submissions queue on the right and pass through Xhire's gate
// one by one, the gate lighting up with each verdict. Genuine work gets a blue check and stacks in a column on the left; poor work, like AI output passed off unchecked,
// is flagged red and drops out.
export function Assessment() {
	const frame = useCurrentFrame();
	const opacity = interpolate(frame, [fade.from, fade.to], [1, 0], clamp);

	return (
		<Stage>
			<AbsoluteFill style={{ opacity }}>
				<Gate />
				<Submissions />
				<ScanLines />
				<Tab />
			</AbsoluteFill>
		</Stage>
	);
}

// The cards, back of the queue first so the front card sits on top.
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

// One scan line per card, each shown only while its card settles in the gate.
function ScanLines() {
	return submissions.map((submission) => (
		<ScanLine
			key={submission.file}
			submission={submission}
		/>
	));
}
