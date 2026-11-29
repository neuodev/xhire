import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { newLocationId, STAGES } from "@xhire/common";
import {
	APPLICANT_STATUSES,
	type ApplicantPlace,
	EXPERIENCE_RANGES,
	NO_APPLICANT_FILTERS,
} from "@xhire/db/schemas";
import { BriefcaseBusiness } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { userEvent } from "storybook/test";
import { z } from "zod";

import { useApplicantFilters } from "@/components/applicants/filters";
import { Empty } from "@/components/common/empty";
import {
	FilterChips,
	FilterMenu,
	type FilterProps,
	NoFilterMatches,
	NoMatches,
	useStageFilter,
	useStatusFilter,
} from "@/components/common/filters";

/**
 * A list's filters, as Linear's, with a job's applicants' stage, state and experience: the filter
 * button at a toolbar's end, and the filters set as chips under it, each opening its values,
 * removed by its ×, with + to add another; none set, one, several with more than one value each;
 * the menu and a chip opened; then the pages saying nothing matches the filters, or a search.
 * Every change applies at once. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Common/Filters",
	parameters: { nextjs: { appDirectory: true } },
} satisfies Meta;

export default meta;

/** A story of the filters. */
type Story = StoryObj<typeof meta>;

/** The values chosen, by filter: stages, states and experience ranges. */
const ChosenSchema = z.strictObject({
	stages: z.array(z.enum(STAGES)),
	statuses: z.array(z.enum(APPLICANT_STATUSES)),
	experience: z.array(z.enum(EXPERIENCE_RANGES)),
});

/** See ChosenSchema. */
type Chosen = z.infer<typeof ChosenSchema>;

/** Nothing chosen. */
const NONE: Chosen = { stages: [], statuses: [], experience: [] };

/** The filters' props, from `chosen`, each change told to `onChosen`. */
function useSampleFilters(chosen: Chosen, onChosen: (chosen: Chosen) => void): FilterProps {
	const t = useTranslations("applicants");
	const stages = useStageFilter(chosen.stages);
	const statuses = useStatusFilter({
		statuses: APPLICANT_STATUSES,
		chosen: chosen.statuses,
		labelOf: (status) => t(`filters.statuses.${status}`),
	});
	return {
		track: "story",
		onChange: (id, values) => onChosen(ChosenSchema.parse({ ...chosen, [id]: values })),
		filters: [
			stages,
			statuses,
			{
				id: "experience",
				icon: BriefcaseBusiness,
				name: t("fields.experience"),
				is: t("filters.is.experience"),
				chosen: chosen.experience,
				choices: EXPERIENCE_RANGES.map((value) => ({
					value,
					label: t(`filters.experience.${value}`),
					mark: null,
				})),
			},
		],
	};
}

/** A toolbar with the filter button at its end, then the chips under it, from `initial`. */
function Toolbar({ initial }: { initial: Chosen }) {
	const [chosen, setChosen] = useState(initial);
	const filtering = useSampleFilters(chosen, setChosen);
	return (
		<div className="flex h-96 flex-col bg-panel">
			<div className="flex h-12 items-center justify-end border-b-[0.5px] border-panel-edge px-6">
				<FilterMenu {...filtering} />
			</div>
			<FilterChips {...filtering} />
		</div>
	);
}

/**
 * Opens the menu whose trigger `selector` finds in the story, from the keyboard: a menu's trigger
 * opens on Enter, where a click played in the story does not open it.
 */
async function openMenu(canvas: HTMLElement, selector: string) {
	const found = canvas.querySelector<HTMLElement>(selector);
	if (found === null) throw new Error(`Nothing matches ${selector}`);
	found.focus();
	await userEvent.keyboard("{Enter}");
}

/** One filter set, one value: "Stage is Assessment". */
const ONE: Chosen = { ...NONE, stages: ["assessment"] };

/** Every filter set, each with more than one value: "State is In progress +1". */
const SEVERAL: Chosen = {
	stages: ["screening", "assessment"],
	statuses: ["in-progress", "done"],
	experience: ["3-5", "6-9", "10-plus"],
};

/** No filter set: the button alone, no row of chips. */
export const NoneSet: Story = { render: () => <Toolbar initial={NONE} /> };

/** One filter set, as its chip, then +. */
export const OneSet: Story = { render: () => <Toolbar initial={ONE} /> };

/** Every filter set with several values, each chip naming the first and how many more. */
export const SeveralSet: Story = { render: () => <Toolbar initial={SEVERAL} /> };

/** The filter button's menu open, listing every filter. */
export const MenuOpen: Story = {
	render: () => <Toolbar initial={NONE} />,
	play: async ({ canvasElement }) => openMenu(canvasElement, '[data-track="filter-story"]'),
};

/** A chip opened, its values checked while chosen. */
export const ChipOpen: Story = {
	render: () => <Toolbar initial={SEVERAL} />,
	play: async ({ canvasElement }) => openMenu(canvasElement, '[data-track="edit-story-filter"]'),
};

/**
 * The governorates a job's applicants live in, for the place filter's search. Named in English
 * only: the Arabic toolbar shows them in English too.
 */
const PLACES: ApplicantPlace[] = [
	"Cairo",
	"Giza",
	"Alexandria",
	"Dakahlia",
	"Sharqia",
	"Qalyubia",
	"Monufia",
	"Gharbia",
	"Asyut",
	"Aswan",
].map((en) => ({ id: newLocationId(), name: { ar: null, en } }));

/** A job's applicants' filters, none set, the place filter's long list of values searchable. */
function ApplicantToolbar() {
	const [filters, setFilters] = useState(NO_APPLICANT_FILTERS);
	const filtering = useApplicantFilters({ filters, places: PLACES, onChange: setFilters });
	return (
		<div className="flex h-96 flex-col bg-panel">
			<div className="flex h-12 items-center justify-end border-b-[0.5px] border-panel-edge px-6">
				<FilterMenu {...filtering} />
			</div>
			<FilterChips {...filtering} />
		</div>
	);
}

/** The menu open on a job's applicants' filters: the place filter's values come under a search. */
export const Searchable: Story = {
	render: () => <ApplicantToolbar />,
	play: async ({ canvasElement }) => openMenu(canvasElement, '[data-track="filter-applicant"]'),
};

/** Nothing matches the filters: the picture, and the button clearing them. */
export const NoFilterMatch: Story = {
	render: () => <NoFilterMatchPage />,
};

/** The page saying no applicant matches the filters. */
function NoFilterMatchPage() {
	const t = useTranslations("applicants");
	return <NoFilterMatches title={t("filters.noMatch")} track="story" onClear={() => undefined} />;
}

/** Nothing matches a search: the same picture, its title naming the search, nothing to do. */
export const NoSearchMatch: Story = {
	render: () => <NoSearchMatchPage />,
};

/** The page saying no applicant matches the name searched. */
function NoSearchMatchPage() {
	const t = useTranslations("applicants");
	return <Empty picture={<NoMatches />} title={t("noMatch", { query: "Galal" })} />;
}
