import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import {
	JobAssessmentSkeleton,
	JobQuestionSkeleton,
	JobSkeleton,
} from "@/components/jobs/skeleton";

/**
 * A job while it loads, in its page's shape: a draft's form, with its budget's card; a published
 * job, its status first among its properties; and a published job's assessment and technical
 * question. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Jobs/Skeleton",
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="flex min-h-dvh flex-col bg-panel">
				<Story />
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of the skeletons. */
type Story = StoryObj<typeof meta>;

/** A draft while it loads: its properties, its skills and its budget. */
export const Draft: Story = { render: () => <JobSkeleton kind="draft" /> };

/** A published job while it loads: its status, its properties and its skills. */
export const Published: Story = { render: () => <JobSkeleton kind="published" /> };

/** A published job's assessment while it loads. */
export const Assessment: Story = { render: () => <JobAssessmentSkeleton /> };

/** A published job's technical question while it loads. */
export const Question: Story = { render: () => <JobQuestionSkeleton /> };
