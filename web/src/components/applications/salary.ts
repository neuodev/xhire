import type { Salary } from "@xhire/db/schemas";
import { useFormatter, useTranslations } from "next-intl";

/** Formats pounds with Western digits in both languages (VOICE.md): 20000 reads "20,000". */
export function useAmount(): (value: number) => string {
	const format = useFormatter();
	return (value) => format.number(value, { numberingSystem: "latn" });
}

/**
 * The salary in a table cell whose header names the currency: 20000–30000 reads "20K–30K"
 * («20 ألف–30 ألف»), 12500–15000 "12.5K–15K", and 25000–25000 "25K".
 */
export function useShortSalary({ salaryMin, salaryMax }: Salary): string {
	const format = useFormatter();
	const short = (value: number) =>
		format.number(value, {
			notation: "compact",
			maximumFractionDigits: 1,
			numberingSystem: "latn",
		});
	if (salaryMin === salaryMax) return short(salaryMin);
	return `${short(salaryMin)}–${short(salaryMax)}`;
}

/**
 * The salary as one line: 20000–30000 reads "20,000–30,000 EGP / month"
 * («من 20,000 إلى 30,000 ج.م شهريًا»), and 25000–25000 one figure, "25,000 EGP / month".
 */
export function useSalaryText({ salaryMin, salaryMax }: Salary): string {
	const t = useTranslations("application.salary");
	const amount = useAmount();
	if (salaryMin === salaryMax) return t("exact", { amount: amount(salaryMin) });
	return t("range", { min: amount(salaryMin), max: amount(salaryMax) });
}
