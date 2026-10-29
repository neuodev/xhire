import { STAGE_PRICES } from "@xhire/common";
import type { Balance } from "@xhire/db/schemas";
import { TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";

import { Money } from "@/components/billing/money";
import { Email } from "@/components/landing/email";
import { SUPPORT } from "@/components/landing/footer";
import { SettingRow, SettingsSection } from "@/components/settings";

/**
 * The organisation's credit, as a card of settings rows (components/settings.tsx), as Linear
 * shows a workspace's plan: what is available for the next candidates, what is held for
 * candidates going through a stage now (while there is any), a warning once the credit no longer
 * covers a new applicant, and how to add more.
 *
 *   ╭──────────────────────────────────────────────────╮
 *   │ Available                                  0 EGP │
 *   │ ⚠ Your credit no longer covers a new applicant…  │
 *   │ Add credit                     support@xhire.net │
 *   ╰──────────────────────────────────────────────────╯
 */
export function Credit({ balance }: { balance: Balance }) {
	const t = useTranslations("billing.credit");
	return (
		<SettingsSection title={t("title")}>
			<SettingRow label={t("available")} hint={t("availableHint")}>
				<Amount piastres={balance.available} />
			</SettingRow>
			<Held held={balance.held} />
			<Short available={balance.available} />
			<SettingRow label={t("topUp")} hint={t("topUpHint")}>
				<Email address={SUPPORT} />
			</SettingRow>
		</SettingsSection>
	);
}

/** An amount at a row's end, where Linear puts a row's control: 15px, weight 600. */
function Amount({ piastres }: { piastres: number }) {
	return (
		<span className="text-section text-ink tabular-nums">
			<Money piastres={piastres} />
		</span>
	);
}

/** What pending charges set aside, a row of its own only while there are some. */
function Held({ held }: { held: number }) {
	const t = useTranslations("billing.credit");
	if (held === 0) return null;
	return (
		<SettingRow label={t("held")} hint={t("heldHint")}>
			<Amount piastres={held} />
		</SettingRow>
	);
}

/**
 * A warning once the available credit no longer covers candidate analysis, the first stage:
 * new applicants wait, unanalysed, until credit is added. A row of the card, marked by its amber
 * icon alone, as Linear marks what needs attention with colour rather than a box.
 */
function Short({ available }: { available: number }) {
	const t = useTranslations("billing.credit");
	if (available >= STAGE_PRICES["candidate-analysis"]) return null;
	return (
		<li className="flex items-start gap-2 px-4 py-3">
			<TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
			<p role="status" className="text-body-md text-ink">
				{t("short")}
			</p>
		</li>
	);
}
