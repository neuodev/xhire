/**
 * The screencast's props: which OBS take to lay out, in which language, and how its files line
 * up. Studio edits them through the schema; the defaults are the committed sample take.
 *
 * A take is three files OBS records at once, copied into public/screencast/ (kept out of git
 * but for the sample, public/screencast/sample/):
 *   screen-….mov  the whole display at 3456x2234 Retina px, shown whole, silent
 *   cam-….mov     the MacBook camera at 1920x1080, silent
 *   ….mov         OBS's main recording, whose audio is the voice
 */
import { z } from "zod";
import arabicCopy from "@/projects/screencast/assets/ar.json";
import englishCopy from "@/projects/screencast/assets/en.json";
import { MomentSchema } from "@/projects/screencast/focus";
import { type Lang, LangSchema } from "@/projects/screencast/language";

/** Every prop of the screencast and its scenes. */
export const ScreencastPropsSchema = z.strictObject({
	/** The language of the lockup and the text; the layout is the same in both. */
	lang: LangSchema,
	/** The episode's title, in sentence case, shown in the column beside the screen. */
	title: z.string().min(1),
	/** The screen recording: its file in public/screencast/, shown whole. */
	screen: z.strictObject({ file: z.string().min(1) }),
	/** The camera recording: its file in public/screencast/. */
	camera: z.strictObject({ file: z.string().min(1) }),
	/**
	 * The voice: OBS's main recording in public/screencast/, and how many frames it started
	 * before the screen and camera files, which its audio skips to line up with them. OBS's main
	 * recording starts about 2 frames (65 ms) early, and the sample's voice does the same.
	 *   offset 2 → the voice plays from the main recording's frame 2
	 */
	voice: z.strictObject({ file: z.string().min(1), offset: z.int().nonnegative() }),
	/** The person on camera, named under it. */
	presenter: z.strictObject({ name: z.string().min(1) }),
	/**
	 * The stretches where the screen or the camera takes the stage alone, in seconds of the
	 * take (focus.ts).
	 *   [{ from: 2, duration: 4, focus: "screen" }] → full-screen recording from 2.5 s to 5.5 s
	 */
	moments: z.array(MomentSchema),
});

/** The screencast's props, as Studio passes them. */
export type ScreencastProps = z.infer<typeof ScreencastPropsSchema>;

/** The copy each language's defaults take from assets/<lang>.json: the episode's title. */
const CopySchema = z.strictObject({ title: z.string().min(1) });

/** Each language's copy, parsed once on import. */
const COPY_BY_LANG: Record<Lang, z.infer<typeof CopySchema>> = {
	en: CopySchema.parse(englishCopy),
	ar: CopySchema.parse(arabicCopy),
};

/**
 * The sample take in public/screencast/sample/ (its README.md): generated test patterns of a
 * real take's sizes, 13 s long, that flash white on every second as the voice beeps, to check
 * the sync by. One moment of each focus to preview them by.
 *   screen alone 2.5 to 5.5 s;  camera alone 8 to 11 s
 */
const TAKE: Omit<ScreencastProps, "lang" | "title"> = {
	screen: { file: "sample/screen.mp4" },
	camera: { file: "sample/camera.mp4" },
	voice: { file: "sample/voice.m4a", offset: 2 },
	presenter: { name: "Ahmed Ghait" },
	moments: [
		{ from: 2, duration: 4, focus: "screen" },
		{ from: 7.5, duration: 4, focus: "camera" },
	],
};

/** The defaults of each language's compositions: the sample take, with that language's title. */
export const PROPS_BY_LANG: Record<Lang, ScreencastProps> = {
	en: { lang: "en", title: COPY_BY_LANG.en.title, ...TAKE },
	ar: { lang: "ar", title: COPY_BY_LANG.ar.title, ...TAKE },
};
