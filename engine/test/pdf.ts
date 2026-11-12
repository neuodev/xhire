/**
 * Small, valid PDFs written by hand, for the tests that read CVs: each page holds its lines in
 * Helvetica, top to bottom, and the document carries the info we give it.
 *
 *   pdf({ pages: [["Galal Ahmed", "Backend Engineer"], ["Experience"]], info: { Title: "CV" } })
 *
 * Text is ASCII only: the standard fonts have no Arabic, and a test of what we do with the text
 * needs no more.
 */

/** What goes in the document's info dictionary: names to strings, dates as PDF dates. */
type Info = Record<string, string>;

/** An A4 page, in points: 595 × 842. */
const PAGE_WIDTH_PT = 595;
const PAGE_HEIGHT_PT = 842;

/** Where the first line sits, in points from the page's bottom-left corner: an inch from the top-left. */
const MARGIN_PT = 72;

/** The text's size, and the distance from one line to the next, in points. */
const FONT_SIZE_PT = 12;
const LINE_HEIGHT_PT = 16;

/** A PDF literal string: `(Galal \(CV\))`, its parentheses and backslashes escaped. */
function literal(text: string): string {
	return `(${text.replace(/[\\()]/g, (char) => `\\${char}`)})`;
}

/** A page's content stream: each line one `Tj`, the next moved a line down with `Td`. */
function content(lines: string[]): string {
	const shown = lines.map((line) => `${literal(line)} Tj`).join(` 0 -${LINE_HEIGHT_PT} Td `);
	const top = PAGE_HEIGHT_PT - MARGIN_PT;
	return `BT /F1 ${FONT_SIZE_PT} Tf ${MARGIN_PT} ${top} Td ${shown} ET`;
}

/** The first page's object number: after the catalog, the page tree, the font and the info. */
const FIRST_PAGE_ID = 5;

/** Page `index`'s object number; its content follows it: pages 5, 7, 9, …, contents 6, 8, 10, …. */
function pageId(index: number): number {
	return FIRST_PAGE_ID + index * 2;
}

/** A page object and its content stream. */
function page(lines: string[], index: number): string[] {
	const stream = content(lines);
	return [
		`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH_PT} ${PAGE_HEIGHT_PT}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageId(index) + 1} 0 R >>`,
		`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
	];
}

/**
 * The bytes of a PDF with these pages and info. Objects are numbered: 1 the catalog, 2 the page
 * tree, 3 the font, 4 the info, then a page and its content for each page. The cross-reference
 * table gives each object's byte offset, as a reader expects.
 */
export function pdf({ pages, info = {} }: { pages: string[][]; info?: Info }): Uint8Array {
	const kids = pages.map((_, index) => `${pageId(index)} 0 R`).join(" ");
	const entries = Object.entries(info).map(([name, value]) => `/${name} ${literal(value)}`);
	const objects = [
		"<< /Type /Catalog /Pages 2 0 R >>",
		`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`,
		"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
		`<< ${entries.join(" ")} >>`,
		...pages.flatMap(page),
	];

	let body = "%PDF-1.4\n";
	const offsets = objects.map((object, index) => {
		const offset = body.length;
		body += `${index + 1} 0 obj\n${object}\nendobj\n`;
		return offset;
	});
	const xref = body.length;
	const rows = offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`);
	body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${rows.join("")}`;
	body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 4 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
	return new TextEncoder().encode(body);
}
