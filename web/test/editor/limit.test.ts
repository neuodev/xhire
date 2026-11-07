import { EditorState } from "@codemirror/state";
import { describe, expect, it, vi } from "vitest";

import { limitLength } from "@/editor/limit";

/** The most characters these tests' editors hold. */
const MAX = 10;

/** An editor holding `doc`, limited to MAX, with what it tells when it refuses an edit. */
function editing(doc: string) {
	const onRefused = vi.fn();
	const state = EditorState.create({ doc, extensions: limitLength(MAX, onRefused) });
	return { state, onRefused };
}

describe("limitLength", () => {
	it("lets an edit through up to the limit, telling nothing", () => {
		const { state, onRefused } = editing("12345678");
		const next = state.update({ changes: { from: 8, insert: "ab" } }).state;
		expect(next.doc.toString()).toBe("12345678ab");
		expect(onRefused).not.toHaveBeenCalled();
	});

	it("refuses an edit past the limit whole, and tells of it", () => {
		const { state, onRefused } = editing("12345678");
		const next = state.update({ changes: { from: 8, insert: "abc" } }).state;
		expect(next.doc.toString()).toBe("12345678");
		expect(onRefused).toHaveBeenCalledOnce();
	});

	it("lets through an edit that shortens code already past the limit", () => {
		const { state, onRefused } = editing("123456789012");
		const next = state.update({ changes: { from: 11, to: 12 } }).state;
		expect(next.doc.toString()).toBe("12345678901");
		expect(onRefused).not.toHaveBeenCalled();
	});

	it("refuses an edit that grows code already past the limit", () => {
		const { state, onRefused } = editing("123456789012");
		const next = state.update({ changes: { from: 12, insert: "x" } }).state;
		expect(next.doc.toString()).toBe("123456789012");
		expect(onRefused).toHaveBeenCalledOnce();
	});

	it("lets through what changes no code, past the limit or not", () => {
		const { state, onRefused } = editing("123456789012");
		const next = state.update({ selection: { anchor: 3 } }).state;
		expect(next.selection.main.head).toBe(3);
		expect(onRefused).not.toHaveBeenCalled();
	});
});
