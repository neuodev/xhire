import type { CSSProperties } from "react";
import { text } from "@/shared/theme";

// A typography token for Arabic: right to left, with no tracking, which would pull the joined
// letters apart. Latin words inside it (CV, AI, task) still set in Geist.
export function arabic(name: string): CSSProperties {
	return { ...text(name), letterSpacing: 0, direction: "rtl" };
}

const INDIC = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];

// A whole number in Arabic-Indic digits, as every number on screen is written: 300 is "٣٠٠".
export function numeral(value: number): string {
	return String(Math.round(value))
		.split("")
		.map((digit) => INDIC.at(Number(digit)) ?? digit)
		.join("");
}
