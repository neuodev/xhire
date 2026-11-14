import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { SettingsTabSkeleton, SettingsTabs } from "@/components/recruiters/tabs";

/** The recruiter's settings tabs, as stills: each tab open, and each loading under them. */
const meta = {
	title: "Settings/Tabs",
	component: SettingsTabs,
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="mx-auto flex max-w-160 flex-col gap-8 px-8 py-16">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof SettingsTabs>;

export default meta;

/** A story of the tabs. */
type Story = StoryObj<typeof meta>;

/** Account open, at /r/settings. */
export const Account: Story = {};

/** Company open, at /r/settings?tab=company. */
export const Company: Story = {
	parameters: { nextjs: { appDirectory: true, navigation: { query: { tab: "company" } } } },
};

/** Account loading under its tabs. */
export const AccountLoading: Story = {
	render: () => (
		<>
			<SettingsTabs />
			<SettingsTabSkeleton tab="account" />
		</>
	),
};

/** Company loading under its tabs. */
export const CompanyLoading: Story = {
	parameters: Company.parameters,
	render: () => (
		<>
			<SettingsTabs />
			<SettingsTabSkeleton tab="company" />
		</>
	),
};
