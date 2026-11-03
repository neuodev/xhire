"use client";

import { type ApplicationId, route, safeAsync } from "@xhire/common";
import { MAX_REPOSITORY_MB } from "@xhire/db/schemas";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type SubmitEvent, useState } from "react";

import { SUBMITTED } from "@/components/applications/assessment/submitted";
import { Button } from "@/components/common/button";
import { Field } from "@/components/common/field";
import { Form } from "@/components/common/form";
import { Hint } from "@/components/common/hint";
import { Input } from "@/components/common/input";
import { submitAssessment } from "@/server/assessments/submissions";
import type { RepositoryProblem } from "@/server/repository";

/** Each refusal's message, in errors, by why the repository was refused or that it failed. */
const ERRORS = {
	invalid: "invalid",
	"not-found": "notFound",
	"too-large": "tooLarge",
	limited: "limited",
	failed: "failed",
} as const satisfies Record<RepositoryProblem | "failed", string>;

/**
 * The repository the candidate submits for their assessment, then "Submit". It is checked as it
 * is submitted (see submitAssessment), showing why it was refused, or that it failed, to submit
 * again; once accepted, it leads back to the application, which says it is in review
 * (assessment/submitted.tsx).
 */
export function SubmitForm({ applicationId }: { applicationId: ApplicationId }) {
	const t = useTranslations("application.assessment.submission");
	const router = useRouter();
	const [repositoryUrl, setRepositoryUrl] = useState("");
	const [problem, setProblem] = useState<RepositoryProblem | "failed" | null>(null);
	const [submitting, setSubmitting] = useState(false);

	/** Submits the repository, staying busy once accepted while the application's page opens. */
	async function submit(event: SubmitEvent<HTMLFormElement>) {
		event.preventDefault();
		setSubmitting(true);
		const submitted = await safeAsync(() => submitAssessment({ applicationId, repositoryUrl }));
		const refused = submitted.errored() ? "failed" : submitted.unwrap();
		if (refused === null)
			return router.push(route("cApplication", { id: applicationId }, { query: SUBMITTED }));
		setProblem(refused);
		setSubmitting(false);
	}

	const error =
		problem === null ? undefined : t(`errors.${ERRORS[problem]}`, { max: MAX_REPOSITORY_MB });
	return (
		<Form onSubmit={submit} noValidate busy={submitting} className="flex flex-col">
			<Field id="repository" label={t("label")} hint={<Rules />} error={error}>
				<div className="flex items-center gap-2">
					<Input
						id="repository"
						type="url"
						autoComplete="url"
						value={repositoryUrl}
						onChange={(event) => setRepositoryUrl(event.target.value)}
						placeholder={t("placeholder")}
						aria-invalid={problem !== null}
						className="flex-1"
					/>
					<Button type="submit" track="submit-assessment" busy={submitting}>
						{t("submit")}
					</Button>
				</div>
			</Field>
		</Form>
	);
}

/** What a submission must be, on request: public, up to the size limit, and final. */
function Rules() {
	const t = useTranslations("application.assessment.submission");
	return (
		<Hint label={t("about")} track="about-assessment-submission">
			{t("hint", { max: MAX_REPOSITORY_MB })}
		</Hint>
	);
}
