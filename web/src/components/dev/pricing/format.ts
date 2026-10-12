/**
 * How the simulator writes numbers: Western digits with thousands separators, as everywhere
 * in the product, and the currency after the amount.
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
export function egp(value: number): string {
	return `${wholeNumber.format(value)} EGP`;
}

/** 2.13 EGP: costs per candidate, too small to round. */
export function exactEgp(value: number): string {
	return `${twoDecimals.format(value)} EGP`;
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
