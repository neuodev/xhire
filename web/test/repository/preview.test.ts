import { describe, expect, it } from "vitest";

import { PREVIEW_BYTES, readExtension, readPreview } from "@/repository/preview";

const encoder = new TextEncoder();

describe("readExtension", () => {
	it("reads the last part after a dot, lower case, from the file's name alone", () => {
		expect(readExtension("src/Logo.PNG")).toBe("png");
		expect(readExtension("a.test.ts")).toBe("ts");
		expect(readExtension("Makefile")).toBe("");
		expect(readExtension("some.folder/Makefile")).toBe("");
	});
});

describe("readPreview", () => {
	it("reads a text file as its text", () => {
		const bytes = encoder.encode("export {};\n");

		expect(readPreview({ path: "a.ts", bytes })).toEqual({ kind: "text", text: "export {};\n" });
	});

	it("shows images by their type, an SVG too, without reading their bytes", () => {
		const bytes = new Uint8Array([0, 1, 2]);

		expect(readPreview({ path: "logo.png", bytes })).toEqual({ kind: "image", type: "image/png" });
		expect(readPreview({ path: "logo.svg", bytes })).toEqual({
			kind: "image",
			type: "image/svg+xml",
		});
	});

	it("shows a file with a NUL byte as binary", () => {
		const bytes = new Uint8Array([104, 0, 105]);

		expect(readPreview({ path: "a.bin", bytes })).toEqual({ kind: "binary" });
	});

	it("shows a NUL byte past what it probes as text, as git does", () => {
		const bytes = new Uint8Array(9000).fill(97);
		bytes.fill(0, 8500, 8501);

		expect(readPreview({ path: "a.txt", bytes }).kind).toBe("text");
	});

	it("shows nothing of a file past the limit, whatever it is, and a file at it", () => {
		const large = new Uint8Array(PREVIEW_BYTES + 1);
		const fits = new Uint8Array(PREVIEW_BYTES).fill(97);

		expect(readPreview({ path: "logo.png", bytes: large })).toEqual({ kind: "too-large" });
		expect(readPreview({ path: "a.txt", bytes: fits }).kind).toBe("text");
	});
});
