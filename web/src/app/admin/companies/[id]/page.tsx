import type { OrgId } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { requireManagement } from "@/auth/management";
import { EarlyAccess } from "@/components/admin/access";
import { CreditProperties } from "@/components/admin/company";
import { MemberList } from "@/components/admin/members";
import { CompanyTabSkeleton } from "@/components/admin/skeletons";
import { type CompanyTab, CompanyTabSchema } from "@/components/admin/tab";
import { TransactionList } from "@/components/admin/transactions";
import { UsageList } from "@/components/admin/usage";
import { setEarlyAccess } from "@/server/admin";
import { readRecentUsage } from "@/server/billing";
import { listTransactions, readCredit } from "@/server/companies";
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
	params: Promise<{ id: string }>;
	searchParams: Promise<{ tab?: string }>;
}) {
	const { id } = await requireParams("adminCompany", params);
	const tab = CompanyTabSchema.parse((await searchParams).tab);
	return (
		<Suspense key={tab} fallback={<CompanyTabSkeleton tab={tab} />}>
			<OpenTab tab={tab} companyId={id} />
		</Suspense>
	);
}

/** The tab asked for. */
function OpenTab({ tab, companyId }: { tab: CompanyTab; companyId: OrgId }) {
	if (tab === "usage") return <Usage companyId={companyId} />;
	if (tab === "transactions") return <Transactions companyId={companyId} />;
	return <Members companyId={companyId} />;
}

/**
 * A company's members, for management, beside the card letting it in from the waitlist. The layout
 * found the company, so a company gone since is a 404.
 */
async function Members({ companyId }: { companyId: OrgId }) {
	await requireManagement();
	const [members, company] = await Promise.all([
		models.members.listForOrg(companyId),
		models.organizations.read(companyId),
	]);
	if (company === null) notFound();
	return (
		<div className="grid flex-1 lg:grid-cols-[minmax(0,1fr)_22rem]">
			<div>
				<MemberList members={members} />
			</div>
			<EarlyAccess companyId={companyId} on={company.earlyAccess} setEarlyAccess={setEarlyAccess} />
		</div>
	);
}

/** What a company spent lately, for management, per job and stage, up to this moment. */
async function Usage({ companyId }: { companyId: OrgId }) {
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
async function Transactions({ companyId }: { companyId: OrgId }) {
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
