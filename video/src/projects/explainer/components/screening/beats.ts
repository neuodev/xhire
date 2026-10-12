import { progress } from "@/projects/explainer/components/motion";
import { ROOM, type Source, STREAM } from "@/projects/explainer/components/screening/layout";
import { type Language, localized } from "@/projects/explainer/language";
import { type Said, word } from "@/projects/explainer/timeline";

type Starts = (said: Said) => number;

/** Where a word starts in `language`, in frames from the scene's first frame. */
function starts(language: Language): Starts {
	return (said) => word({ scene: "screening", said, language }).from;
}

const reads = { ar: "بيقرا", en: "reads" };
const portfolio = { ar: "portfolio", en: "portfolio" };

/** The scene's beats, each landing just before the voice's word. */
export const beats = localized((language) => {
	const at = starts(language);

	return {
		// "فبنينا إكس هاير" ("So we built Xhire"): the mark draws itself large in the middle of the
		// frame, as on the coming-soon page, finished (trace.tsx's 42 frames) a little before
		// "بيقرا" ("reads"); then the lens's white circle comes up behind it as it moves into its
		// place and shrinks to its working size, settled just as the voice says "بيقرا" and the
		// CVs start.
		lens: at({ ar: "فبنينا", en: "So" }) - 2,
		settle: at(reads) - 16,
		stream: at(reads) - 2,
		count: at(reads),
		done: at(portfolio) - 2,
	};
});

/** When each source node appears. */
export const appear = localized((language): Record<Source, number> => {
	const at = starts(language);

	return {
		github: at({ ar: "GitHub", en: "GitHub" }) - 2,
		linkedin: at({ ar: "وLinkedIn", en: "LinkedIn" }) - 2,
		portfolio: at(portfolio) - 2,
	};
});

/** The frame the CV in position `order` enters from the right edge. */
export function entry(order: number): number {
	return beats.stream + order * STREAM.interval;
}

/** The frame that CV reaches the lens centre, and its profile starts on its way out. */
export function arrival(order: number): number {
	return entry(order) + STREAM.travel;
}

/** Frames the profile column takes to step down for a new row. */
export const PUSH = 10;

/**
 * How many of the first ROOM profile rows have had room made for them, eased: 0 until the first
 * CV reaches the lens, 1 once the column has stepped down for it, ROOM from the second on. The
 * portrait count steps down by this many rows, and the camera rises by half as much.
 * Example: halfway through the first push it is about 0.9 (the ease is fast out).
 */
export function room(frame: number): number {
	return Array.from({ length: ROOM }, (_, order) =>
		progress({ frame, at: arrival(order), frames: PUSH }),
	).reduce((sum, step) => sum + step, 0);
}
