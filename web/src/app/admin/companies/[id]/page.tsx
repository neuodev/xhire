import { asOrgId, route } from "@xhire/common";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { requireManagement } from "@/auth/management";
import { CompanyCredit, Members } from "@/components/admin/company";
import { History } from "@/components/billing/history";
import { Usage } from "@/components/billing/usage";
import { Navbar } from "@/components/navbar";
import { USAGE_DAYS } from "@/server/billing";
import { readCompany } from "@/server/companies";

/**
 * One company, for management: its credit and the way to give it more, its members, what it
 * spent per job and stage lately, and its latest transactions, as its recruiters see them.
 */
export default async function CompanyPage({ params }: { params: Promise<{ id: string }> }) {
	await requireManagement();
	const t = await getTranslations("admin");
	const orgId = asOrgId((await params).id);
	if (orgId === null) notFound();
	const company = await readCompany(orgId, Date.now());
	if (company === null) notFound();

	return (
		<>
			<Navbar
				crumbs={[{ label: t("companies.title"), href: route("admin") }, { label: company.name }]}
			/>
			<section className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-8 py-8">
				<h1 className="text-heading-lg text-ink">
					<bdi>{company.name}</bdi>
				</h1>
				<CompanyCredit companyId={company.id} balance={company.billing.balance} />
				<Members members={company.members} />
				<Usage usage={company.billing.usage} days={USAGE_DAYS} />
				<History history={company.billing.history} />
			</section>
		</>
	);
}
