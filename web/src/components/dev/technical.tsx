"use client";

import { type ApplicationId, type RepositoryHighlight, route } from "@xhire/common";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef } from "react";

import { useCommand } from "@/components/dev/commands";
import type { DevTarget } from "@/server/scope";
import { readQuestionLines } from "@/server/technical/lines";
import { moveToTechnicalInterview } from "@/server/technical/move";
import {
	rewindPostTechnicalInterviewInvitation,
	rewindPreTechnicalInterview,
} from "@/server/technical/rewind";

/**
 * The palette's technical interview commands, each registered while its page is there, with nothing
 * to see on it. Development only, as the palette is.
 */

/**
 * "Move to the technical interview", moving the applicant on to it as ranking will once it exists
 * (server/technical/move.ts).
 */
export function MoveToTechnicalInterviewCommand({ target }: { target: DevTarget }) {
	const t = useTranslations("commands");
	useCommand({
		id: "move-to-technical-interview",
		section: "move",
		label: t("moveToTechnicalInterview"),
		run: () => moveToTechnicalInterview(target),
	});
	return null;
}

/**
 * "Rewind the application to before the technical interview", taking it back to before its charge,
 * plan and invitation, all three done again (server/technical/rewind.ts).
 */
export function RewindPreTechnicalInterviewCommand({ target }: { target: DevTarget }) {
	const t = useTranslations("commands");
	useCommand({
		id: "rewind-pre-technical-interview",
		section: "move",
		label: t("rewindPreTechnicalInterview"),
		dangerous: true,
		run: () => rewindPreTechnicalInterview(target),
	});
	return null;
}

/**
 * "Highlight the next question's lines", going through the plan's lines as the agent will, one each
 * time, from the first again after the last (server/technical/lines.ts). In the call, on the
 * candidate's side, with nothing to see on it.
 */
export function HighlightNextLinesCommand({
	applicationId,
	highlight,
}: {
	applicationId: ApplicationId;
	highlight: (lines: RepositoryHighlight) => void;
}) {
	const t = useTranslations("commands");
	const next = useRef(0);
	useCommand({
		id: "highlight-next-lines",
		section: "interview",
		label: t("highlightNextLines"),
		run: async () => {
			const lines = await readQuestionLines({ side: "candidate", applicationId });
			const line = lines.at(next.current % Math.max(lines.length, 1));
			next.current += 1;
			if (line !== undefined) highlight(line);
		},
	});
	return null;
}

/** "End the assessment review", moving the call on to the coding question, as the agent will. */
export function EndAssessmentReviewCommand({ end }: { end: () => void }) {
	const t = useTranslations("commands");
	useCommand({
		id: "end-assessment-review",
		section: "interview",
		label: t("endAssessmentReview"),
		run: end,
	});
	return null;
}

/**
 * "Rewind the application to after the invitation to the technical interview", reopening the
 * interview the candidate was invited to with its plan kept, or inviting them afresh with no plan
 * when it has none (server/technical/rewind.ts), then opening it. On the candidate's pages of the
 * application alone (dev/candidate.tsx), as that is whose interview it opens.
 */
export function RewindPostTechnicalInterviewInvitationCommand({
	applicationId,
}: {
	applicationId: ApplicationId;
}) {
	const t = useTranslations("commands");
	const router = useRouter();
	useCommand({
		id: "rewind-post-technical-interview-invitation",
		section: "move",
		label: t("rewindPostTechnicalInterviewInvitation"),
		dangerous: true,
		run: async () => {
			await rewindPostTechnicalInterviewInvitation({ side: "candidate", applicationId });
			router.push(route("cTechnicalInterview", { id: applicationId }));
		},
	});
	return null;
}
