import type { OrgId } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { requireManagement } from "@/auth/management";
import { EarlyAccess } from "@/components/admin/access";
import { CreditProperties } from "@/components/admin/company";
import { PagedMemberList } from "@/components/admin/members";
import { CompanyTabSkeleton } from "@/components/admin/skeletons";
import { type CompanyTab, CompanyTabSchema } from "@/components/admin/tab";
import { TransactionList } from "@/components/admin/transactions";
import { UsageList } from "@/components/admin/usage";
import { setEarlyAccess } from "@/server/admin";
import { readRecentUsage } from "@/server/billing";
import { listMembers, listTransactions, readCredit } from "@/server/companies";
import { requireParams } from "@/server/params";

/**
 * A company's open tab (?tab=), under the navbar and chips of its layout. Only the open tab's data
 * is read. Its boundary is keyed by the tab, so each tab is a new boundary that shows its skeleton
 * at once, which `loading.tsx` does not do when only the query changes. Nothing is awaited here
 * but the address, for that skeleton to arrive before any of the data.
 */
export default async function CompanyPage({
	params,
	searchParams,
}: {
	/** The address's company id: /admin/companies/7c1d… → "7c1d…". */
	params: Promise<{ id: string }>;
	/** The page's query: the open tab (?tab=usage). */
	searchParams: Promise<{ tab?: string }>;
}) {
	/** The company and the tab the address asks for: none, or an unknown one, is Members. */
	const { id } = await requireParams("adminCompany", params);
	const tab = CompanyTabSchema.parse((await searchParams).tab);
	return (
		<Suspense key={tab} fallback={<CompanyTabSkeleton tab={tab} />}>
			<OpenTab tab={tab} companyId={id} />
		</Suspense>
	);
}

/** The tab asked for. */
function OpenTab({
	tab,
	companyId,
}: {
	/** The tab the address asks for. */
	tab: CompanyTab;
	/** The company it is a tab of. */
	companyId: OrgId;
}) {
	if (tab === "usage") return <Usage companyId={companyId} />;
	if (tab === "transactions") return <Transactions companyId={companyId} />;
	return <Members companyId={companyId} />;
}

/**
 * A company's members, for management, beside the card letting it in from the waitlist. The layout
 * found the company, so a company gone since is a 404.
 */
async function Members({
	companyId,
}: {
	/** The company whose members are listed. */
	companyId: OrgId;
}) {
	await requireManagement();
	/**
	 * The first page of its members and whether it has early access, side by side, as neither
	 * needs the other.
	 */
	const [first, company] = await Promise.all([
		listMembers({ orgId: companyId, after: null }),
		models.organizations.read(companyId),
	]);
	if (company === null) notFound();
	return (
		<div className="grid flex-1 lg:grid-cols-[minmax(0,1fr)_22rem]">
			<div>
				<PagedMemberList companyId={companyId} first={first} />
			</div>
			<EarlyAccess companyId={companyId} on={company.earlyAccess} setEarlyAccess={setEarlyAccess} />
		</div>
	);
}

/** What a company spent lately, for management, per job and stage, up to this moment. */
async function Usage({
	companyId,
}: {
	/** The company whose spending is listed. */
	companyId: OrgId;
}) {
	await requireManagement();
	const usage = await readRecentUsage(companyId, Date.now());
	return <UsageList usage={usage} />;
}

/**
 * A company's transactions, for management, the latest first, as a list across the page beside the
 * column of its credit, as a record's properties sit beside it (common/document.tsx). The list keeps
 * the pages it has loaded, so it is keyed by its newest transaction: credit just added brings a new
 * one, and a list started afresh from it.
 */
async function Transactions({
	companyId,
}: {
	/** The company whose transactions are listed. */
	companyId: OrgId;
}) {
	await requireManagement();
	/** The list's first page and the credit, side by side, as neither needs the other. */
	const [initial, balance] = await Promise.all([
		listTransactions({ orgId: companyId, after: null }),
		readCredit(companyId),
	]);
	return (
		<div className="grid flex-1 lg:grid-cols-[minmax(0,1fr)_22rem]">
			<div>
				<TransactionList key={initial.items.at(0)?.id} companyId={companyId} initial={initial} />
			</div>
			<CreditProperties balance={balance} />
		</div>
	);
}
