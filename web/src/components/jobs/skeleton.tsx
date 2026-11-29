import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { RubricSkeleton } from "@/components/assessments/rubric";
import { DocumentSkeleton, type LoadingProperty } from "@/components/common/document";
import { LinkedHeader } from "@/components/jobs/linked";
import type { PublishedTab } from "@/components/jobs/schema";
import { QuestionSolutionSkeleton } from "@/components/questions/solution";

/** A published job's open tab while it loads: its job, its assessment or its question. */
export function PublishedTabSkeleton({ tab }: { tab: PublishedTab }) {
	if (tab === "assessment") return <JobAssessmentSkeleton />;
	if (tab === "question") return <JobQuestionSkeleton />;
	return <JobSkeleton kind="published" />;
}

/**
 * The "Properties" card's labels beside a job's text, by their names in job.form, as each kind's
 * page lists them: a draft's form (jobs/form.tsx), and a published job, its status first
 * (jobs/overview.tsx).
 */
const PROPERTIES = {
	draft: ["seniority", "employmentType", "workplace", "location"],
	published: ["status", "seniority", "employmentType", "workplace", "location"],
} as const;

/**
 * A job while it loads, in its page's shape: its document, and beside it its properties' cards,
 * as a draft's form lays them out (`kind` "draft") or a published job's page: "Properties", then
 * its skills as chips, then, on a draft, its budget. `header` is a draft's steps.
 */
export function JobSkeleton({
	kind,
	header,
}: {
	kind: keyof typeof PROPERTIES;
	header?: ReactNode;
}) {
	const t = useTranslations("job.form");
	const skills: LoadingProperty[] = [{ label: t("skills"), value: "chips" }];
	const cards = kind === "draft" ? [skills, [t("budget")]] : [skills];
	return (
		<DocumentSkeleton
			header={header}
			properties={PROPERTIES[kind].map((name) => t(name))}
			cards={cards}
		/>
	);
}

/** A published job's assessment while it loads, in its document's shape. */
export function JobAssessmentSkeleton() {
	const t = useTranslations("assessment");
	return (
		<DocumentSkeleton
			header={<LinkedHeader kind="assessment" editing={undefined} />}
			properties={[t("level"), t("time"), t("category")]}
			sections={<RubricSkeleton />}
		/>
	);
}

/** A published job's question while it loads, in its document's shape. */
export function JobQuestionSkeleton() {
	const t = useTranslations("question");
	return (
		<DocumentSkeleton
			header={<LinkedHeader kind="question" editing={undefined} />}
			properties={[t("difficulty"), { label: t("topics"), value: "text" }]}
			sections={<QuestionSolutionSkeleton />}
		/>
	);
}
