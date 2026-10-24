import { describe, expect, it } from "vitest";

import { readUpload } from "@/micropub/media";

/** Uploads to the Micropub media endpoint, read (src/micropub/media.ts). */

/** The media endpoint's address. */
const ENDPOINT = "https://xhire.net/micropub/media";

/** A token, as /admin/blog/tokens makes one. */
const TOKEN = "xb_Lr7Wq0aP";

/** One megabyte, in bytes. */
const MEGABYTE = 1024 * 1024;

/** A PNG of the size given, in bytes. */
function png(bytes = 1) {
	return new File([new Uint8Array(bytes)], "team.png", { type: "image/png" });
}

/** An upload of the form's fields, with the headers given. */
function upload(fields: [string, string | File][], headers: Record<string, string> = {}) {
	const body = new FormData();
	for (const [name, value] of fields) body.append(name, value);
	return new Request(ENDPOINT, { method: "POST", headers, body });
}

describe("readUpload", () => {
	it("reads the file and the bearer token", async () => {
		const read = await readUpload(upload([["file", png()]], { authorization: `Bearer ${TOKEN}` }));
		expect(read).toMatchObject({ token: TOKEN, asked: { name: "team.png", type: "image/png" } });
	});

	it("reads the token from the form, and no token at all", async () => {
		await expect(
			readUpload(
				upload([
					["access_token", TOKEN],
					["file", png()],
				]),
			),
		).resolves.toMatchObject({ token: TOKEN });
		await expect(readUpload(upload([["file", png()]]))).resolves.toMatchObject({ token: null });
	});

	it.each([
		["no file", [], "Upload the file in a part named file."],
		["a file that is text", [["file", "team.png"]], "Upload the file in a part named file."],
		["a token that is a file", [["access_token", png()]], "Send access_token as text."],
		[
			"a PDF",
			[["file", new File(["%PDF"], "cv.pdf", { type: "application/pdf" })]],
			"Upload one of image/png, image/jpeg, image/webp, image/gif, image/svg+xml.",
		],
		["an image too large", [["file", png(6 * MEGABYTE)]], "Upload an image of up to 5 MB."],
	] satisfies [string, [string, string | File][], string][])(
		"refuses %s",
		async (_, fields, description) => {
			await expect(readUpload(upload(fields))).resolves.toEqual({
				error: "invalid_request",
				description,
			});
		},
	);

	it("refuses a token sent twice", async () => {
		const request = upload(
			[
				["access_token", TOKEN],
				["file", png()],
			],
			{ authorization: `Bearer ${TOKEN}` },
		);
		await expect(readUpload(request)).resolves.toMatchObject({
			description: "Send the token as a bearer or as access_token, not both.",
		});
	});

	it("refuses anything but a multipart form", async () => {
		const json = new Request(ENDPOINT, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: "{}",
		});
		await expect(readUpload(json)).resolves.toMatchObject({
			description: "Upload the file as multipart/form-data, named file.",
		});
		const untyped = new Request(ENDPOINT, { method: "POST", body: new Uint8Array([1]) });
		await expect(readUpload(untyped)).resolves.toMatchObject({
			description: "Upload the file as multipart/form-data, named file.",
		});
	});

	it("refuses a broken form", async () => {
		const request = new Request(ENDPOINT, {
			method: "POST",
			headers: { "content-type": "multipart/form-data; boundary=x" },
			body: "not a form",
		});
		await expect(readUpload(request)).resolves.toMatchObject({
			description: "Send a well-formed form.",
		});
	});
});
