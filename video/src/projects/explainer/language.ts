import type { CSSProperties, ReactNode } from "react";
import { z } from "zod";
import { text } from "@/shared/theme";
import { arabic } from "@/shared/type";

/**
 * The explainer is told in Arabic (Ahmed's own voice-over, right to left) and in English (the
 * same story, its own voice-over, left to right). Every composition takes `language` as a
 * prop beside `format` and `theme`, and wraps itself in <Localized language={language}>.
 */
export const LanguageSchema = z.enum(["ar", "en"]);

export type Language = z.infer<typeof LanguageSchema>;

/**
 * The language the film is drawn in. <Localized> sets it while the composition renders, before
 * any part below it reads a beat, a layout or a string. A module value rather than a React
 * context, as theme.ts does for colours, so the timing and layout tables keep working as plain
 * module constants. That holds because Studio and each render tab draw one composition at a
 * time.
 */
let active: Language = "ar";

export function currentLanguage(): Language {
	return active;
}

/**
 * Draws everything inside in `language`. Put it at the top of a composition's component, around
 * a child component, like <Themed>: values read in the same component's JSX are computed first.
 */
export function Localized({ language, children }: { language: Language; children?: ReactNode }) {
	active = language;
	return children;
}

/** The value for the language being drawn: pick({ ar: "متقدم", en: "applied" }). */
export function pick<const T>(choices: Record<Language, T>): T {
	return choices[active];
}

/** The way the language reads, as a CSS direction: for rows whose order follows the reader. */
export function reading(): "rtl" | "ltr" {
	if (active === "ar") return "rtl";
	return "ltr";
}

/**
 * A typography token for the narrative's own words (headlines, labels, names) in the language
 * being drawn: Arabic right to left without tracking (type.ts), English left to right with
 * DESIGN.md's own tracking. Text that is always English (code, job titles, "Screening call")
 * keeps text() and direction "ltr" instead.
 */
export function prose(name: string): CSSProperties {
	if (active === "ar") return arabic(name);
	return { ...text(name), direction: "ltr" };
}

/**
 * A module constant that differs by language (a scene's beats, a mirrored layout), built once
 * per language from `build` and read as an ordinary object or array. Each read goes to the
 * table of the language being drawn, so consumers keep writing `beats.card` or
 * `calls.map(…)` and get the English values inside an English composition.
 * Example: `const POST = localized((language) => ({ left: language === "ar" ? 1040 : 160 }))`;
 * `POST.left` is 1040 in Arabic and 160 in English.
 */
export function localized<T extends object>(build: (language: Language) => T): T {
	const built: Partial<Record<Language, T>> = {};
	const table = (language: Language): T => {
		const cached = built[language];
		if (cached) return cached;
		const fresh = build(language);
		built[language] = fresh;
		return fresh;
	};
	const current = () => table(active);
	return new Proxy(table("ar"), {
		get: (_, key) => Reflect.get(current(), key),
		has: (_, key) => Reflect.has(current(), key),
		ownKeys: () => Reflect.ownKeys(current()),
		getOwnPropertyDescriptor: (_, key) => Reflect.getOwnPropertyDescriptor(current(), key),
	});
}

/**
 * A table written out for each language, read as the one being drawn:
 * `const POSTER = translated({ ar: { name: "أحمد غيط" }, en: { name: "Ahmed Ghait" } })`, then
 * `POSTER.name`.
 */
export function translated<T extends object>(table: Record<Language, T>): T {
	return localized((language) => table[language]);
}

/**
 * Places a horizontal position for the language: Arabic layouts are drawn right to left, and
 * English mirrors them across the frame so the story reads left to right.
 * Example: in a 1920 wide frame, x 1640 (near the right edge) is 1640 in Arabic and 280 in
 * English.
 */
export function across({ language, x, width }: { language: Language; x: number; width: number }) {
	if (language === "ar") return x;
	return width - x;
}

/**
 * The left edge of a box `size` wide whose Arabic left edge is `left`, mirrored the same way.
 * Example: a 720 wide post at left 1040 in a 1920 frame sits at left 160 in English
 * (1920 - 1040 - 720).
 */
export function leftOf({
	language,
	left,
	size,
	width,
}: {
	language: Language;
	left: number;
	size: number;
	width: number;
}) {
	if (language === "ar") return left;
	return width - left - size;
}
