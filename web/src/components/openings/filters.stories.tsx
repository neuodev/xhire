import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { userEvent } from "storybook/test";

import { Filters } from "@/components/openings/filters";
import { type ChosenFilters, NOTHING_CHOSEN } from "@/components/openings/query";

/**
 * The bar of filters over a candidate's open jobs: nothing chosen; some chosen, with "Clear
 * filters" at the bar's end; every filter set, several values each; and the seniority's menu
 * open. A city or a skill is searched on the server as it is typed, which Storybook has none of,
 * so a search there finds nothing. Each change applies at once. Languages and themes come from
 * the toolbar.
 */
const meta = {
	title: "Openings/Filters",
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="flex h-96 flex-col bg-panel">
				<Story />
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of the filters. */
type Story = StoryObj<typeof meta>;

/** The filters from `initial`, changing as they are picked. */
function Bar({ initial }: { initial: ChosenFilters }) {
	const [chosen, setChosen] = useState(initial);
	return <Filters chosen={chosen} onChange={setChosen} />;
}

/** Cairo, as a chosen city. */
const CAIRO = { value: "6a7b8c9d-0e1f-4a2b-8c3d-e4f5a6b7c8d9", label: "Cairo" };

/** Senior remote jobs. */
const SOME: ChosenFilters = { ...NOTHING_CHOSEN, seniorities: ["senior"], workplaces: ["remote"] };

/** Every filter set, several values each. */
const EVERY: ChosenFilters = {
	seniorities: ["mid", "senior", "lead"],
	employmentTypes: ["full-time", "contract"],
	workplaces: ["hybrid", "remote"],
	places: [CAIRO, { value: "7b8c9d0e-1f2a-4b3c-9d4e-f5a6b7c8d9e0", label: "Giza" }],
	skills: [
		{ value: "8c9d0e1f-2a3b-4c4d-8e5f-a6b7c8d9e0f1", label: "TypeScript" },
		{ value: "9d0e1f2a-3b4c-4d5e-9f6a-b7c8d9e0f1a2", label: "React" },
	],
};

/** Nothing chosen: each filter's name, in grey. */
export const NoneChosen: Story = { render: () => <Bar initial={NOTHING_CHOSEN} /> };

/** Some chosen, in ink, and "Clear filters" at the bar's end. */
export const SomeChosen: Story = { render: () => <Bar initial={SOME} /> };

/** Every filter set: each its first value and how many more. */
export const EveryChosen: Story = { render: () => <Bar initial={EVERY} /> };

/** The seniority's menu open, the senior checked. */
export const SeniorityOpen: Story = {
	render: () => <Bar initial={SOME} />,
	play: async ({ canvasElement }) => {
		const chip = canvasElement.querySelector<HTMLElement>("fieldset button");
		if (chip === null) throw new Error("The seniority filter is not drawn");
		chip.focus();
		await userEvent.keyboard("{ArrowDown}");
	},
};
