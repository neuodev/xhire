"use client";

import { route } from "@xhire/common";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { useCommand } from "@/components/dev/commands";
import { rewindToTechnicalInterview } from "@/server/technical/rewind";

/**
 * The palette's technical interview command, registered while its page is there, with nothing to
 * see on it. Development only, as the palette is.
 */

/**
 * "Rewind the application to the technical interview", inviting the candidate to it afresh
 * (server/technical/rewind.ts), then opening it. On the candidate's application page alone, as
 * that is whose interview it opens.
 */
export function RewindTechnicalInterviewCommand({ applicationId }: { applicationId: string }) {
	const t = useTranslations("commands");
	const router = useRouter();
	useCommand({
		id: "rewind-to-technical-interview",
		section: "move",
		label: t("rewindToTechnicalInterview"),
		dangerous: true,
		run: async () => {
			await rewindToTechnicalInterview({ side: "candidate", applicationId });
			router.push(route("cTechnicalInterview", { id: applicationId }));
		},
	});
	return null;
}
