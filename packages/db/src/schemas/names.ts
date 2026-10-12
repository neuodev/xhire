import { isArabic, type Locale, type Localized } from "@xhire/common";
import { z } from "zod";

/** A JSON column, parsed into its schema. */
export function json<T extends z.ZodType>(schema: T) {
	return z
		.string()
		.transform((text): unknown => JSON.parse(text))
		.pipe(schema);
}

/**
 * A name per language. A custom entry has only the one it was typed in, and a technical skill
 * only its English name, which Arabic uses as is.
 */
export const NameSchema = z.strictObject({ ar: z.string().nullable(), en: z.string().nullable() });

/** Other ways people write a name, per language. */
export const AliasesSchema = z.strictObject({ ar: z.array(z.string()), en: z.array(z.string()) });

/** A name as typed, kept in the language it was typed in. */
export function typedName(text: string): Localized<string | null> {
	if (isArabic(text)) return { ar: text, en: null };
	return { ar: null, en: text };
}

/** A name in the language asked for, or else whichever one it has. */
export function localName(name: Localized<string | null>, locale: Locale): string {
	const found = [name[locale], name.ar, name.en].find((candidate) => candidate !== null);
	if (found === undefined || found === null) throw new Error("A name has no text");
	return found;
}

/** Every name an entry goes by, in both languages. */
export function allNames(entry: {
	name: Localized<string | null>;
	aliases: Localized<string[]>;
}): string[] {
	return [entry.name.ar, entry.name.en, ...entry.aliases.ar, ...entry.aliases.en].filter(
		(name) => name !== null,
	);
}
