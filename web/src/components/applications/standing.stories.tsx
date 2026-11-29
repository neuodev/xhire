import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import type { StageStatus, StepAction } from "@/applications/progress";
import { StandingIcon, StandingText, StepButton } from "@/components/applications/standing";

/**
 * Where a candidate's application stands in its stage, as both views of their applications show
 * it: each standing's icon beside its words, with its day; then each next step's button, in the
 * list and on the board, and none when nothing waits on them. Languages and themes come from the
 * toolbar.
 */
const meta = {
	title: "Applications/Standing",
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="bg-panel p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of the standing. */
type Story = StoryObj<typeof meta>;

/** A day, in ms: 24 × 60 × 60 × 1,000 = 86,400,000. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** The moment the standings are read at: 26 Oct 2026, 11:37 UTC. */
const NOW = 1_793_014_620_000;

/** Every standing there is, each with its day where it has one. */
const STATUSES: StageStatus[] = [
	{ kind: "analyzing" },
	{ kind: "ready", until: NOW + 5 * DAY_MS },
	{ kind: "stopped", until: NOW + 2 * DAY_MS },
	{ kind: "expired", on: NOW - DAY_MS },
	{ kind: "finished", on: NOW - 3 * DAY_MS },
	{ kind: "assigned" },
	{ kind: "in-review", since: NOW - DAY_MS },
];

/** A standing's icon beside its words. */
function Standing({ status }: { status: StageStatus }) {
	return (
		<li className="flex items-center gap-2">
			<StandingIcon status={status} />
			<StandingText status={status} />
		</li>
	);
}

/** Every standing: under analysis, open, stopped, lapsed, finished, to do, in review. */
export const EveryStanding: Story = {
	render: () => (
		<ul className="flex flex-col gap-3">
			{STATUSES.map((status) => (
				<Standing key={status.kind} status={status} />
			))}
		</ul>
	),
};

/** Every next step a candidate can have. */
const ACTIONS: StepAction[] = [
	"start-screening",
	"continue-screening",
	"open-assessment",
	"start-technical",
	"continue-technical",
];

/** Each step's button, as `view` puts it. */
function Steps({ view }: { view: "list" | "columns" }) {
	return (
		<div className="flex flex-col items-start gap-3">
			{ACTIONS.map((action) => (
				<StepButton key={action} step={{ action, href: "/c/applications" }} view={view} />
			))}
		</div>
	);
}

/** Each next step's button, in the list. */
export const StepsInList: Story = { render: () => <Steps view="list" /> };

/** Each next step's button, on the board. */
export const StepsOnBoard: Story = { render: () => <Steps view="columns" /> };

/** Nothing waits on the candidate: no button at all. */
export const NoStep: Story = { render: () => <StepButton step={null} view="list" /> };
