import { type Egp, egp } from "@xhire/common";
import { useTranslations } from "next-intl";

/**
 * An amount of money, in pounds: Western digits, grouped, with piastres only when there are
 * some, and a sign when `signed`. The currency follows the page's direction (to
 * the left of the amount in Arabic, the right in English); the digits alone are isolated left to
 * right, so a sign stays before them:
 *
 *   120000          → 1,200 EGP   (ar: 1,200 ج.م, read right to left)
 *   1250            → 12.50 EGP
 *   -800, signed    → -8 EGP
 *   50000, signed   → +500 EGP
 */
export function Money({ egp: amount, signed = false }: { egp: Egp; signed?: boolean }) {
	const t = useTranslations("billing");
	const digits = formatPounds({ amount, signed });
	return (
		<span className="whitespace-nowrap">
			{t.rich("money", { amount: () => <bdi dir="ltr">{digits}</bdi> })}
		</span>
	);
}

/** Digits after the point when an amount has piastres: 12.50. */
const PIASTRE_DIGITS = 2;

/** The amount in pounds, written as Money writes it, without the currency. */
function formatPounds({ amount, signed }: { amount: Egp; signed: boolean }): string {
	const pounds = egp.of(amount);
	const fraction = pounds.eq(pounds.roundDown()) ? 0 : PIASTRE_DIGITS;
	const format = new Intl.NumberFormat("en-US", {
		minimumFractionDigits: fraction,
		maximumFractionDigits: fraction,
		signDisplay: signed ? "exceptZero" : "auto",
	});
	return format.format(pounds.toNumber());
}
