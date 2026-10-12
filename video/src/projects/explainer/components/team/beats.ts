import { localized } from "@/projects/explainer/language";
import { type Said, scenesFor, word } from "@/projects/explainer/timeline";

/** The frames the scene moves on, from its first frame, each a few frames ahead of its word. */
export const beat = localized((language) => {
	const at = (said: Said) => word({ scene: "team", said, language }).from;

	return {
		// "أربعة من الفريق" ("Four people on our team"): interviews and calls land on أحمد's week,
		// one every 3 frames, Sunday first. Ten of them, so the last lands 27 frames after the
		// first.
		land: at({ ar: "أربعة", en: "Four" }) - 2,
		step: 3,
		// "وقفوا شغلهم" ("stopped their work"): the work they landed on is declined, struck
		// through day by day.
		stop: at({ ar: "وقفوا", en: "stopped" }) - 2,
		// "عشان يقابلوا" ("to interview"): the camera pulls back from أحمد's week to all four.
		pull: at({ ar: "عشان", en: "To" }) - 4,
		// "ناس مش مناسبين" ("people who were never a fit"): every candidate they met turns red,
		// landing on "مناسبين" ("fit").
		unfit: at({ ar: "مناسبين", en: "fit" }) - 2,
		end: scenesFor(language).team.duration,
	};
});
