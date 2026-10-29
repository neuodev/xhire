import { getTranslations } from "next-intl/server";

import { requireRecruiter } from "@/auth/recruiter";
import { Credit } from "@/components/billing/credit";
import { History } from "@/components/billing/history";
import { Usage } from "@/components/billing/usage";
import { Settings } from "@/components/settings";
import { readBilling, USAGE_DAYS } from "@/server/billing";

/**
 * The organisation's billing, as Linear lays out a workspace's billing among its settings
 * (components/settings.tsx): its credit, what it spent per job and stage lately, and its latest
 * transactions, a card each. Each candidate's stage is paid for from the credit as it runs (see
 * migrations/0016_transactions.sql); our team adds credit for now.
 */
export default async function BillingPage() {
	const { orgId } = await requireRecruiter();
	const t = await getTranslations("billing");
	const billing = await readBilling(orgId, Date.now());

	return (
		<Settings title={t("title")}>
			<Credit balance={billing.balance} />
			<Usage usage={billing.usage} days={USAGE_DAYS} />
			<History history={billing.history} />
		</Settings>
	);
}
