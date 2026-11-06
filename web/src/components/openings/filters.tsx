"use client";

import {
	EMPLOYMENT_TYPES,
	locationLabel,
	SENIORITIES,
	skillLabel,
	WORKPLACES,
} from "@xhire/db/schemas";
import { X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback } from "react";

import { Button } from "@/components/common/button";
import { MultiSelect, SearchMultiSelect } from "@/components/common/multiselect";
import { isFiltered } from "@/components/common/query";
import type { Option } from "@/components/common/select";
import { type ChosenFilters, NOTHING_CHOSEN, toFilters } from "@/components/openings/query";
import { toLocale } from "@/i18n/config";
import { searchCandidateSkills, searchPlaces } from "@/server/candidates";

/** The filters' props: what is chosen, and what a change to it does. */
type Props = { chosen: ChosenFilters; onChange(chosen: ChosenFilters): void };

/**
 * The filters above the open jobs, as Linear's bar of filters over a list (common/list.tsx,
 * ListBar): across the page under the navbar, a hairline under it, each filter a chip as wide as
 * what it says (MultiSelect), and "Clear filters" at the bar's end while any is set. Seniority,
 * employment type and workplace pick from their fixed lists; places and skills are searched as
 * they are typed. Each takes any number of values, and a change applies at once (see Openings).
 *
 *   (Seniority) (Employment type) (Hybrid +1) (City) (Skills)              × Clear filters
 */
export function Filters({ chosen, onChange }: Props) {
	const t = useTranslations("openings.filters");
	const job = useTranslations("job.form");
	const searchPlaceOptions = usePlaceSearch();
	const searchSkillOptions = useSkillSearch();

	/** The handler for one filter's chip: the other filters stay as they are. */
	function set<K extends keyof ChosenFilters>(key: K) {
		return (value: ChosenFilters[K]) => onChange({ ...chosen, [key]: value });
	}

	return (
		<fieldset className="flex flex-wrap items-center gap-1 border-b border-hairline px-6 py-2">
			<legend className="sr-only">{t("label")}</legend>
			<EnumFilter
				label={t("seniority")}
				all={SENIORITIES}
				value={chosen.seniorities}
				labelOf={(seniority) => job(`seniorities.${seniority}`)}
				onChange={set("seniorities")}
			/>
			<EnumFilter
				label={t("employmentType")}
				all={EMPLOYMENT_TYPES}
				value={chosen.employmentTypes}
				labelOf={(type) => job(`employmentTypes.${type}`)}
				onChange={set("employmentTypes")}
			/>
			<EnumFilter
				label={t("workplace")}
				all={WORKPLACES}
				value={chosen.workplaces}
				labelOf={(workplace) => job(`workplaces.${workplace}`)}
				onChange={set("workplaces")}
			/>
			<SearchMultiSelect
				label={t("place")}
				value={chosen.places}
				search={searchPlaceOptions}
				onChange={set("places")}
			/>
			<SearchMultiSelect
				label={t("skills")}
				value={chosen.skills}
				search={searchSkillOptions}
				onChange={set("skills")}
			/>
			<Clear chosen={chosen} onClear={() => onChange(NOTHING_CHOSEN)} />
		</fieldset>
	);
}

/** An EnumFilter's props. */
type EnumFilterProps<T extends string> = {
	/** What it filters by, on the chip while nothing is chosen: "Seniority". */
	label: string;
	/** Every value, in the order the menu lists them. */
	all: readonly T[];
	/** The values chosen. */
	value: readonly T[];
	/** A value's name in the page's language. */
	labelOf(value: T): string;
	/** Told the values chosen, in the list's order. */
	onChange(value: T[]): void;
};

/**
 * A filter over a fixed list of values, such as the seniorities. Whatever order they are checked
 * in, the values chosen keep the list's: checking Senior, then Mid, gives ["mid", "senior"], so
 * the URL reads the same however the candidate got there.
 */
function EnumFilter<T extends string>({
	label,
	all,
	value,
	labelOf,
	onChange,
}: EnumFilterProps<T>) {
	const options = all.map((each) => ({ value: each, label: labelOf(each) }));
	return (
		<MultiSelect
			label={label}
			options={options}
			value={options.filter((option) => value.includes(option.value))}
			onChange={(chosen) =>
				onChange(all.filter((each) => chosen.some((option) => option.value === each)))
			}
		/>
	);
}

/** Empties every filter, at the bar's end; only there while any is set. */
function Clear({ chosen, onClear }: { chosen: ChosenFilters; onClear(): void }) {
	const t = useTranslations("openings.filters");
	if (!isFiltered(toFilters(chosen))) return null;
	return (
		<Button variant="ghost" track="clear-filters" onClick={onClear} className="ms-auto">
			<X className="size-3.5" aria-hidden />
			{t("clear")}
		</Button>
	);
}

/**
 * Our places matching what is typed, as options named in the page's language. Kept the same
 * function between renders, since a new one would search again (see useSearch).
 */
function usePlaceSearch() {
	const locale = toLocale(useLocale());
	return useCallback(
		async (query: string): Promise<Option[]> =>
			(await searchPlaces(query)).map((place) => ({
				value: place.id,
				label: locationLabel(place, locale),
			})),
		[locale],
	);
}

/**
 * Our catalogue's skills matching what is typed (with nothing typed, the ones open jobs ask for
 * most), as options named in the page's language.
 */
function useSkillSearch() {
	const locale = toLocale(useLocale());
	return useCallback(
		async (query: string): Promise<Option[]> =>
			(await searchCandidateSkills(query)).map((skill) => ({
				value: skill.id,
				label: skillLabel(skill, locale),
			})),
		[locale],
	);
}
