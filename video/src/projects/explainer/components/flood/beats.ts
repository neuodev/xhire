import { localized } from "@/projects/explainer/language";
import { type Said, scenesFor, word } from "@/projects/explainer/timeline";

/**
 * The frames the scene moves on, each a few frames ahead of the word it lands on, in the
 * language being drawn.
 */
export const beats = localized((language) => {
	const at = (said: Said) => word({ scene: "flood", said, language });
	// The word the count lands on 300 with: "التلتمية" ("passed 300"), or "applied" in English,
	// where "over 300" comes early and the count races on through "people applied".
	const flood = at({ ar: "التلتمية", en: "applied" });
	// The word the applicants start with: "والمتقدمين" ("and the applicants"), "and" in English.
	const applicants = at({ ar: "والمتقدمين", en: "and" });

	return {
		// "senior software engineer": the title, one word each.
		title: {
			senior: at({ ar: "senior", en: "senior" }).from - 2,
			software: at({ ar: "software", en: "software" }).from - 2,
			engineer: at({ ar: "engineer", en: "engineer" }).from - 2,
		},
		// "على LinkedIn", "on LinkedIn": the post goes public.
		linkedin: at({ ar: "LinkedIn", en: "LinkedIn" }).from - 2,
		// "والمتقدمين عدّوا التلتمية", "and over 300 people applied": the count races from
		// nothing to 300 as it is said.
		applicants: applicants.from - 4,
		// The post leaves the centre for the pile just before the applicants arrive.
		aside: applicants.from - 12,
		count: applicants.from,
		full: flood.from + 6,
		// "عدّوا التلتمية" is "passed 300": the plus opens the moment the count lands on 300, while
		// "التلتمية" is still being said (frames 175 to 185 of the word's 169 to 192). In English
		// it opens as "applied" starts (174 of 168 to 194).
		plus: flood.from + 6,
		end: scenesFor(language).flood.duration,
	};
});
