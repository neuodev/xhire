import { STAGE_PRICES } from "@xhire/common";
import type { Balance } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";

import { Money } from "@/components/billing/money";
import { Section } from "@/components/common/section";

/**
 * The organisation's credit: what is available for the next candidates, large, then what is
 * held for candidates going through a stage now, a warning when the credit no longer covers a
 * new applicant, and how to add more.
 */
export function Credit({ balance }: { balance: Balance }) {
	const t = useTranslations("billing.credit");
	return (
		<Section title={t("title")}>
			<div className="flex flex-col gap-1">
				<p className="text-heading-lg text-ink">
					<Money piastres={balance.available} />
				</p>
				<p className="text-body-md text-body">{t("available")}</p>
			</div>
			<Held held={balance.held} />
			<Short available={balance.available} />
			<p className="text-body-sm text-mute">{t("topUp")}</p>
		</Section>
	);
}

/** What pending charges set aside, only while there are some. */
function Held({ held }: { held: number }) {
	const t = useTranslations("billing.credit");
	if (held === 0) return null;
	return (
		<p className="text-body-md text-body">
			{t.rich("held", { amount: () => <Money piastres={held} /> })}
		</p>
	);
}

/**
 * A warning once the available credit no longer covers candidate analysis, the first stage:
 * new applicants wait, unanalysed, until credit is added.
 */
function Short({ available }: { available: number }) {
	const t = useTranslations("billing.credit");
	if (available >= STAGE_PRICES["candidate-analysis"]) return null;
	return (
		<p role="status" className="rounded-sm border border-warning px-3 py-2 text-body-md text-ink">
			{t("short")}
		</p>
	);
}
