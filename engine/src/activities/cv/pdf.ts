import { safeAsync } from "@xhire/common";
import { extractText, getDocumentProxy, getMeta } from "unpdf";
import type { PDFDocumentProxy } from "unpdf/pdfjs";
import { z } from "zod";

import type { CvDocument, CvInfo } from "@/cv/document";

/**
 * Reading a CV's PDF with PDF.js (through unpdf, its build for servers): its text, page count
 * and info dictionary.
 */

/**
 * The most text a CV keeps, in characters; the rest is cut. About 300 dense pages, far more
 * than any CV holds, so only a document that is no CV (a book, a thesis) loses any, and what
 * the analysis reads stays bounded.
 */
export const MAX_TEXT_CHARACTERS = 1_000_000;

/**
 * PDF.js's errors for a file it cannot open, which reading again does not change: one that is
 * not a PDF, or is broken (InvalidPDFException), and one locked with a password
 * (PasswordException).
 */
const UNREADABLE = new Set(["InvalidPDFException", "PasswordException"]);

/** An info entry's text, or null when it is missing, blank, or not text. */
const InfoText = z.string().trim().min(1).nullable().catch(null);

/** An info date, already parsed by PDF.js, in ms since the epoch; null when missing or invalid. */
const InfoDate = z
	.date()
	.transform((date) => date.getTime())
	.nullable()
	.catch(null);

/**
 * The entries we read of the info dictionary. Not strict: the dictionary holds many we leave,
 * PDF.js's own (PDFFormatVersion, IsLinearized) and any a tool adds.
 */
const InfoSchema = z.object({
	Title: InfoText,
	Author: InfoText,
	Creator: InfoText,
	Producer: InfoText,
	CreationDate: InfoDate,
	ModDate: InfoDate,
});

/** The info dictionary, as CvInfo. */
async function info(pdf: PDFDocumentProxy): Promise<CvInfo> {
	const meta = await getMeta(pdf, { parseDates: true });
	const entries = InfoSchema.parse(meta.info);
	return {
		title: entries.Title,
		author: entries.Author,
		creator: entries.Creator,
		producer: entries.Producer,
		createdAt: entries.CreationDate,
		modifiedAt: entries.ModDate,
	};
}

/** The document's text, page after page, trimmed and cut at MAX_TEXT_CHARACTERS. */
async function text(pdf: PDFDocumentProxy): Promise<string> {
	const { text } = await extractText(pdf, { mergePages: true });
	return text.trim().slice(0, MAX_TEXT_CHARACTERS);
}

/** Opens the PDF and reads it, freeing what PDF.js holds of it once read. */
async function read(bytes: Uint8Array): Promise<CvDocument> {
	// PDF.js may take over the bytes' buffer, so their size is read first.
	const size = bytes.byteLength;
	const pdf = await getDocumentProxy(bytes);
	try {
		const [content, described] = await Promise.all([text(pdf), info(pdf)]);
		return { text: content, pages: pdf.numPages, bytes: size, info: described };
	} finally {
		await pdf.loadingTask.destroy();
	}
}

/**
 * The CV's PDF read, or null when it cannot be: broken, not a PDF at all, or locked with a
 * password. Any other error is thrown, for Temporal to try again.
 *
 *   readPdf(bytes)        // { text: "Sara Ahmed\n…", pages: 2, bytes: 81552, info: { … } }
 *   readPdf(locked)       // null
 *   readPdf(scanned)      // { text: "", pages: 1, … }: pages that are pictures have no text
 */
export async function readPdf(bytes: Uint8Array): Promise<CvDocument | null> {
	const result = await safeAsync(() => read(bytes));
	if (result.errored() && UNREADABLE.has(result.error().name)) return null;
	return result.unwrap();
}
