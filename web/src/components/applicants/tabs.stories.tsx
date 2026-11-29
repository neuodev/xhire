import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { asJobId } from "@xhire/common";

import type { Display } from "@/components/applicants/display";
import { DisplayMenu } from "@/components/applicants/menu";
import { JobTabs, JobTabsSkeleton } from "@/components/applicants/tabs";
import { Divider, ViewSwitch } from "@/components/common/views";
import { Navbar } from "@/components/navbar";

/**
 * A published job's tabs, as Linear's view tabs in the toolbar under the job's navbar: each tab the current one; the
 * applicants' with the page's controls at the bar's end, and a count in the thousands; and the
 * tabs while their page loads, the count a skeleton, with and without controls. Languages and
 * themes come from the toolbar.
 */
const meta = {
	title: "Applicants/Tabs",
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="min-h-dvh bg-panel">
				<Navbar crumbs={[{ label: "Senior Backend Engineer" }]} />
				<Story />
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of the tabs. */
type Story = StoryObj<typeof meta>;

/** The job the tabs are of. */
const JOB = asJobId("6b1f0c4e-2d3a-4f5b-9c8d-7e6f5a4b3c2d");

/** How many applied. */
const COUNT = 12;

/** How many applied to a popular job: 12,480. */
const MANY = 12480;

/** The display the controls show: a list by stage, newest first. */
const DISPLAY: Display = {
	layout: "list",
	grouping: "stage",
	sort: "newest",
	empty: false,
	properties: ["location", "experience", "state", "salary", "applied"],
};

/** The controls the applicants' page puts at the bar's end: its display menu and view switch. */
function Controls() {
	return (
		<>
			<DisplayMenu display={DISPLAY} onUpdate={() => undefined} />
			<Divider />
			<ViewSwitch view="list" onPick={() => undefined} track="story-view" />
		</>
	);
}

/** The overview open. */
export const Overview: Story = {
	render: () => <JobTabs jobId={JOB} count={COUNT} current="overview" />,
};

/** The assessment open. */
export const Assessment: Story = {
	render: () => <JobTabs jobId={JOB} count={COUNT} current="assessment" />,
};

/** The technical question open. */
export const Question: Story = {
	render: () => <JobTabs jobId={JOB} count={COUNT} current="question" />,
};

/** The applicants open, the page's controls at the bar's end. */
export const Applicants: Story = {
	render: () => (
		<JobTabs jobId={JOB} count={COUNT} current="applicants">
			<Controls />
		</JobTabs>
	),
};

/** No one applied yet. */
export const NoApplicants: Story = {
	render: () => <JobTabs jobId={JOB} count={0} current="applicants" />,
};

/** Thousands applied, in Western digits. */
export const ManyApplicants: Story = {
	render: () => (
		<JobTabs jobId={JOB} count={MANY} current="applicants">
			<Controls />
		</JobTabs>
	),
};

/** The tabs while the overview loads, the applicants' count a skeleton. */
export const Loading: Story = { render: () => <JobTabsSkeleton current="overview" /> };

/** The tabs while the applicants load, the page's controls at the bar's end. */
export const LoadingApplicants: Story = {
	render: () => (
		<JobTabsSkeleton current="applicants">
			<Controls />
		</JobTabsSkeleton>
	),
};
