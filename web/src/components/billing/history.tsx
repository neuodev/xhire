import type { Transaction } from "@xhire/db/schemas";
import { useFormatter, useTranslations } from "next-intl";

import { Money } from "@/components/billing/money";
import { Section } from "@/components/common/section";

/**
 * The organisation's latest transactions, newest first: credit added, bought or given, and
 * each candidate's stage charged, with when, where it stands, and its signed amount.
 */
export function History({ history }: { history: Transaction[] }) {
	const t = useTranslations("billing.history");
	return (
		<Section title={t("title")}>
			<Entries history={history} />
		</Section>
	);
}

function Entries({ history }: { history: Transaction[] }) {
	const t = useTranslations("billing.history");
	if (history.length === 0) return <p className="text-body-md text-body">{t("empty")}</p>;
	return (
		<ul className="flex flex-col">
			{history.map((transaction) => (
				<Entry key={transaction.id} transaction={transaction} />
			))}
		</ul>
	);
}

/**
 * A transaction's line: what it was and when, a word on where it stands unless settled, and
 * its amount, faint once cancelled, since it took nothing.
 */
function Entry({ transaction }: { transaction: Transaction }) {
	const format = useFormatter();
	return (
		<li className="flex items-center justify-between gap-4 border-b border-hairline py-3 last:border-b-0">
			<span className="flex min-w-0 flex-col gap-0.5">
				<span className="truncate text-label-sm text-ink">
					<What transaction={transaction} />
				</span>
				<span className="text-body-sm text-mute">
					{format.dateTime(transaction.createdAt, { dateStyle: "medium", timeStyle: "short" })}
				</span>
			</span>
			<span className="flex shrink-0 items-center gap-3">
				<Status transaction={transaction} />
				<span
					data-status={transaction.status}
					className="text-label-sm text-ink data-[status=cancelled]:text-faint data-[status=cancelled]:line-through"
				>
					<Money piastres={transaction.amount} signed />
				</span>
			</span>
		</li>
	);
}

/** What moved the credit: a stage charged for a candidate, credit given by us, or bought. */
function What({ transaction }: { transaction: Transaction }) {
	const t = useTranslations("billing");
	if (transaction.stage !== null)
		return t("history.charge", { stage: t(`stages.${transaction.stage}`) });
	return t(`history.kinds.${transaction.kind}`);
}

/**
 * Where a transaction stands, unless settled: a charge held while its stage runs, or freed once
 * the stage could not be done; a purchase waiting on its payment, or one that never arrived.
 */
function Status({ transaction }: { transaction: Transaction }) {
	const t = useTranslations("billing.history.statuses");
	if (transaction.status === "settled") return null;
	return (
		<span className="rounded-sm border border-hairline px-1.5 text-body-sm text-mute">
			{t(`${transaction.kind}.${transaction.status}`)}
		</span>
	);
}
