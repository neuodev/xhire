import { applyEdits, type EditFailure, type Hunk, type TextEdit, textDiff } from "@xhire/common";
import { z } from "zod";

import { ToolError } from "@/agent/tools/tool";

/**
 * How our agent's tools change text a recruiter already has (a job's description, an
 * assessment's brief, a question's statement), as a coding agent edits a file: exact text and
 * its replacement, once or everywhere, rather than the text rewritten whole. A field may still
 * be sent whole, to write it for the first time or rewrite it. Either way the tool returns what
 * changed, line by line (Changes), for the model to check and the page to show.
 */

/** One edit to one of a tool's text fields. */
export type FieldEdit<Field extends string> = TextEdit & { field: Field };

/** A tool's text fields as they are: each one's text, null while it has none. */
export type Texts<Field extends string> = Record<Field, string | null>;

/** What changed in each text field a call changed, in hunks (see textDiff). */
export type Changes<Field extends string> = Partial<Record<Field, Hunk[]>>;

/**
 * A text field, as the model is told of it and as it saves: its name in a sentence ("brief"),
 * and the schema the text the edits leave must pass, the one a recruiter's own edit passes.
 */
export type TextField = { name: string; schema: z.ZodType<string> };

/**
 * The `edits` a tool takes for its text fields, as the model is shown them. Left out, or empty,
 * the call edits no text.
 *   [{ field: "description", old: "five years", new: "three years" }]
 */
export function editsInput<const Fields extends readonly [string, ...string[]]>(fields: Fields) {
	return z
		.array(
			z.strictObject({
				field: z.enum(fields).describe("The field to change."),
				old: z
					.string()
					.min(1)
					.describe(
						"Text copied exactly from the field as saved now, with enough around it to occur only once (unless all).",
					),
				new: z.string().describe("The text that replaces it; empty to delete it."),
				all: z
					.boolean()
					.optional()
					.describe("true to replace every occurrence of old, rather than its one occurrence."),
			}),
		)
		.min(1)
		.optional()
		.describe(
			"Changes to text already saved, made in order, each to the text the ones before it left. All of them are saved, or none. Send a field whole instead only to write it for the first time or rewrite it.",
		);
}

/** What the model is told when its nth edit, to the named field, does not apply, by why. */
const FAILURE_MESSAGE_BY_REASON: Record<EditFailure, (n: number, name: string) => string> = {
	"not-found": (n, name) =>
		`Edit ${n}'s old text is not in the ${name} (after the edits before it), so nothing was saved. Read it again and copy the text exactly.`,
	repeated: (n, name) =>
		`Edit ${n}'s old text occurs more than once in the ${name}, so nothing was saved. Add the text around it until it occurs once, or set all to true to change every occurrence.`,
};

/**
 * The text fields a call saves: those sent whole, as sent, and those it edits, as the edits leave
 * them; the fields it leaves alone are not in it. A ToolError, saving nothing, when a field is
 * sent both whole and as edits, an edit is to a field with no text yet, an edit does not apply,
 * or the edits leave a field its schema refuses (empty, or too long).
 *   before { role: "Engineer", description: "Five years of Go." },
 *   whole { role: "Senior Engineer" }, edits [{ field: "description", old: "Five", new: "Three" }]
 *   → { role: "Senior Engineer", description: "Three years of Go." }
 */
export function editedTexts<Field extends string, Whole extends string | null>({
	fields,
	before,
	whole,
	edits = [],
}: {
	/** The tool's text fields, which name the fields the rest take (so `Field` is read from it). */
	fields: Record<Field, TextField>;
	before: Texts<NoInfer<Field>>;
	/** The fields sent whole, as the tool takes them: null clears one, where it may. */
	whole: Partial<Record<Field, Whole>>;
	edits?: readonly FieldEdit<NoInfer<Field>>[];
}): Partial<Record<Field, Whole | string>> {
	/** A field sent whole and edited too: which should win is not for us to guess. */
	const both = edits.find((edit) => whole[edit.field] !== undefined);
	if (both !== undefined)
		throw new ToolError(
			`Send the ${fields[both.field].name} whole as ${both.field}, or as edits, not both.`,
		);

	/** Every edit made in order, each to its field as the ones before it left it. */
	const edited = edits.reduce<Partial<Texts<Field>>>((texts, edit, index) => {
		const { name } = fields[edit.field];
		const text = texts[edit.field] ?? before[edit.field];
		if (text === null || text === undefined)
			throw new ToolError(
				`The ${name} has no text yet, so edit ${index + 1} has nothing to change; send it whole as ${edit.field}.`,
			);
		const result = applyEdits(text, [edit]);
		if (!result.applied)
			throw new ToolError(FAILURE_MESSAGE_BY_REASON[result.reason](index + 1, name));
		texts[edit.field] = result.text;
		return texts;
	}, {});

	/** Each edited field's text, as its schema saves it, or why it can't be. */
	const saved = edits.reduce<Partial<Record<Field, string>>>((texts, { field }) => {
		const parsed = fields[field].schema.safeParse(edited[field]);
		if (!parsed.success)
			throw new ToolError(
				`These edits leave the ${fields[field].name} empty or too long, so nothing was saved.`,
			);
		texts[field] = parsed.data;
		return texts;
	}, {});

	return { ...whole, ...saved };
}

/**
 * What changed in each of the fields between their texts before a call and as it saved them, a
 * field with no text read as empty; a field left as it was is not in it.
 *   before { role: "Engineer", description: null }, after { role: "Engineer", description: "Go." }
 *   → { description: [[added "Go."]] }
 */
export function changesOf<Field extends string>(
	fields: readonly Field[],
	before: Texts<Field>,
	after: Texts<Field>,
): Changes<Field> {
	return fields.reduce<Changes<Field>>((changes, field) => {
		const hunks = textDiff(before[field] ?? "", after[field] ?? "");
		if (hunks.length === 0) return changes;
		changes[field] = hunks;
		return changes;
	}, {});
}
