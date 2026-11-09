"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { useCommand } from "@/components/dev/commands";
import { advanceToNextStage } from "@/server/advance";
import type { DevTarget } from "@/server/scope";

/**
 * "Advance to the next stage", moving the applicant on from wherever they are waiting, without the
 * job's gates (server/advance.ts), then reading the page again where it is. Development only, as the
 * palette is, and with nothing to see on the page.
 */
export function AdvanceCommand({ target }: { target: DevTarget }) {
	const t = useTranslations("commands");
	const router = useRouter();
	useCommand({
		id: "advance-to-next-stage",
		section: "move",
		label: t("advanceToNextStage"),
		run: async () => {
			await advanceToNextStage(target);
			router.refresh();
		},
	});
	return null;
}
