import { count, type Egp, egp } from "@xhire/common";

/**
 * How the simulator writes numbers: Western digits with thousands separators, as everywhere
 * in the product, and the currency after the amount. Only here do the model's amounts stop being
 * whole numbers of their unit.
 */

/** Whole numbers with thousands separators: 1234.6 → "1,235". */
const wholeNumber = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

/** Two decimals, always both: 2.1 → "2.10". */
const twoDecimals = new Intl.NumberFormat("en-US", {
	minimumFractionDigits: 2,
	maximumFractionDigits: 2,
});

/** A whole number: 1234 → "1,234". */
export function formatWhole(value: number): string {
	return wholeNumber.format(value);
}

/** An amount in whole pounds, for prices and totals: 1,234 EGP. */
export function formatEgp(value: Egp): string {
	return `${wholeNumber.format(egp.of(value).toNumber())} EGP`;
}

/** An amount to the piastre, for costs per candidate too small to round: 2.13 EGP. */
export function formatExactEgp(value: Egp): string {
	return `${twoDecimals.format(egp.of(value).toNumber())} EGP`;
}

/**
 * One job's amount over a period's jobs.
 *   6,340 EGP over 250 jobs, 12 months → 6,340 × 250 × 12 = 19,020,000 EGP
 */
export function formatEgpOverJobs({
	amount,
	jobs,
	months,
}: {
	amount: Egp;
	jobs: number;
	months: number;
}): string {
	const total = egp.of(amount).times(count(jobs)).times(count(months));
	return `${wholeNumber.format(total.toNumber())} EGP`;
}

/** Dollars to at least the cent and at most six decimals: vendors bill far under a cent. */
const dollars = new Intl.NumberFormat("en-US", {
	minimumFractionDigits: 2,
	maximumFractionDigits: 6,
});

/** A vendor's price in dollars: 2.5 → "$2.50", 0.0065 → "$0.0065", 32 → "$32.00". */
export function formatUsd(value: number): string {
	return `$${dollars.format(value)}`;
}

/** A share as a whole percent: 0.7 → "70%", 0.636 → "64%". */
export function formatPercent(value: number): string {
	return `${Math.round(value * 100)}%`;
}

/**
 * `part` as a percentage of `total`, or a dash when there is no total to divide by.
 *   20 of 40 → "50%"; 5 of 0 → "–"
 */
export function formatShare(part: number, total: number): string {
	if (total === 0) return "–";
	return formatPercent(part / total);
}
