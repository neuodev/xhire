import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { userEvent } from "storybook/test";

import { type Display, PROPERTIES } from "@/components/applicants/display";
import { DisplayMenu, useDisplay } from "@/components/applicants/menu";

/**
 * A job's applicants' display menu, opened as each story loads: grouped by stage, with the switch
 * for empty stages, off or on; ungrouped, without it; on the board; with every property shown, or
 * none. Each choice applies at once and is kept in its cookie, as on the page. Languages and
 * themes come from the toolbar.
 */
const meta = {
	title: "Applicants/Display menu",
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="flex h-[28rem] justify-end p-6">
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		const button = canvasElement.querySelector<HTMLElement>('[data-track="display-applicants"]');
		if (button === null) throw new Error("The display button is not drawn");
		await userEvent.click(button);
	},
} satisfies Meta;

export default meta;

/** A story of the menu. */
type Story = StoryObj<typeof meta>;

/** The display until the recruiter changes it: a list by stage, newest first, all but time. */
const DEFAULT: Display = {
	layout: "list",
	grouping: "stage",
	sort: "newest",
	empty: false,
	properties: PROPERTIES.filter((property) => property !== "time"),
};

/** The menu from `initial`, each choice shown at once. */
function Menu({ initial }: { initial: Display }) {
	const chosen = useDisplay(initial);
	return <DisplayMenu display={chosen.display} onUpdate={chosen.update} />;
}

/** Grouped by stage, empty stages hidden: the default. */
export const ByStage: Story = { render: () => <Menu initial={DEFAULT} /> };

/** Grouped by stage, empty stages shown, the most experienced first. */
export const EmptyStagesShown: Story = {
	render: () => <Menu initial={{ ...DEFAULT, empty: true, sort: "experience" }} />,
};

/** One list, so no switch for empty stages. */
export const Ungrouped: Story = {
	render: () => <Menu initial={{ ...DEFAULT, grouping: "none", sort: "salary" }} />,
};

/** On the board, always by stage, so the switch shows whatever the list's grouping. */
export const Board: Story = {
	render: () => <Menu initial={{ ...DEFAULT, layout: "columns", grouping: "none" }} />,
};

/** Every property shown, time in stage too. */
export const EveryProperty: Story = {
	render: () => <Menu initial={{ ...DEFAULT, properties: [...PROPERTIES] }} />,
};

/** No property shown: each line or card only the applicant's name. */
export const NoProperty: Story = {
	render: () => <Menu initial={{ ...DEFAULT, properties: [] }} />,
};
