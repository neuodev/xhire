import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";

import { useApplicationFilters } from "@/components/applications/filters";
import type { ApplicationFilters } from "@/components/applications/query";
import { FilterChips, FilterMenu } from "@/components/common/filters";

/** A candidate's filters from `initial`, the button at the toolbar's end, the chips under it. */
function Filters({ initial }: { initial: ApplicationFilters }) {
	const [filters, setFilters] = useState(initial);
	const filtering = useApplicationFilters({ filters, onChange: setFilters });
	return (
		<div className="bg-panel">
			<div className="flex h-11 items-center justify-end px-4">
				<FilterMenu {...filtering} />
			</div>
			<FilterChips {...filtering} />
		</div>
	);
}

/**
 * The filter button, its menu of filters and each filter's values, and the chips of the filters
 * set. Open the button to see the menu.
 */
const meta = {
	title: "Common/Filters",
	component: Filters,
	args: { initial: { stages: [], statuses: [] } },
} satisfies Meta<typeof Filters>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Nothing set: the button alone. */
export const Unset: Story = {};

/** One filter set: its chip under the toolbar. */
export const One: Story = { args: { initial: { stages: [], statuses: ["in-progress"] } } };

/** Several values of both filters: chips summing up what is chosen. */
export const Many: Story = {
	args: {
		initial: { stages: ["analysis", "screening", "assessment"], statuses: ["todo", "done"] },
	},
};
