"use client";

import { Menu } from "@base-ui/react/menu";
import { route, safe } from "@xhire/common";
import type { Membership } from "@xhire/db/schemas";
import { Building2, Check, ChevronDown, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";

import { track } from "@/analytics/client";
import { menuItem, menuList, menuPopup } from "@/components/common/select";
import { ToastAction } from "@/components/common/toaster";

/** The id of the toast a failed switch shows, so there is one at a time, gone once tried again. */
const FAILED_TOAST_ID = "switch-company-failed";

/** The switcher's props, which the sidebar passes on from the layout. */
export type SwitcherProps = {
	/** The recruiter's companies, the earliest joined first. */
	companies: Membership[];
	/** The one this browser works in. */
	current: Membership;
	/** Moves this browser into another of them. */
	switchOrganization(id: string): Promise<void>;
	/** Whether the menu is open as it first draws, for a story's still; closed in the app. */
	defaultOpen?: boolean;
};

/**
 * The sidebar's head, as Linear's workspace button: the company icon and the current company's
 * name, as wide as they are, and a chevron opening its menu. Its icon lines up with the links'
 * under it (8px in). The menu lists the recruiter's companies, the current one checked, then New
 * company under a divider. Picking another shows its name at once, moves this browser into it and
 * opens its jobs; a failure puts the name back and says so in a toast that tries again. A name
 * reads in its own direction, so a Latin one is cut at its end on an Arabic page too, and sits
 * beside its icon whatever its direction.
 *
 *   ▦ Xhire ⌄
 *   ┌────────────────┐
 *   │ ▦ Xhire      ✓ │
 *   │ ▦ Xsocial      │
 *   │────────────────│
 *   │ + New company  │
 *   └────────────────┘
 *
 * The action comes from the layout (server/organizations.ts), so stories can stand in for it.
 */
export function OrganizationSwitcher({
	companies,
	current,
	switchOrganization,
	defaultOpen = false,
}: SwitcherProps) {
	const t = useTranslations("switcher");
	const router = useRouter();
	/** The company shown: `current`, or the one picked while the move is on its way (useOptimistic). */
	const [picked, showPicked] = useOptimistic(current);
	const [, startTransition] = useTransition();

	/**
	 * Moves into the company, then opens its jobs, read afresh as the session's company changed.
	 * Failed, the switcher falls back to `current` by itself and a toast offers to try again.
	 */
	function pick(company: Membership) {
		toast.dismiss(FAILED_TOAST_ID);
		startTransition(async () => {
			showPicked(company);
			const moved = await safe(switchOrganization(company.orgId));
			if (moved.succeeded()) {
				track("company-switched", {});
				router.push(route("rJobs"));
				router.refresh();
				return;
			}
			const retryButton = (
				<ToastAction track="retry-switch-company" onClick={() => pick(company)}>
					{t("retry")}
				</ToastAction>
			);
			toast.error(t("failed", { name: company.orgName }), {
				id: FAILED_TOAST_ID,
				action: retryButton,
			});
		});
	}

	/** The company picked in the menu, by its id; picking the current one again does nothing. */
	function pickById(orgId: unknown) {
		const company = companies.find((each) => each.orgId === orgId);
		if (company === undefined || company.orgId === picked.orgId) return;
		pick(company);
	}

	return (
		<Menu.Root defaultOpen={defaultOpen}>
			<Menu.Trigger
				aria-label={t("label")}
				data-track="switch-company"
				className="flex h-7 max-w-full cursor-pointer items-center gap-2 rounded-[8px] ps-2 pe-1.5 text-ui-label text-ink transition-colors duration-150 hover:bg-nav-hover focus-visible:outline-2 focus-visible:outline-link data-popup-open:bg-nav-active"
			>
				<Building2 className="size-4 shrink-0 text-sidebar-text" aria-hidden />
				<span dir="auto" className="truncate">
					{picked.orgName}
				</span>
				<ChevronDown className="size-3 shrink-0 text-tertiary" aria-hidden />
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="start" sideOffset={4} className="z-50">
					<Menu.Popup className={menuPopup}>
						<Menu.RadioGroup value={picked.orgId} onValueChange={pickById} className={menuList}>
							<Menu.GroupLabel className="flex h-7 items-center px-2 text-body-sm text-mute">
								{t("companies")}
							</Menu.GroupLabel>
							{companies.map((company) => (
								<Company key={company.orgId} company={company} />
							))}
						</Menu.RadioGroup>
						<Menu.Separator className="border-hairline border-t" />
						<div className={menuList}>
							<NewCompany label={t("newCompany")} />
						</div>
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}

/**
 * A company in the menu: the company icon, its name beside it, and a check at the row's end while
 * it is the current one. The name only takes the room it needs, so a Latin one on an Arabic page
 * sits by its icon, not at the row's far end.
 */
function Company({ company }: { company: Membership }) {
	return (
		<Menu.RadioItem
			value={company.orgId}
			closeOnClick
			data-track="pick-company"
			className={menuItem({ columns: "iconCheck" })}
		>
			<Building2 className="size-3.5 text-tertiary" aria-hidden />
			<span dir="auto" className="max-w-full justify-self-start truncate">
				{company.orgName}
			</span>
			<Menu.RadioItemIndicator className="col-start-3 text-ink">
				<Check className="size-3.5" aria-hidden />
			</Menu.RadioItemIndicator>
		</Menu.RadioItem>
	);
}

/** New company, last: a plus where the companies' icons sit, opening its page. */
function NewCompany({ label }: { label: string }) {
	return (
		<Menu.LinkItem
			render={<Link href={route("rNewCompany")} data-track="new-company" />}
			className={menuItem({ columns: "icon" })}
		>
			<Plus className="size-3.5 text-tertiary" aria-hidden />
			<span>{label}</span>
		</Menu.LinkItem>
	);
}
