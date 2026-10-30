import { describe, expect, it } from "vitest";
import { z } from "zod";

import { changesOf, editedTexts, editsInput, type TextField } from "@/agent/tools/edits";
import { ToolError } from "@/agent/tools/tool";

/** A job's text fields, as update-job has them: any text but empty. */
const FIELDS: Record<"role" | "description", TextField> = {
	role: { name: "job title", schema: z.string().trim().min(1) },
	description: { name: "description", schema: z.string().trim().min(1).max(40) },
};

/** A draft with a title and no description yet. */
const BEFORE = { role: "Backend Engineer", description: null };

describe("editsInput", () => {
	it("takes edits to the fields named, and nothing for no edits", () => {
		const input = editsInput(["role", "description"]);

		expect(input.parse([{ field: "role", old: "a", new: "b" }])).toHaveLength(1);
		expect(input.parse(undefined)).toBeUndefined();
		expect(input.safeParse([{ field: "seniority", old: "a", new: "b" }]).success).toBe(false);
		expect(input.safeParse([]).success).toBe(false);
	});
});

describe("editedTexts", () => {
	it("saves the fields sent whole as sent, and those edited as the edits leave them", () => {
		expect(
			editedTexts({
				fields: FIELDS,
				before: BEFORE,
				whole: { description: "Go and SQL." },
				edits: [
					{ field: "role", old: "Backend", new: "Senior Backend" },
					{ field: "role", old: "Senior", new: "Staff" },
				],
			}),
		).toEqual({ description: "Go and SQL.", role: "Staff Backend Engineer" });
	});

	it("leaves out every field the call does not change", () => {
		expect(editedTexts({ fields: FIELDS, before: BEFORE, whole: {} })).toEqual({});
	});

	it("refuses a field sent whole and as edits, and an edit to a field with no text", () => {
		const both = () =>
			editedTexts({
				fields: FIELDS,
				before: BEFORE,
				whole: { role: "Engineer" },
				edits: [{ field: "role", old: "Backend", new: "Web" }],
			});
		const empty = () =>
			editedTexts({
				fields: FIELDS,
				before: BEFORE,
				whole: {},
				edits: [{ field: "description", old: "Go", new: "Rust" }],
			});

		expect(both).toThrow(ToolError);
		expect(both).toThrow("not both");
		expect(empty).toThrow("edit 1 has nothing to change; send it whole as description");
	});

	it("names the edit that does not apply, and the field it is to", () => {
		const edit = (old: string) =>
			editedTexts({
				fields: FIELDS,
				before: { role: "Engineer, Backend Engineer", description: null },
				whole: {},
				edits: [
					{ field: "role", old: ", ", new: " / " },
					{ field: "role", old, new: "Web" },
				],
			});

		expect(() => edit("Frontend")).toThrow("Edit 2's old text is not in the job title");
		expect(() => edit("Engineer")).toThrow("occurs more than once in the job title");
	});

	it("refuses edits that leave a field its schema refuses", () => {
		const edit = (text: string) =>
			editedTexts({
				fields: FIELDS,
				before: { role: "Engineer", description: "Go." },
				whole: {},
				edits: [{ field: "description", old: "Go.", new: text }],
			});

		expect(() => edit(" ")).toThrow("leave the description empty or too long");
		expect(() => edit("Go, ".repeat(20))).toThrow("leave the description empty or too long");
		expect(edit(" Go and SQL. ")).toEqual({ description: "Go and SQL." });
	});
});

describe("changesOf", () => {
	it("diffs each field that changed, a field with no text read as empty", () => {
		expect(
			changesOf(["role", "description"], BEFORE, {
				role: "Backend Engineer",
				description: "Go.",
			}),
		).toEqual({ description: [[{ kind: "added", text: "Go." }]] });
	});

	it("has nothing for a call that changed no text", () => {
		expect(changesOf(["role", "description"], BEFORE, BEFORE)).toEqual({});
	});
});
