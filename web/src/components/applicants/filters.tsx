"use client";

import {
	APPLICANT_STATUSES,
	type ApplicantFilters,
	ApplicantFiltersSchema,
	type ApplicantPlace,
	EXPERIENCE_RANGES,
	locationLabel,
	SALARY_RANGES,
} from "@xhire/db/schemas";
import { Banknote, BriefcaseBusiness, MapPin } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { type FilterProps, useStageFilter, useStatusFilter } from "@/components/common/filters";
import { toLocale } from "@/i18n/config";

/**
 * What a job's applicants can be filtered by (common/filters.tsx): their stage, their state in it,
 * where they live, most lived in first, their experience and the salary they ask.
 */
export function useApplicantFilters({
	filters,
	places,
	onChange,
}: {
	filters: ApplicantFilters;
	/** The places the job's applicants live in. */
	places: readonly ApplicantPlace[];
	onChange(filters: ApplicantFilters): void;
}): FilterProps {
	const t = useTranslations("applicants");
	const locale = toLocale(useLocale());
	const stages = useStageFilter(filters.stages);
	const statuses = useStatusFilter({
		statuses: APPLICANT_STATUSES,
		chosen: filters.statuses,
		labelOf: (status) => t(`filters.statuses.${status}`),
	});
	return {
		track: "applicant",
		onChange: (id, chosen) => onChange(ApplicantFiltersSchema.parse({ ...filters, [id]: chosen })),
		filters: [
			stages,
			statuses,
			{
				id: "places",
				name: t("fields.governorate"),
				icon: MapPin,
				searchable: true,
				is: t("filters.is.places"),
				chosen: filters.places,
				choices: places.map((place) => ({
					value: place.id,
					label: locationLabel({ ...place, parent: null }, locale),
					mark: null,
				})),
			},
			{
				id: "experience",
				name: t("fields.experience"),
				icon: BriefcaseBusiness,
				is: t("filters.is.experience"),
				chosen: filters.experience,
				choices: EXPERIENCE_RANGES.map((value) => ({
					value,
					label: t(`filters.experience.${value}`),
					mark: null,
				})),
			},
			{
				id: "salary",
				name: t("fields.salary"),
				icon: Banknote,
				is: t("filters.is.salary"),
				chosen: filters.salary,
				choices: SALARY_RANGES.map((value) => ({
					value,
					label: t(`filters.salary.${value}`),
					mark: null,
				})),
			},
		],
	};
}
