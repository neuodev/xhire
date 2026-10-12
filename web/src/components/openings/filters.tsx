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
import type { Option } from "@/components/common/select";
import {
	type ChosenFilters,
	isFiltered,
	NOTHING_CHOSEN,
	toFilters,
} from "@/components/openings/query";
import { toLocale } from "@/i18n/config";
import { searchCandidateSkills, searchPlaces } from "@/server/candidates";

type Props = { chosen: ChosenFilters; onChange(chosen: ChosenFilters): void };

/**
 * Every filter field is as wide as the widest label needs ("Employment type"), so the fields
 * line up in one row that wraps as the page narrows, with "Clear filters" after the last. On a
 * phone, each field takes the full width.
 */
const FIELD = "w-full sm:w-44";

/**
 * The filters above the open jobs, one field each: seniority, employment type and workplace from
 * their fixed lists, places and skills searched as they are typed. Each takes any number of
 * values, and a change applies at once (see Openings). "Clear filters" shows while any is set.
 */
export function Filters({ chosen, onChange }: Props) {
	const t = useTranslations("openings.filters");
	const job = useTranslations("job.form");
	const searchPlaceOptions = usePlaceSearch();
	const searchSkillOptions = useSkillSearch();

	// The handler for one filter's field: the other filters stay as they are.
	function set<K extends keyof ChosenFilters>(key: K) {
		return (value: ChosenFilters[K]) => onChange({ ...chosen, [key]: value });
	}

	return (
		<fieldset className="flex flex-wrap items-center gap-3">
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
				className={FIELD}
			/>
			<SearchMultiSelect
				label={t("skills")}
				value={chosen.skills}
				search={searchSkillOptions}
				onChange={set("skills")}
				className={FIELD}
			/>
			<Clear chosen={chosen} onClear={() => onChange(NOTHING_CHOSEN)} />
		</fieldset>
	);
}

type EnumFilterProps<T extends string> = {
	label: string;
	/** Every value, in the order the menu lists them. */
	all: readonly T[];
	value: readonly T[];
	labelOf(value: T): string;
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
			className={FIELD}
			value={options.filter((option) => value.includes(option.value))}
			onChange={(chosen) =>
				onChange(all.filter((each) => chosen.some((option) => option.value === each)))
			}
		/>
	);
}

function Clear({ chosen, onClear }: { chosen: ChosenFilters; onClear(): void }) {
	const t = useTranslations("openings.filters");
	if (!isFiltered(toFilters(chosen))) return null;
	return (
		<Button variant="ghost" track="clear-filters" onClick={onClear}>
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
