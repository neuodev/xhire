import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useTranslations } from "next-intl";

import { type Status, StatusIcon } from "@/components/common/status";
import { StepsSkeleton, TimelineStep } from "@/components/common/timeline";

/**
 * A timeline: its steps, each marker on the line joining them, the one reached marked current; a
 * single step, with no line; a step that says a lot; and the steps while they load, their names
 * known. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Common/Timeline",
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="max-w-xl p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of the timeline. */
type Story = StoryObj<typeof meta>;

/** A step as the stories draw it: its stage, where it stands, and what it says under its name. */
type Step = {
	stage: "analysis" | "screening" | "assessment" | "technical";
	status: Status;
	text: string;
};

/** An application's steps: two done, one under way, one not reached. */
const STEPS: readonly Step[] = [
	{ stage: "analysis", status: "done", text: "1 flag, Weekly on GitHub" },
	{ stage: "screening", status: "done", text: "14:32 long, 8 of 9 questions" },
	{ stage: "assessment", status: "in-progress", text: "Rate limiter, 6 of 8 checks" },
	{ stage: "technical", status: "todo", text: "No activity yet" },
];

/** The stage the application has reached. */
const REACHED = "assessment";

/** A step's summary long enough to wrap over several lines. */
const LONG_TEXT =
	"Backend engineer at two fintech companies. Led the payments rewrite that cut settlement from 4 minutes to 30 seconds, owned on-call for a team of 6, and moved 40,000 merchants to the new ledger without downtime, though vague on who designed its reconciliation.";

/** A step: its mark, its stage's name, and what it says. */
function StepItem({ step }: { step: Step }) {
	const t = useTranslations("billing.stages");
	return (
		<TimelineStep
			marker={<StatusIcon status={step.status} size="md" />}
			current={step.stage === REACHED}
		>
			<h3 className="text-label-sm text-ink">{t(step.stage)}</h3>
			<p className="text-body-sm text-body">{step.text}</p>
		</TimelineStep>
	);
}

/** Steps along the line, the one reached marked current for screen readers. */
export const Steps: Story = {
	render: () => (
		<ol className="flex flex-col">
			{STEPS.map((step) => (
				<StepItem key={step.stage} step={step} />
			))}
		</ol>
	),
};

/** A single step: the last, so no line runs down from it. */
export const Single: Story = {
	render: () => (
		<ol className="flex flex-col">
			<StepItem step={{ stage: "analysis", status: "in-progress", text: "Analysing" }} />
		</ol>
	),
};

/** A step whose text wraps over several lines, the line running down beside it. */
export const LongContent: Story = {
	render: () => (
		<ol className="flex flex-col">
			<StepItem step={{ stage: "analysis", status: "done", text: LONG_TEXT }} />
			<StepItem step={{ stage: "screening", status: "todo", text: "No activity yet" }} />
		</ol>
	),
};

/** The steps while they load: their names, each with a bar as wide as its place makes it. */
function LoadingSteps() {
	const t = useTranslations("billing.stages");
	return <StepsSkeleton names={STEPS.map((step) => t(step.stage))} />;
}

/** The steps while they load: their names known before anything is read. */
export const Loading: Story = { render: () => <LoadingSteps /> };
