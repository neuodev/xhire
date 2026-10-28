"use client";

import { useTranslations } from "next-intl";

import { useCommand } from "@/components/dev/commands";
import { moveToAssessment } from "@/server/assessments/move";
import type { DevTarget } from "@/server/scope";

/**
 * The palette's "Move to assessment", moving the applicant on to their job's assessment as
 * ranking will once it exists (server/assessments/move.ts). Nothing to see on the page; it
 * registers its command while the applicant's page is there. Development only, as the palette is.
 */
export function AssessmentCommand({ target }: { target: DevTarget }) {
	const t = useTranslations("commands");
	useCommand({
		id: "move-to-assessment",
		label: t("moveToAssessment"),
		run: () => moveToAssessment(target),
	});
	return null;
}
