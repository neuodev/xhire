"use client";

import { type OrgId, route } from "@xhire/common";
import { useSelectedLayoutSegment } from "next/navigation";
import { useTranslations } from "next-intl";

import { ChipLink, ListBar } from "@/components/common/list";

/** The analytics id of each of the bar's chips. */
const TRACK = "company-tab";

/**
 * The bar of chips under a company's navbar, one per page of it, the one open filled. Each is a route
 * of its own, so its skeleton shows the moment it is chosen (its loading.tsx), and the layout holding
 * the bar stays as it is:
 *   /admin/companies/org_1              → Members
 *   /admin/companies/org_1/usage        → Last 30 days
 *   /admin/companies/org_1/transactions → Transactions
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
	const segment = useSelectedLayoutSegment();
	return (
		<ListBar>
			<ChipLink
				href={route("adminCompany", { id: companyId })}
				label={t("admin.company.members")}
				active={segment === null}
				track={TRACK}
			/>
			<ChipLink
				href={route("adminCompanyUsage", { id: companyId })}
				label={t("billing.usage.title", { days })}
				active={segment === "usage"}
				track={TRACK}
			/>
			<ChipLink
				href={route("adminCompanyTransactions", { id: companyId })}
				label={t("billing.history.title")}
				active={segment === "transactions"}
				track={TRACK}
			/>
		</ListBar>
	);
}
