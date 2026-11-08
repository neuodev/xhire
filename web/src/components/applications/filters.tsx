"use client";

import { useTranslations } from "next-intl";

import { APPLICATION_STATUSES } from "@/applications/progress";
import { type ApplicationFilters, ApplicationFiltersSchema } from "@/components/applications/query";
import { type FilterProps, useStageFilter, useStatusFilter } from "@/components/common/filters";

/** What a candidate's applications can be filtered by (common/filters.tsx): stage and status. */
export function useApplicationFilters({
	filters,
	onChange,
}: {
	filters: ApplicationFilters;
	onChange(filters: ApplicationFilters): void;
}): FilterProps {
	const t = useTranslations("applications.filters");
	const stages = useStageFilter(filters.stages);
	const statuses = useStatusFilter({
		statuses: APPLICATION_STATUSES,
		chosen: filters.statuses,
		labelOf: (status) => t(`statuses.${status}`),
	});
	return {
		track: "application",
		onChange: (id, chosen) =>
			onChange(ApplicationFiltersSchema.parse({ ...filters, [id]: chosen })),
		filters: [stages, statuses],
	};
}
