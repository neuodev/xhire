import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { DocumentSkeleton } from "@/components/common/document";

/** The properties beside a job's text, by their names in job.form. */
const PROPERTIES = ["seniority", "employmentType", "workplace", "location"] as const;

/**
 * A job while it loads, draft or published: its document, its properties' labels beside it.
 * `header` is a new draft's steps.
 */
export function JobSkeleton({ header }: { header?: ReactNode }) {
	const t = useTranslations("job.form");
	return <DocumentSkeleton header={header} properties={PROPERTIES.map((name) => t(name))} />;
}
