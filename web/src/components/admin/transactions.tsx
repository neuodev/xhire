"use client";

import type { OrgId } from "@xhire/common";
import type { Page, Transaction } from "@xhire/db/schemas";
import { Receipt } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";

import { TransactionStatus, useTransactionName } from "@/components/billing/history";
import { Money } from "@/components/billing/money";
import { ListNone, ListRows, RowDate, RowName, rowVariants } from "@/components/common/list";
import { NextPage } from "@/components/jobs/paging";
import { loadTransactions } from "@/server/admin";

/**
 * A company's transactions, the latest first, as a Linear list across the page: one 36px row each, the
 * first page from the server, each next one loading as the list's end scrolls into view.
 *
 *   ▤  Candidate analysis for one candidate              (Held)   -8 EGP   9 Nov, 17:36
 */
export function TransactionList({
	companyId,
	initial,
}: {
	companyId: OrgId;
	initial: Page<Transaction>;
}) {
	const t = useTranslations("admin.company");
	const empty = useTranslations("billing.history");
	const [transactions, setTransactions] = useState(initial.items);
	const [next, setNext] = useState(initial.next);

	/** The same function while the company is, so NextPage does not watch the end afresh. */
	const load = useCallback((after: string) => loadTransactions({ companyId, after }), [companyId]);

	/** Adds the next page's transactions under those shown, and where the page after it starts. */
	function append(page: Page<Transaction>) {
		setTransactions((current) => [...current, ...page.items]);
		setNext(page.next);
	}

	if (transactions.length === 0) return <ListNone text={empty("empty")} />;
	return (
		<ListRows>
			{transactions.map((transaction) => (
				<TransactionItem key={transaction.id} transaction={transaction} />
			))}
			<NextPage
				key={next}
				from={next}
				load={load}
				onLoad={append}
				label={t("loading")}
				look="list"
			/>
		</ListRows>
	);
}

/**
 * A transaction's row: what it was, where it stands unless settled, its signed amount, struck through
 * once cancelled as it took nothing, and when, to the minute.
 */
function TransactionItem({ transaction }: { transaction: Transaction }) {
	const name = useTransactionName(transaction);
	return (
		<li className={rowVariants()}>
			<Receipt className="size-4 shrink-0 text-mute" aria-hidden />
			<span className="flex min-w-0 flex-1 items-center">
				<RowName>{name}</RowName>
			</span>
			<TransactionStatus transaction={transaction} />
			<span
				data-status={transaction.status}
				className="shrink-0 text-body-sm text-mute tabular-nums data-[status=cancelled]:line-through"
			>
				<Money egp={transaction.amount} signed />
			</span>
			<RowDate at={transaction.createdAt} time />
		</li>
	);
}
