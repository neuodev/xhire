import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import {
	JobAssessmentSkeleton,
	JobQuestionSkeleton,
	JobSkeleton,
} from "@/components/jobs/skeleton";
import { PublishedTabsSkeleton } from "@/components/jobs/tabs";

/**
 * A published job's tabs while its page loads, one story per tab ?tab= can ask for: the tab open
 * over its own skeleton, as the job's loading.tsx draws them. A tab we do not know opens the
 * overview. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Jobs/Tabs",
	component: PublishedTabsSkeleton,
	args: {
		panels: {
			overview: <JobSkeleton kind="published" />,
			assessment: <JobAssessmentSkeleton />,
			question: <JobQuestionSkeleton />,
		},
	},
	parameters: { nextjs: { appDirectory: true } },
} satisfies Meta<typeof PublishedTabsSkeleton>;

export default meta;

/** A story of the tabs. */
type Story = StoryObj<typeof meta>;

/** The address's query asking for a tab, as the page is opened with it: ?tab=assessment. */
function asking(tab: string) {
	return { nextjs: { appDirectory: true, navigation: { query: { tab } } } };
}

/** No ?tab=: the overview open over the job's skeleton. */
export const Overview: Story = {};

/** ?tab=assessment: the assessment open over its skeleton. */
export const Assessment: Story = { parameters: asking("assessment") };

/** ?tab=question: the technical question open over its skeleton. */
export const Question: Story = { parameters: asking("question") };

/** ?tab= naming no tab: the overview, as for none. */
export const Unknown: Story = { parameters: asking("unknown") };
