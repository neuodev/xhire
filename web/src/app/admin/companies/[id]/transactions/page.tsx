import { requireManagement } from "@/auth/management";
import { CreditProperties } from "@/components/admin/company";
import { TransactionList } from "@/components/admin/transactions";
import { listTransactions, readCredit } from "@/server/companies";
import { requireParams } from "@/server/params";

/**
 * A company's transactions, for management, the latest first, as a list across the page beside the
 * column of its credit, as a record's properties sit beside it (common/document.tsx). The list keeps
 * the pages it has loaded, so it is keyed by its newest transaction: credit just added brings a new
 * one, and a list started afresh from it.
 */
export default async function CompanyTransactionsPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	await requireManagement();
	const { id } = await requireParams("adminCompanyTransactions", params);
	/** The list's first page and the credit, side by side, as neither needs the other. */
	const [initial, balance] = await Promise.all([
		listTransactions({ orgId: id, after: null }),
		readCredit(id),
	]);
	return (
		<div className="grid flex-1 lg:grid-cols-[minmax(0,1fr)_22rem]">
			<div>
				<TransactionList key={initial.items.at(0)?.id} companyId={id} initial={initial} />
			</div>
			<CreditProperties balance={balance} />
		</div>
	);
}
