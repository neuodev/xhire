import type { CSSProperties } from "react";
import { text } from "@/shared/theme";

/**
 * A typography token for Arabic: right to left, with no tracking, which would pull the joined
 * letters apart. Latin words inside it (CV, AI, task) still set in Geist.
 */
export function arabic(name: string): CSSProperties {
	return { ...text(name), letterSpacing: 0, direction: "rtl" };
}

/**
 * A whole number in Western digits, as every number on screen is written, Arabic text
 * included: 300 is "300".
 */
export function numeral(value: number): string {
	return String(Math.round(value));
}
