/**
 * The screencast comes in English and in Arabic, in the same layout: Arabic changes only the
 * lockup (arabic.svg) and sets its text right to left.
 */
import type { CSSProperties } from "react";
import { z } from "zod";
import { text } from "@/shared/theme";
import { arabic } from "@/shared/type";

/** The screencast's language: "en" or "ar". */
export const LangSchema = z.enum(["en", "ar"]);

/** The screencast's language. */
export type Lang = z.infer<typeof LangSchema>;

/**
 * A typography token for text in the language: Arabic right to left without tracking
 * (shared/type.ts), English left to right with the token's own.
 *   typography("ar", "heading-md") → Rubik 40px, 600, letterSpacing 0, direction rtl
 */
export function typography(lang: Lang, name: string): CSSProperties {
	if (lang === "ar") return arabic(name);
	return { ...text(name), direction: "ltr" };
}
