import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { SENIORITIES } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { userEvent } from "storybook/test";

import { MultiSelect, SearchMultiSelect } from "@/components/common/multiselect";
import type { Option } from "@/components/common/select";

/**
 * A filter chip picking any number of options, as Linear's filters: its name in grey while nothing
 * is chosen, then the first choice in ink and how many more; its menu open with the choices
 * checked; and one searched as it is typed, the choices leading its menu. Each check applies at
 * once. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Common/Multi-select",
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="flex h-96 flex-col items-start bg-panel p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of the multi-select. */
type Story = StoryObj<typeof meta>;

/** The seniority filter, the seniorities in `initial` chosen, changing as they are checked. */
function Seniority({ initial }: { initial: readonly string[] }) {
	const t = useTranslations("job.form");
	const options: Option[] = SENIORITIES.map((value) => ({
		value,
		label: t(`seniorities.${value}`),
	}));
	const [value, setValue] = useState(options.filter((option) => initial.includes(option.value)));
	return <MultiSelect label={t("seniority")} options={options} value={value} onChange={setValue} />;
}

/** Opens the story's chip from the keyboard. */
async function openChip({ canvasElement }: { canvasElement: HTMLElement }) {
	const chip = canvasElement.querySelector<HTMLElement>("button");
	if (chip === null) throw new Error("The chip is not drawn");
	chip.focus();
	await userEvent.keyboard("{ArrowDown}");
}

/** Nothing chosen: the filter's name, in grey. */
export const NoneChosen: Story = { render: () => <Seniority initial={[]} /> };

/** One chosen: its name, in ink. */
export const OneChosen: Story = { render: () => <Seniority initial={["senior"]} /> };

/** Three chosen: the first, and how many more. */
export const SeveralChosen: Story = {
	render: () => <Seniority initial={["mid", "senior", "lead"]} />,
};

/** The menu open, the choices checked. */
export const Open: Story = {
	render: () => <Seniority initial={["mid", "senior"]} />,
	play: openChip,
};

/** The cities a search finds, as the server would answer it. */
const CITIES: Option[] = [
	{ value: "4e5f6a7b-8c9d-4e0f-a1b2-c3d4e5f6a7b8", label: "Nasr City" },
	{ value: "5f6a7b8c-9d0e-4f1a-b2c3-d4e5f6a7b8c9", label: "New Cairo" },
	{ value: "6a7b8c9d-0e1f-4a2b-8c3d-e4f5a6b7c8d9", label: "Cairo" },
];

/** The cities whose names hold `query`, ignoring case. */
async function searchCities(query: string): Promise<Option[]> {
	return CITIES.filter((city) => city.label.toLowerCase().includes(query.toLowerCase()));
}

/** The city filter, searched as it is typed, from `initial`. */
function City({ initial }: { initial: Option[] }) {
	const t = useTranslations("openings.filters");
	const [value, setValue] = useState(initial);
	return (
		<SearchMultiSelect label={t("place")} value={value} search={searchCities} onChange={setValue} />
	);
}

/** Searched, nothing chosen. */
export const Searched: Story = { render: () => <City initial={[]} /> };

/** Searched, its menu open: Cairo chosen, leading the other cities. */
export const SearchedOpen: Story = {
	render: () => <City initial={CITIES.slice(2)} />,
	play: openChip,
};
