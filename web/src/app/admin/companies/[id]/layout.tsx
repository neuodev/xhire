import { route } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { requireManagement } from "@/auth/management";
import { GrantCredit } from "@/components/admin/grant";
import { CompanyTabs } from "@/components/admin/tabs";
import { Navbar } from "@/components/navbar";
import { USAGE_DAYS } from "@/server/billing";
import { requireParams } from "@/server/params";

/**
 * What a company's tabs share, as the other admin pages are laid out: the way to give it more credit
 * in the navbar, and a chip per tab under it. A layout, so moving between its tabs keeps all this
 * and reads the company only once, and only what is under the chips shows its skeleton (page.tsx).
 */
export default async function CompanyLayout({
	children,
	params,
}: {
	/** The open tab's page, under the chips. */
	children: ReactNode;
	/** The address's company id: /admin/companies/7c1d… → "7c1d…". */
	params: Promise<{ id: string }>;
}) {
	await requireManagement();
	const t = await getTranslations("admin");
	/** The company in the URL; an id of another shape, or of no company, is not found. */
	const { id } = await requireParams("adminCompany", params);
	const company = await models.organizations.read(id);
	if (company === null) notFound();

	return (
		<div className="flex min-h-full flex-col">
			<Navbar
				crumbs={[{ label: t("companies.title"), href: route("admin") }, { label: company.name }]}
			>
				<GrantCredit companyId={company.id} name={company.name} />
			</Navbar>
			<CompanyTabs companyId={company.id} days={USAGE_DAYS} />
			{children}
		</div>
	);
}
