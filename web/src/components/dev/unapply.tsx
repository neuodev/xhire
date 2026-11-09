"use client";

import { type ApplicationId, route } from "@xhire/common";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { useCommand } from "@/components/dev/commands";
import { deleteApplication } from "@/server/unapply";

/**
 * "Delete the application", on the candidate's pages of it: leaves things as if they never applied
 * (server/unapply.ts), then goes to the job's page, as the page they are on no longer exists, where they
 * can apply again. Development only, as the palette is, and with nothing to see on the page.
 */
export function UnapplyCommand({ applicationId }: { applicationId: ApplicationId }) {
	const t = useTranslations("commands");
	const router = useRouter();
	useCommand({
		id: "delete-application",
		section: "move",
		label: t("deleteApplication"),
		dangerous: true,
		run: async () => {
			const code = await deleteApplication({ side: "candidate", applicationId });
			router.replace(route("cJob", { code }));
		},
	});
	return null;
}
