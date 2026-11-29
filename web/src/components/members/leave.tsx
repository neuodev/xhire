"use client";

import { route } from "@xhire/common";
import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { track } from "@/analytics/client";
import { Button } from "@/components/common/button";
import { ConfirmDialog } from "@/components/common/confirm";
import { Tooltip } from "@/components/common/tooltip";
import { SettingRow, SettingsRows } from "@/components/settings";

/**
 * The last card of the company's settings, as Sessions' "Other browsers": Leave company, what it
 * means in grey, and the icon leaving, which asks once first. The company's last admin can't leave:
 * the icon is off, and the line under the name says why.
 *
 *   ╭──────────────────────────────────────────╮
 *   │ Leave company                         ⎋  │
 *   │ You lose access to its jobs.             │
 *   ╰──────────────────────────────────────────╯
 */
export function LeaveCompany({
	company,
	last,
	leaveOrganization,
}: {
	/** The company's name, as the dialog says it. */
	company: string;
	/** Whether the recruiter is its last admin. */
	last: boolean;
	/** Takes the recruiter out of the company (server/members.ts). */
	leaveOrganization(): Promise<"done" | "needs-admin">;
}) {
	const t = useTranslations("settings.company");
	const router = useRouter();
	/** Whether the dialog asking to leave is open. */
	const [open, setOpen] = useState(false);
	/** The line under the name: why the last admin can't leave, or what leaving means. */
	const hint = last ? t("lastAdmin") : t("leaveHint");

	/**
	 * Leaves, then opens the jobs of the recruiter's next company, or onboarding when there is none.
	 * Refused as the last admin (another admin left at once), the dialog closes and the page shows
	 * why.
	 */
	async function leave() {
		const outcome = await leaveOrganization();
		/** Refused: say why, close, and read the page afresh, where the icon is now off. */
		if (outcome === "needs-admin") {
			toast.error(t("needsAdmin"));
			setOpen(false);
			router.refresh();
			return true;
		}
		/** Left: the jobs, which the next company's layout opens, or onboarding when there is none. */
		track("company-left", {});
		router.replace(route("rJobs"));
		router.refresh();
		return true;
	}

	return (
		<>
			<SettingsRows>
				<SettingRow label={t("leave")} hint={hint}>
					<Tooltip content={t("leave")}>
						<Button
							variant="ghost"
							size="icon"
							track="leave-company"
							aria-label={t("leave")}
							disabled={last}
							onClick={() => setOpen(true)}
						>
							<LogOut className="size-4 rtl:-scale-x-100" aria-hidden />
						</Button>
					</Tooltip>
				</SettingRow>
			</SettingsRows>
			<ConfirmDialog
				open={open}
				title={t("leaveTitle", { company })}
				description={t("leaveHint")}
				action={t("leaveAction")}
				danger
				track="leave-company"
				failed={t("leaveFailed", { company })}
				onConfirm={leave}
				onClose={() => setOpen(false)}
			/>
		</>
	);
}
