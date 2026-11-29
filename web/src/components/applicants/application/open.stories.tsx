import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { AddressLink, OpenPart } from "@/components/applicants/application/open";

/**
 * The links between an application's parts and the part open. A link keeps the filters of the list
 * the application was opened from: on a page at ?tab=screening&state=todo, a link to ?tab=analysis
 * leads to ?tab=analysis&state=todo (hover it to see). The open part takes the page as if placed
 * there directly, back at its top. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Applicants/Application/Open",
	component: AddressLink,
	parameters: {
		nextjs: {
			appDirectory: true,
			navigation: { query: { tab: "screening", state: "todo" } },
		},
	},
	args: {
		href: "/r/jobs/6b1f0c4e-2d3a-4f5b-9c8d-7e6f5a4b3c2d/applicants/0b7c1e2a?tab=analysis",
		className: "text-link underline",
		children: "Candidate analysis",
	},
	decorators: [
		(Story) => (
			<div className="bg-panel p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof AddressLink>;

export default meta;

/** A story of the links and the part. */
type Story = StoryObj<typeof meta>;

/** A link to another part, keeping the list's filter: its address ends in &state=todo. */
export const KeepsTheFilters: Story = {};

/** A link from a list with no filter: the part's address alone. */
export const NoFilters: Story = {
	parameters: { nextjs: { appDirectory: true, navigation: { query: { tab: "screening" } } } },
};

/** The part open, filling the page from its top. */
export const Part: Story = {
	render: () => (
		<OpenPart>
			<p className="text-body-md text-ink">The screening interview, as it opens.</p>
		</OpenPart>
	),
};
