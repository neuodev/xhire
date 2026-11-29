import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { asApplicationId, asJobId } from "@xhire/common";
import type { StageStates } from "@xhire/db/schemas";

import { ApplicationTabs, ApplicationTabsSkeleton } from "@/components/applicants/application/tabs";

/**
 * An application's toolbar: its overview and its four stages, each stage marked by where the
 * applicant stands in it, the one the address names current, and the open tab's views at the bar's
 * end (candidate analysis's CV, LinkedIn and GitHub; the assessment's). Just applied, partway, every
 * stage done, stopped; each tab open; and the skeleton. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Applicants/Application/Tabs",
	component: ApplicationTabs,
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="bg-panel">
				<Story />
			</div>
		),
	],
	args: {
		jobId: asJobId("6b1f0c4e-2d3a-4f5b-9c8d-7e6f5a4b3c2d"),
		applicationId: asApplicationId("0b7c1e2a-3d4f-4a5b-8c6d-9e0f1a2b3c4d"),
		states: {
			analysis: "analyzed",
			screening: "completed",
			assessment: "assigned",
			technical: null,
		},
	},
} satisfies Meta<typeof ApplicationTabs>;

export default meta;

/** A story of the tabs. */
type Story = StoryObj<typeof meta>;

/** The page opened at `tab` (and `view`), as its address names it: ?tab=analysis&view=github. */
function at(tab: string, view?: string) {
	const query = view === undefined ? { tab } : { tab, view };
	return { nextjs: { appDirectory: true, navigation: { query } } };
}

/** Where an applicant just in stands: under analysis, nothing after. */
const JUST_APPLIED: StageStates = {
	analysis: "reading",
	screening: null,
	assessment: null,
	technical: null,
};

/** Every stage done. */
const ALL_DONE: StageStates = {
	analysis: "analyzed",
	screening: "completed",
	assessment: "evaluated",
	technical: "completed",
};

/** Stopped at the screening interview, which expired. */
const STOPPED: StageStates = {
	analysis: "analyzed",
	screening: "expired",
	assessment: null,
	technical: null,
};

/** The overview open, partway: analysed, screened, the assessment assigned. */
export const Overview: Story = {};

/** Candidate analysis open, at its CV: its three views at the bar's end. */
export const Analysis: Story = { parameters: at("analysis", "cv") };

/** Candidate analysis open at GitHub. */
export const AnalysisGithub: Story = { parameters: at("analysis", "github") };

/** The screening interview open. */
export const Screening: Story = { parameters: at("screening") };

/** The assessment open: its views at the bar's end. */
export const Assessment: Story = { parameters: at("assessment") };

/** The technical interview open, before the applicant reached it. */
export const Technical: Story = { parameters: at("technical") };

/** Just applied: only analysis marked. */
export const JustApplied: Story = { args: { states: JUST_APPLIED } };

/** Every stage done. */
export const AllDone: Story = { args: { states: ALL_DONE } };

/** Stopped: the screening's mark says why on hover. */
export const Stopped: Story = { args: { states: STOPPED } };

/** The tabs while the page loads, the overview's panel under them. */
export const Loading: Story = {
	render: () => (
		<ApplicationTabsSkeleton
			panels={{ overview: <p className="p-6 text-body-sm text-mute">The overview's skeleton</p> }}
		/>
	),
};
