"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { useCommand } from "@/components/dev/commands";
import { moveToAssessment } from "@/server/assessments/move";
import { rewindToAssessment } from "@/server/assessments/rewind";
import type { DevTarget } from "@/server/scope";

/**
 * The palette's assessment commands, each registered while its page is there, with nothing to see
 * on it, and reading the page again once done, so it shows the application where the command left
 * it. Development only, as the palette is.
 */

/**
 * "Move to assessment", moving the applicant on to their job's assessment as ranking will once it
 * exists (server/assessments/move.ts).
 */
export function AssessmentCommand({ target }: { target: DevTarget }) {
	const t = useTranslations("commands");
	const router = useRouter();
	useCommand({
		id: "move-to-assessment",
		section: "move",
		label: t("moveToAssessment"),
		run: async () => {
			await moveToAssessment(target);
			router.refresh();
		},
	});
	return null;
}

/**
 * "Rewind the application to the assessment", taking it back to the moment the candidate moved
 * on to it, before they opened and submitted it (server/assessments/rewind.ts).
 */
export function RewindAssessmentCommand({ target }: { target: DevTarget }) {
	const t = useTranslations("commands");
	const router = useRouter();
	useCommand({
		id: "rewind-to-assessment",
		section: "move",
		label: t("rewindToAssessment"),
		dangerous: true,
		run: async () => {
			await rewindToAssessment(target);
			router.refresh();
		},
	});
	return null;
}
