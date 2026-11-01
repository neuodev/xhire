import { deleteBracketPair, insertBracket } from "@codemirror/autocomplete";
import { indentMore, insertNewlineKeepIndent } from "@codemirror/commands";
import { EditorState, type StateCommand } from "@codemirror/state";
import { keymap } from "@codemirror/view";
import { CODE_LANGUAGES, type CodeLanguage } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { codeExtensions } from "@/editor/mirror";

/** `doc` in the language's editor, its caret at the end. */
function editing(doc: string, language: CodeLanguage = "python"): EditorState {
	return EditorState.create({
		doc,
		selection: { anchor: doc.length },
		extensions: codeExtensions(language, "code"),
	});
}

/** The state after `command`, which must apply. */
function applying(command: StateCommand, state: EditorState): EditorState {
	let next = state;
	const applied = command({
		state,
		dispatch: (transaction) => {
			next = transaction.state;
		},
	});
	if (!applied) throw new Error("the command should apply");
	return next;
}

/** The state after typing `bracket`, which the editor must handle itself. */
function typing(bracket: string, state: EditorState): EditorState {
	const typed = insertBracket(state, bracket);
	if (typed === null) throw new Error(`typing ${bracket} should be handled`);
	return state.update(typed).state;
}

describe("the keys", () => {
	it("binds Enter to keeping the line's indent, ahead of the usual Enter", () => {
		const bindings = editing("").facet(keymap).flat();

		expect(bindings.find(({ key }) => key === "Enter")?.run).toBe(insertNewlineKeepIndent);
	});

	it("indents a line by two spaces on Tab", () => {
		expect(applying(indentMore, editing("x = 1")).doc.toString()).toBe("  x = 1");
	});
});

describe("brackets", () => {
	it("closes a bracket and leaves the caret inside it, in every language", () => {
		for (const language of CODE_LANGUAGES) {
			const typed = typing("(", editing("f", language));
			expect(typed.doc.toString(), language).toBe("f()");
			expect(typed.selection.main.head, language).toBe(2);
		}
	});

	it("types over a closing bracket instead of doubling it", () => {
		const closed = typing(")", typing("(", editing("f")));
		expect(closed.doc.toString()).toBe("f()");
		expect(closed.selection.main.head).toBe(3);
	});

	it("deletes an empty pair whole", () => {
		const deleted = applying(deleteBracketPair, typing("{", editing("x = ")));
		expect(deleted.doc.toString()).toBe("x = ");
	});
});
