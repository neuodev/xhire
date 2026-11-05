"use client";

/**
 * The order a job's applicants are listed in, at the end of the job's tabs: its name, in grey,
 * opening a menu of the orders under "Ordering", the one shown checked. Picking one lists them
 * in it at once (useOrder), kept in the URL (?sort=).
 *
 *   Newest ⌄
 *   ┌ Ordering ──────────┐
 *   │ Newest           ✓ │
 *   │ Most experienced   │
 *   │ Lowest salary      │
 *   └────────────────────┘
 */

import { Menu } from "@base-ui/react/menu";
import { type JobId, route } from "@xhire/common";
import { APPLICANT_SORTS, type ApplicantSort } from "@xhire/db/schemas";
import { Check, ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { z } from "zod";

import { menuItem, menuList, menuPopup } from "@/components/common/select";

/** A value the menu picked, as one of APPLICANT_SORTS. */
const SortSchema = z.enum(APPLICANT_SORTS);

/**
 * The order the applicants of `jobId` show in, from the page's `initial`, and `order` picking
 * another. The list holds them all, so it sorts them itself: the address only records the order
 * (replacing this page in the history), so a reload opens it, and nothing is fetched.
 */
export function useOrder(jobId: JobId, initial: ApplicantSort) {
	const [sort, setSort] = useState(initial);

	/** Lists them in `next`, and records it in the address. */
	function order(next: ApplicantSort) {
		setSort(next);
		window.history.replaceState(
			null,
			"",
			route("rApplicants", { id: jobId }, { query: { sort: next } }),
		);
	}

	return { sort, order };
}

/** The order's menu, `sort` checked; `onOrder` is told the one picked. */
export function OrderMenu({
	sort,
	onOrder,
}: {
	sort: ApplicantSort;
	onOrder(sort: ApplicantSort): void;
}) {
	const t = useTranslations("applicants.ordering");

	/** Passes on the order picked; the menu's values are all orders. */
	function order(value: unknown) {
		const picked = SortSchema.safeParse(value);
		if (picked.success) onOrder(picked.data);
	}

	return (
		<Menu.Root>
			<Menu.Trigger
				data-track="sort-applicants"
				className="flex h-6 cursor-pointer items-center gap-1 whitespace-nowrap rounded-pill px-1.5 text-body-sm text-mute transition-colors hover:bg-ghost-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-link data-popup-open:bg-ghost-hover data-popup-open:text-ink"
			>
				{t(sort)}
				<ChevronDown className="size-3 shrink-0" aria-hidden />
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="start" sideOffset={6} className="z-50">
					<Menu.Popup className={menuPopup}>
						<Menu.RadioGroup value={sort} onValueChange={order} className={menuList}>
							<Menu.GroupLabel className="flex h-7 items-center px-2 text-body-sm text-mute">
								{t("label")}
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
