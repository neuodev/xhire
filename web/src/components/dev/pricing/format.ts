import { count, type Egp, egp as egpUnit } from "@xhire/common";

/**
 * How the simulator writes numbers: Western digits with thousands separators, as everywhere
 * in the product, and the currency after the amount. Only here do the model's amounts stop being
 * whole numbers of their unit.
 */

const wholeNumber = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const twoDecimals = new Intl.NumberFormat("en-US", {
	minimumFractionDigits: 2,
	maximumFractionDigits: 2,
});

/** 1,234 */
export function whole(value: number): string {
	return wholeNumber.format(value);
}

/** 1,234 EGP: prices and totals. */
export function egp(value: Egp): string {
	return `${wholeNumber.format(egpUnit.of(value).toNumber())} EGP`;
}

/** 2.13 EGP: costs per candidate, too small to round. */
export function exactEgp(value: Egp): string {
	return `${twoDecimals.format(egpUnit.of(value).toNumber())} EGP`;
}

/**
 * One job's amount over a period's jobs.
 *   6,340 EGP over 250 jobs, 12 months → 19,020,000 EGP
 */
export function egpOverJobs({
	amount,
	jobs,
	months,
}: {
	amount: Egp;
	jobs: number;
	months: number;
}): string {
	const total = egpUnit.of(amount).times(count(jobs)).times(count(months));
	return `${wholeNumber.format(total.toNumber())} EGP`;
}

/** 0.7 → 70% */
export function percent(value: number): string {
	return `${Math.round(value * 100)}%`;
}

/** `part` as a percentage of `total`, or a dash when there is no total to divide by. */
export function share(part: number, total: number): string {
	if (total === 0) return "–";
	return percent(part / total);
}
