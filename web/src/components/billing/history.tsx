import type { Transaction } from "@xhire/db/schemas";
import { useFormatter, useTranslations } from "next-intl";

import { Money } from "@/components/billing/money";
import { SettingEmpty, SettingRow, SettingsSection } from "@/components/settings";

/**
 * The organisation's latest transactions, newest first, as a card of settings rows
 * (components/settings.tsx): credit added, bought or given, and each candidate's stage charged,
 * with when, where it stands, and its signed amount.
 *
 *   ╭──────────────────────────────────────────────────────╮
 *   │ Candidate analysis for one candidate   (Held)  -25 EGP│
 *   │ Oct 29, 2026, 9:41 PM                                 │
 *   ╰──────────────────────────────────────────────────────╯
 */
export function History({ history }: { history: Transaction[] }) {
	const t = useTranslations("billing.history");
	return (
		<SettingsSection title={t("title")}>
			<Entries history={history} />
		</SettingsSection>
	);
}

/** A row per transaction; the card's one grey row while there are none. */
function Entries({ history }: { history: Transaction[] }) {
	const t = useTranslations("billing.history");
	if (history.length === 0) return <SettingEmpty>{t("empty")}</SettingEmpty>;
	return history.map((transaction) => <Entry key={transaction.id} transaction={transaction} />);
}

/**
 * A transaction's row: what it was, and when in grey under it; at its end a word on where it
 * stands unless settled, and its amount, faint and struck through once cancelled, since it took
 * nothing.
 */
function Entry({ transaction }: { transaction: Transaction }) {
	const format = useFormatter();
	const what = useTransactionName(transaction);
	const when = format.dateTime(transaction.createdAt, { dateStyle: "medium", timeStyle: "short" });
	return (
		<SettingRow label={what} hint={when}>
			<span className="flex shrink-0 items-center gap-3">
				<TransactionStatus transaction={transaction} />
				<span
					data-status={transaction.status}
					className="text-ui-label text-ink tabular-nums data-[status=cancelled]:text-faint data-[status=cancelled]:line-through"
				>
					<Money egp={transaction.amount} signed />
				</span>
			</span>
		</SettingRow>
	);
}

/** What moved the credit: a stage charged for a candidate, credit given by us, or bought. */
export function useTransactionName(transaction: Transaction): string {
	const t = useTranslations("billing");
	if (transaction.stage !== null)
		return t("history.charge", { stage: t(`stages.${transaction.stage}`) });
	return t(`history.kinds.${transaction.kind}`);
}

/**
 * Where a transaction stands, unless settled, as a chip edged by the 0.5px ring: a charge held
 * while its stage runs, or freed once the stage could not be done; a purchase waiting on its
 * payment, or one that never arrived.
 */
export function TransactionStatus({ transaction }: { transaction: Transaction }) {
	const t = useTranslations("billing.history.statuses");
	if (transaction.status === "settled") return null;
	return (
		<span className="flex h-5 items-center rounded-pill px-2 text-body-sm text-mute shadow-select">
			{t(`${transaction.kind}.${transaction.status}`)}
		</span>
	);
}
