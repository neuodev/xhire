import type { Assessment } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { labelOf, useLabels } from "@/components/assessments/labels";
import { Properties, Property, PropertyRows } from "@/components/common/document";

/**
 * The assessment's properties, beside its document as the job's are: its level, time and
 * category, each left out while unset. `time` is a draft's select, or the time as it reads.
 */
export function AssessmentProperties({
	assessment,
	time,
}: {
	assessment: Assessment;
	time: ReactNode;
}) {
	const t = useTranslations("assessment");
	const labels = useLabels();
	return (
		<Properties label={t("properties")}>
			<PropertyRows>
				<Property label={t("level")}>{labelOf(assessment.difficulty, labels.level)}</Property>
				<Property label={t("time")}>{time}</Property>
				<Property label={t("category")}>{labelOf(assessment.category, labels.category)}</Property>
			</PropertyRows>
		</Properties>
	);
}
