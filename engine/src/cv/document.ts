/**
 * What we read of a candidate's CV, as plain data: the activity reads the PDF into it, the
 * workflow passes it on, and the CV's analysis reads it. No zod here, so the workflow bundle
 * stays small.
 */

/**
 * The PDF's own description of itself, from its info dictionary: what the tool that made it
 * wrote there, each null when it wrote nothing. A CV exported from Canva reads
 * `{ creator: "Canva", producer: "Canva", … }`; one from Word, `{ creator: "Microsoft® Word for
 * Microsoft 365", … }`.
 */
export type CvInfo = {
	title: string | null;
	/** Usually the name of the account that made the file, not necessarily the candidate's. */
	author: string | null;
	/** The application the document was written in. */
	creator: string | null;
	/** The software that turned it into a PDF. */
	producer: string | null;
	/** When the PDF was created, and last changed, in ms since the epoch. */
	createdAt: number | null;
	modifiedAt: number | null;
};

/**
 * A CV's PDF, read: its text and what it says about itself.
 *
 *   { text: "Galal Ahmed\nBackend Engineer\n…", pages: 2, bytes: 81552, info: { … } }
 */
export type CvDocument = {
	/**
	 * Its text, page after page, a line for each line the PDF lays out, at most
	 * MAX_TEXT_CHARACTERS (activities/cv/pdf.ts). Empty for a scan, whose pages are pictures of
	 * text.
	 */
	text: string;
	/** How many pages it has. */
	pages: number;
	/** The file's size in bytes. */
	bytes: number;
	info: CvInfo;
};
