import { route } from "@xhire/common";
import type { Assessment } from "@xhire/db/schemas";
import { Download } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { labelOf, useLabels } from "@/components/assessments/labels";
import { Properties, Property, PropertyRows } from "@/components/common/document";

/**
 * The assessment's properties, beside its document as the job's are: its level, time and
 * category, each left out while unset, then the data files candidates receive. `time` is a
 * draft's select, or the time as it reads.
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
			<Files assessment={assessment} />
		</Properties>
	);
}

/** The data files candidates receive with the brief, each a download; none while there are none. */
function Files({ assessment }: { assessment: Assessment }) {
	const t = useTranslations("assessment");
	const files = assessment.dataFiles;
	if (files === null || files.length === 0) return null;
	return (
		<Property label={t("files")} layout="stack">
			<ul className="flex flex-col gap-1">
				{files.map((path, index) => (
					<File key={path} id={assessment.id} index={index} path={path} />
				))}
			</ul>
		</Property>
	);
}

/** A data file, downloaded from our bucket by its place in the list. */
function File({ id, index, path }: { id: string; index: number; path: string }) {
	return (
		<li>
			<a
				href={route("rAssessmentFile", { id, index: String(index) })}
				download
				dir="ltr"
				data-track="download-assessment-file"
				className="flex h-8 items-center gap-2 rounded-sm px-2 text-body-md text-ink hover:bg-hairline-soft"
			>
				<Download className="size-4 shrink-0 text-mute" aria-hidden />
				<span className="truncate">{path}</span>
			</a>
		</li>
	);
}
