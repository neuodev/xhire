"use client";

import { route } from "@xhire/common";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { useCommand } from "@/components/dev/commands";
import type { DevTarget } from "@/server/scope";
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
 * "Rewind the application to after the invitation to the technical interview", inviting the candidate
 * to it afresh with no plan (server/technical/rewind.ts), then opening it. On the candidate's
 * application page alone, as that is whose interview it opens.
 */
export function RewindPostTechnicalInterviewInvitationCommand({
	applicationId,
}: {
	applicationId: string;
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
