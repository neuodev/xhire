"use client";

import { type ApplicationId, route, safe } from "@xhire/common";
import { MAX_REPOSITORY_MB } from "@xhire/db/schemas";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

import {
	SUBMISSION_ERRORS,
	type SubmissionError,
	SubmissionSchema,
} from "@/components/applications/assessment/schema";
import { SubmittedDialog } from "@/components/applications/assessment/submitted";
import { Button } from "@/components/common/button";
import { Field } from "@/components/common/field";
import { Input } from "@/components/common/input";
import { Modal, ModalActions } from "@/components/common/modal";
import { useForm } from "@/hooks/form";
import { submitAssessment } from "@/server/assessments/submissions";
import type { RepositoryProblem } from "@/server/repository";

/** Submitting an assessment's GitHub repository (SubmitDialog): a button, and the dialog it opens. */

/** Each refusal's error, by why the server refused the repository or that it failed. */
const REFUSALS = {
	invalid: "invalid",
	"not-found": "notFound",
	"too-large": "tooLarge",
	limited: "limited",
	failed: "failed",
} as const satisfies Record<RepositoryProblem | "failed", SubmissionError>;

/** The form as it opens: no repository typed yet. */
const EMPTY = { repository: "" };

/**
 * "Submit", at the navbar's end at its size (sm, 24px), as a job's "Apply" is
 * (applications/form.tsx), and the dialog it opens: the repository, what it must be under it,
 * then "Submit" in its footer. It is checked
 * here first (SubmissionSchema: typed, and a GitHub repository's address), so only a link that
 * reads right reaches the server, which then asks GitHub (see submitAssessment); whichever refuses
 * it, its error takes the note's place, and once shown it is checked again as it is retyped. What
 * was typed stays while the dialog is closed and opened again. Once accepted, it gives way to the
 * notice that the assessment is in review (assessment/submitted.tsx), over the assessment still,
 * and closing that leads back to the application. The notice stays up while the application's
 * page opens, so the assessment behind it, now submitted, never shows its Submit again.
 *
 *   Task queue › Submit                                   ×
 *   GitHub repository
 *   [https://github.com/galal/rate-limiter               ]
 *   Public, up to 200 MB. It can't be changed once submitted.
 *                                                   (Submit)
 */
export function SubmitDialog({
	applicationId,
	title,
}: {
	/** The application the assessment is of. */
	applicationId: ApplicationId;
	/** The assessment's title, the dialog's first crumb. */
	title: string;
}) {
	const t = useTranslations("application.assessment.submission");
	const router = useRouter();
	/** The repository's field, focused as the dialog opens. */
	const field = useRef<HTMLInputElement>(null);
	/** Whether the dialog shows. */
	const [open, setOpen] = useState(false);
	/** Whether the repository was accepted, which swaps this dialog for the notice saying so. */
	const [accepted, setAccepted] = useState(false);

	/**
	 * The form, sending the repository once it reads right, as the schema reads it (an https
	 * address); a refusal shows as its error, and an acceptance swaps the dialog for the notice.
	 */
	const form = useForm({
		schema: SubmissionSchema,
		defaults: EMPTY,
		onSubmit: async (values) => {
			const repositoryUrl = SubmissionSchema.parse(values).repository;
			const submitted = await safe(submitAssessment({ applicationId, repositoryUrl }));
			/**
			 * Why it was refused: the server's problem, or "failed" when it could not be reached;
			 * null once accepted.
			 */
			const refused = submitted.errored() ? "failed" : submitted.unwrap();
			if (refused === null) {
				setOpen(false);
				setAccepted(true);
				return;
			}
			form.fail({ repository: REFUSALS[refused] });
		},
	});
	/** The repository's error, as its message; none without one. */
	const error = useErrorMessage(form.errors.repository);

	return (
		<>
			<Button size="sm" track="open-submit-assessment" onClick={() => setOpen(true)}>
				{t("submit")}
			</Button>
			<Modal
				open={open}
				onOpenChange={setOpen}
				crumbs={[title, t("submit")]}
				onSubmit={form.handleSubmit}
				busy={form.submitting}
				initialFocus={field}
				size="narrow"
				footer={
					<ModalActions
						label={t("submit")}
						track="submit-assessment"
						busy={form.submitting}
						onCancel={() => setOpen(false)}
					/>
				}
			>
				<Field
					id="repository"
					label={t("label")}
					note={t("hint", { max: MAX_REPOSITORY_MB })}
					error={error}
				>
					<Input
						ref={field}
						id="repository"
						type="url"
						autoComplete="url"
						value={form.state.repository}
						onChange={(event) => form.set("repository", event.target.value)}
						placeholder={t("placeholder")}
						aria-invalid={form.errors.repository !== undefined}
					/>
				</Field>
			</Modal>
			<SubmittedDialog
				open={accepted}
				onClose={() => router.push(route("cApplication", { id: applicationId }))}
			/>
		</>
	);
}

/**
 * The message of the repository's error, its key one of SUBMISSION_ERRORS; none without one:
 *   "tooLarge" → "…up to 200 MB…";  undefined → undefined
 */
function useErrorMessage(key: string | undefined): string | undefined {
	const t = useTranslations("application.assessment.submission.errors");
	/** The key, as one of the messages' own; none for no error or an unknown one. */
	const error = SUBMISSION_ERRORS.find((known) => known === key);
	if (error === undefined) return undefined;
	return t(error, { max: MAX_REPOSITORY_MB });
}
