import { PIASTRES_PER_EGP, toEgp } from "@xhire/common";
import { useTranslations } from "next-intl";

/**
 * Starts a number that must read left to right inside Arabic, so a sign stays before its
 * digits (VOICE.md).
 */
const LRM = "‎";

/**
 * An amount of money, from piastres, in pounds: Western digits, grouped, with piastres only
 * when there are some, and a sign when `signed`:
 *
 *   120000          → 1,200 EGP        (ar: 1,200 جنيه)
 *   1250            → 12.50 EGP
 *   -800, signed    → -8 EGP
 *   50000, signed   → +500 EGP
 */
export function Money({ piastres, signed = false }: { piastres: number; signed?: boolean }) {
	const t = useTranslations("billing");
	return <bdi>{t("money", { amount: formatPounds({ piastres, signed }) })}</bdi>;
}

/** Digits after the point when an amount has piastres: 12.50. */
const PIASTRE_DIGITS = 2;

/** The pounds in `piastres`, written as Money writes them, without the currency. */
function formatPounds({ piastres, signed }: { piastres: number; signed: boolean }): string {
	const fraction = piastres % PIASTRES_PER_EGP === 0 ? 0 : PIASTRE_DIGITS;
	const format = new Intl.NumberFormat("en-US", {
		minimumFractionDigits: fraction,
		maximumFractionDigits: fraction,
		signDisplay: signed ? "exceptZero" : "auto",
	});
	return LRM + format.format(toEgp(piastres));
}
