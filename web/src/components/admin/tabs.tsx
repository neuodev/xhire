"use client";

import { type OrgId, route } from "@xhire/common";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";

import { CompanyTabSchema } from "@/components/admin/tab";
import { ChipLink, ListBar } from "@/components/common/list";

/** The analytics id of each of the bar's chips. */
const TRACK = "company-tab";

/**
 * The bar of chips under a company's navbar, one per tab of it, the one open filled. A tab is a
 * query on the company's one page, whose layout holds this bar, so only what is under it changes:
 *   /admin/companies/org_1                  → Members
 *   /admin/companies/org_1?tab=usage        → Last 30 days
 *   /admin/companies/org_1?tab=transactions → Transactions
 */
export function CompanyTabs({
	companyId,
	days,
}: {
	companyId: OrgId;
	/** How far back the usage reaches, in days, as its chip says it. */
	days: number;
}) {
	const t = useTranslations();
	const tab = CompanyTabSchema.parse(useSearchParams().get("tab"));
	const params = { id: companyId };
	return (
		<ListBar>
			<ChipLink
				href={route("adminCompany", params)}
				label={t("admin.company.members")}
				active={tab === "members"}
				track={TRACK}
			/>
			<ChipLink
				href={route("adminCompany", params, { query: { tab: "usage" } })}
				label={t("billing.usage.title", { days })}
				active={tab === "usage"}
				track={TRACK}
			/>
			<ChipLink
				href={route("adminCompany", params, { query: { tab: "transactions" } })}
				label={t("billing.history.title")}
				active={tab === "transactions"}
				track={TRACK}
			/>
		</ListBar>
	);
}
