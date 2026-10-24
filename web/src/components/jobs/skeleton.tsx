import { useTranslations } from "next-intl";

import { DocumentSkeleton } from "@/components/common/document";

/** The properties beside a job's text, by their names in job.form. */
const PROPERTIES = ["seniority", "employmentType", "workplace", "location"] as const;

/** A job while it loads, draft or published: its document, its properties' labels beside it. */
export function JobSkeleton() {
	const t = useTranslations("job.form");
	return <DocumentSkeleton properties={PROPERTIES.map((name) => t(name))} />;
}
