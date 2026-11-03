"use client";

/**
 * The order a job's applicants are listed in, as the detail of their group row: the order in
 * words, in grey, opening a menu of the orders under "Ordering", the one shown checked. Picking one
 * lists them again in it, kept in the URL (?sort=).
 *
 *   12 applicants   The newest first. ⌄
 *                   ┌ Ordering ──────────┐
 *                   │ Newest           ✓ │
 *                   │ Most experienced   │
 *                   │ Lowest salary      │
 *                   └────────────────────┘
 */

import { Menu } from "@base-ui/react/menu";
import { type JobId, route } from "@xhire/common";
import { APPLICANT_SORTS, type ApplicantSort } from "@xhire/db/schemas";
import { Check, ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { menuItem, menuList, menuPopup } from "@/components/common/select";

/** The order's menu, for the applicants of `jobId` listed in `sort`. */
export function OrderMenu({ jobId, sort }: { jobId: JobId; sort: ApplicantSort }) {
	const t = useTranslations("applicants");
	const router = useRouter();

	/** Lists them again in the order picked, in place of this page in the history. */
	function order(value: unknown) {
		if (typeof value !== "string" || value === sort) return;
		router.replace(route("rApplicants", { id: jobId }, { query: { sort: value } }));
	}

	return (
		<Menu.Root>
			<Menu.Trigger
				data-track="sort-applicants"
				className="-ms-1.5 flex h-6 max-w-full cursor-pointer items-center gap-1 rounded-pill px-1.5 text-body-sm text-mute transition-colors hover:bg-ghost-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-link data-popup-open:bg-ghost-hover data-popup-open:text-ink"
			>
				<span className="truncate">{t(`order.${sort}`)}</span>
				<ChevronDown className="size-3 shrink-0" aria-hidden />
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="start" sideOffset={6} className="z-50">
					<Menu.Popup className={menuPopup}>
						<Menu.RadioGroup value={sort} onValueChange={order} className={menuList}>
							<Menu.GroupLabel className="flex h-7 items-center px-2 text-body-sm text-mute">
								{t("ordering.label")}
							</Menu.GroupLabel>
							{APPLICANT_SORTS.map((each) => (
								<Order key={each} sort={each} />
							))}
						</Menu.RadioGroup>
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}

/** An order in the menu: its name, then a check at the row's end while it is the one shown. */
function Order({ sort }: { sort: ApplicantSort }) {
	const t = useTranslations("applicants.ordering");
	return (
		<Menu.RadioItem value={sort} closeOnClick className={menuItem({ columns: "check" })}>
			<span className="truncate">{t(sort)}</span>
			<Menu.RadioItemIndicator className="col-start-2 text-ink">
				<Check className="size-3.5" aria-hidden />
			</Menu.RadioItemIndicator>
		</Menu.RadioItem>
	);
}
