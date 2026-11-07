import { deleteBracketPair, insertBracket } from "@codemirror/autocomplete";
import { indentMore, insertNewlineKeepIndent } from "@codemirror/commands";
import { language } from "@codemirror/language";
import { EditorState, type StateCommand } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { CODE_LANGUAGES, type CodeLanguage } from "@xhire/common";
import { beforeAll, describe, expect, it } from "vitest";

import { buildCodeAttributes, buildCodeExtensions, buildViewerExtensions } from "@/editor/mirror";
import { languageMode, loadModes } from "@/editor/modes";

/** Every language's colouring and Markdown files', fetched as the page fetches them (modes.ts). */
beforeAll(() => loadModes([...CODE_LANGUAGES.map(languageMode), "markdown"]));

/** `doc` in the language's editor, its caret at the end. */
function editing(doc: string, language: CodeLanguage = "python"): EditorState {
	return EditorState.create({
		doc,
		selection: { anchor: doc.length },
		extensions: buildCodeExtensions(language, "code"),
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

describe("buildCodeAttributes", () => {
	/** What the browser and its extensions are told of a surface, every attribute it carries in one. */
	function attributesOf(state: EditorState): Record<string, unknown> {
		return Object.assign({}, ...state.facet(EditorView.contentAttributes));
	}

	it("names the surface, and keeps spelling, corrections and Grammarly off code", () => {
		const off = {
			spellcheck: "false",
			autocapitalize: "off",
			autocorrect: "off",
			"data-gramm": "false",
			"data-gramm_editor": "false",
			"data-enable-grammarly": "false",
		};
		const viewer = EditorState.create({ extensions: buildViewerExtensions("a.ts", "file") });

		expect(buildCodeAttributes("code")).toEqual({ "aria-label": "code", ...off });
		expect(attributesOf(editing(""))).toMatchObject({ "aria-label": "code", ...off });
		expect(attributesOf(viewer)).toMatchObject({ "aria-label": "file", ...off });
	});
});

describe("buildViewerExtensions", () => {
	/** A repository's file at `path`, as the call shows it. */
	function buildViewer(path: string): EditorState {
		return EditorState.create({ doc: "x", extensions: buildViewerExtensions(path, "file") });
	}

	it("only reads", () => {
		expect(buildViewer("a.ts").readOnly).toBe(true);
		expect(editing("x").readOnly).toBe(false);
	});

	it("colours a file by its extension, and shows any other as plain text", () => {
		const coloured = buildViewer("src/a.ts");
		const prose = buildViewer("README.md");
		const plain = buildViewer("Makefile");

		expect(coloured.facet(language)).not.toBeNull();
		expect(prose.facet(language)?.name).toBe("markdown");
		expect(plain.facet(language)).toBeNull();
	});

	it("shows a file as plain text while its colouring is not fetched yet", () => {
		expect(buildViewer("config.toml").facet(language)).toBeNull();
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
