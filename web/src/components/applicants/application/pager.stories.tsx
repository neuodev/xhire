import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { asApplicationId, asJobId } from "@xhire/common";

import {
	ApplicationPager,
	ApplicationPagerSkeleton,
} from "@/components/applicants/application/pager";

/**
 * The pager at an application's toolbar end: its place in the list, then the steps up and down to
 * the applicants around it; at the list's top or bottom, that step disabled; alone in the list,
 * both; a long list's numbers; nothing for an application the list does not hold; and its
 * skeleton. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Applicants/Application/Pager",
	component: ApplicationPager,
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="flex h-12 items-center justify-end bg-panel px-6">
				<Story />
			</div>
		),
	],
	args: {
		jobId: asJobId("6b1f0c4e-2d3a-4f5b-9c8d-7e6f5a4b3c2d"),
		neighbours: {
			previous: asApplicationId("0b7c1e2a-3d4f-4a5b-8c6d-9e0f1a2b0001"),
			next: asApplicationId("0b7c1e2a-3d4f-4a5b-8c6d-9e0f1a2b0003"),
			place: 2,
			total: 10,
		},
	},
} satisfies Meta<typeof ApplicationPager>;

export default meta;

/** A story of the pager. */
type Story = StoryObj<typeof meta>;

/** Partway down the list: both steps at hand. */
export const Middle: Story = {};

/** The list's first: up disabled. */
export const First: Story = {
	args: {
		neighbours: {
			next: asApplicationId("0b7c1e2a-3d4f-4a5b-8c6d-9e0f1a2b0002"),
			place: 1,
			total: 10,
		},
	},
};

/** The list's last: down disabled. */
export const Last: Story = {
	args: {
		neighbours: {
			previous: asApplicationId("0b7c1e2a-3d4f-4a5b-8c6d-9e0f1a2b0009"),
			place: 10,
			total: 10,
		},
	},
};

/** Alone in the list: both steps disabled. */
export const Alone: Story = { args: { neighbours: { place: 1, total: 1 } } };

/** A long list, its numbers grouped: "1,240 of 12,480". */
export const LongList: Story = {
	args: {
		neighbours: {
			previous: asApplicationId("0b7c1e2a-3d4f-4a5b-8c6d-9e0f1a2b1239"),
			next: asApplicationId("0b7c1e2a-3d4f-4a5b-8c6d-9e0f1a2b1241"),
			place: 1_240,
			total: 12_480,
		},
	},
};

/** An application the list's filters leave out: no pager. */
export const OutsideTheList: Story = { args: { neighbours: null } };

/** The pager while it loads. */
export const Loading: Story = { render: () => <ApplicationPagerSkeleton /> };
