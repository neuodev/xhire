import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { newLocationId } from "@xhire/common";
import type { ApplicantFilters } from "@xhire/db/schemas";
import { useState } from "react";

import { useApplicantFilters } from "@/components/applicants/filters";
import { useApplicationFilters } from "@/components/applications/filters";
import type { ApplicationFilters } from "@/components/applications/query";
import { FilterChips, FilterMenu, type FilterProps } from "@/components/common/filters";

/** The governorates a job's applicants live in, for the recruiter's searchable filter. */
const PLACES = [
	{ ar: "القاهرة", en: "Cairo" },
	{ ar: "الجيزة", en: "Giza" },
	{ ar: "الإسكندرية", en: "Alexandria" },
	{ ar: "الدقهلية", en: "Dakahlia" },
	{ ar: "الشرقية", en: "Sharqia" },
	{ ar: "القليوبية", en: "Qalyubia" },
	{ ar: "المنوفية", en: "Monufia" },
	{ ar: "الغربية", en: "Gharbia" },
	{ ar: "أسيوط", en: "Asyut" },
	{ ar: "أسوان", en: "Aswan" },
].map((name) => ({ id: newLocationId(), name }));

/** The button at the toolbar's end, the chips under it. */
function Toolbar(filtering: FilterProps) {
	return (
		<div className="bg-panel">
			<div className="flex h-11 items-center justify-end px-4">
				<FilterMenu {...filtering} />
			</div>
			<FilterChips {...filtering} />
		</div>
	);
}

/** A candidate's filters, from `initial`. */
function Filters({ initial }: { initial: ApplicationFilters }) {
	const [filters, setFilters] = useState(initial);
	return <Toolbar {...useApplicationFilters({ filters, onChange: setFilters })} />;
}

/** A recruiter's filters, none set, the governorate's values under a search. */
function ApplicantToolbar() {
	const [filters, setFilters] = useState<ApplicantFilters>({
		stages: [],
		statuses: [],
		places: [],
		experience: [],
		salary: [],
	});
	return <Toolbar {...useApplicantFilters({ filters, places: PLACES, onChange: setFilters })} />;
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

/** A recruiter's filters: the governorate's long list under a search. */
export const Searchable: Story = { render: () => <ApplicantToolbar /> };
