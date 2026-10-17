import { getTranslations } from "next-intl/server";

import { requireRecruiter } from "@/auth/recruiter";
import { Credit } from "@/components/billing/credit";
import { History } from "@/components/billing/history";
import { Usage } from "@/components/billing/usage";
import { Navbar } from "@/components/navbar";
import { readBilling, USAGE_DAYS } from "@/server/billing";

/**
 * The organisation's billing: its credit, what it spent per job and stage lately, and its latest
 * transactions. Each candidate's stage is paid for from the credit as it runs (see
 * migrations/0016_transactions.sql); our team adds credit for now.
 */
export default async function BillingPage() {
	const { orgId } = await requireRecruiter();
	const t = await getTranslations("billing");
	const billing = await readBilling(orgId, Date.now());

	return (
		<>
			<Navbar crumbs={[{ label: t("title") }]} />
			<section className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-8 py-8">
				<h1 className="text-heading-lg text-ink">{t("title")}</h1>
				<Credit balance={billing.balance} />
				<Usage usage={billing.usage} days={USAGE_DAYS} />
				<History history={billing.history} />
			</section>
		</>
	);
}
