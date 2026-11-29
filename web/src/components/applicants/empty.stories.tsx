import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { STAGES } from "@xhire/common";

import { EmptyApplicants, EmptyStage } from "@/components/applicants/empty";

/**
 * A job's applicants' empty pictures: no one applied to an open job (its link) or a closed one
 * (a padlock); then each stage no one has reached, under its header in the list. Languages and
 * themes come from the toolbar; on a dark page the drawings invert.
 */
const meta = {
	title: "Applicants/Empty",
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

/** A story of the pictures. */
type Story = StoryObj<typeof meta>;

/** No one applied to an open job yet: its link. */
export const OpenJob: Story = { render: () => <EmptyApplicants closed={false} /> };

/** A closed job no one applied to: a padlock. */
export const ClosedJob: Story = { render: () => <EmptyApplicants closed /> };

/** Each stage no one has reached, its picture over its caption. */
export const EmptyStages: Story = {
	render: () => (
		<div className="grid grid-cols-2 gap-6">
			{STAGES.map((stage) => (
				<EmptyStage key={stage} stage={stage} />
			))}
		</div>
	),
};
