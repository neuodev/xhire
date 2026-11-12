import type { CvDocument } from "@/cv/document";

/**
 * Builders for the CV tests: a CV as readCv returns it, one page with this text and an info
 * dictionary its tool left empty.
 *
 *   document("Galal Ahmed\nSenior Backend Engineer at Paymob, 2021 to 2024")
 */
export function document(text: string): CvDocument {
	return {
		text,
		pages: 1,
		bytes: 81_552,
		info: {
			title: null,
			author: null,
			creator: null,
			producer: null,
			createdAt: null,
			modifiedAt: null,
		},
	};
}
