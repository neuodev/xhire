import type { Egp } from "@xhire/common";
import type { Balance } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";

import { Money } from "@/components/billing/money";
import { Properties, Property, PropertyCard } from "@/components/common/document";

/**
 * The company's credit, in a card of properties beside its transactions: what is available, its
 * balance, and what charges hold.
 */
export function CreditProperties({ balance }: { balance: Balance }) {
	const t = useTranslations("admin.company");
	return (
		<Properties label={t("credit")} beside="list">
			<PropertyCard title={t("credit")}>
				<Property label={t("available")}>
					<CreditValue egp={balance.available} />
				</Property>
				<Property label={t("balance")}>
					<CreditValue egp={balance.balance} />
				</Property>
				<Property label={t("held")}>
					<CreditValue egp={balance.held} />
				</Property>
			</PropertyCard>
		</Properties>
	);
}

/** An amount as a property's value, padded to line up with one read as text. */
function CreditValue({ egp }: { egp: Egp }) {
	return (
		<span className="truncate px-2 text-body-md text-ink tabular-nums">
			<Money egp={egp} />
		</span>
	);
}
