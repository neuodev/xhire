import { pdf } from "@test/pdf";
import { describe, expect, it } from "vitest";

import { MAX_TEXT_CHARACTERS, readPdf } from "@/activities/cv/pdf";

/** A line that fits an A4 page's width in 12 pt Helvetica, and lines that fit its height. */
const LINE_CHARACTERS = 80;
const LINES_PER_PAGE = 40;

/** A two-page CV, made with Canva, as a candidate sends one. */
function cv(): Uint8Array {
	return pdf({
		pages: [
			["Galal Ahmed", "Senior Backend Engineer"],
			["Experience", "Paymob (2021 - 2024)"],
		],
		info: {
			Title: "Galal Ahmed (CV)",
			Author: "Galal",
			Creator: "Canva",
			Producer: "Canva",
			CreationDate: "D:20240115093000Z",
			ModDate: "D:20240301120000+02'00'",
		},
	});
}

describe("readPdf", () => {
	it("reads the text page after page, a line for each line, with the pages and the size", async () => {
		const bytes = cv();

		const read = await readPdf(bytes.slice());

		expect(read).toMatchObject({
			text: "Galal Ahmed\nSenior Backend Engineer\nExperience\nPaymob (2021 - 2024)",
			pages: 2,
			bytes: bytes.byteLength,
		});
	});

	it("reads the info the tool that made it wrote, its dates in ms since the epoch", async () => {
		const read = await readPdf(cv());

		expect(read?.info).toEqual({
			title: "Galal Ahmed (CV)",
			author: "Galal",
			creator: "Canva",
			producer: "Canva",
			createdAt: Date.UTC(2024, 0, 15, 9, 30),
			// 12:00 at +02:00 is 10:00 UTC.
			modifiedAt: Date.UTC(2024, 2, 1, 10, 0),
		});
	});

	it("reads info that is missing, blank or not a date as null", async () => {
		const read = await readPdf(
			pdf({ pages: [["Galal Ahmed"]], info: { Title: "  ", CreationDate: "yesterday" } }),
		);

		expect(read?.info).toEqual({
			title: null,
			author: null,
			creator: null,
			producer: null,
			createdAt: null,
			modifiedAt: null,
		});
	});

	it("reads a page with no text, as a scan's, as empty text", async () => {
		const read = await readPdf(pdf({ pages: [[]] }));

		expect(read).toMatchObject({ text: "", pages: 1 });
	});

	it("cuts the text at MAX_TEXT_CHARACTERS", async () => {
		// Full pages of lines that fit the page: PDF.js drops the text that runs off it.
		const page = Array.from({ length: LINES_PER_PAGE }, () => "x".repeat(LINE_CHARACTERS));
		const count = Math.ceil(MAX_TEXT_CHARACTERS / (LINES_PER_PAGE * LINE_CHARACTERS)) + 1;

		const read = await readPdf(pdf({ pages: Array.from({ length: count }, () => page) }));

		expect(read?.text).toHaveLength(MAX_TEXT_CHARACTERS);
	});

	it("reads a broken PDF as null", async () => {
		const broken = cv().slice(0, 100);

		expect(await readPdf(broken)).toBeNull();
	});

	it("reads a file that is no PDF, or is empty, as null", async () => {
		expect(await readPdf(new TextEncoder().encode("Galal Ahmed, backend engineer"))).toBeNull();
		expect(await readPdf(new Uint8Array())).toBeNull();
	});
});
