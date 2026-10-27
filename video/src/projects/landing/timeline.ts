/**
 * The landing video's frame and cuts: a screen recording of the landing page
 * (public/landing/screen.mp4), cut into three scenes, in LinkedIn's 4:5 feed shape.
 *
 * The recording was made in Chrome's device mode at 800x1000 pt on a Retina screen and saved
 * at 1600x1938 px and 120 fps. It was imported with ffmpeg: DevTools' resize handle (the
 * bottom 40 px) and its frame's grey edge (2 px each side) cropped off, then scaled to 1080 px
 * wide at 60 fps, the frame rate this film runs at so the scrolling stays smooth. It stays
 * BT.709 like the source, so the page's #f9f9f9 still matches the canvas around it.
 *   1596x1898 → × 1080 / 1596 → 1080x1284
 */

/** Frames per second: 60, so the page scrolls without judder (VIDEO.md's 30 is the default). */
export const FPS = 60;

/** LinkedIn's 4:5 feed video, the shape that fills the most of a phone's feed. */
export const WIDTH = 1080;
export const HEIGHT = 1350;

/** The recording's size in public/landing/screen.mp4, in pixels. */
export const RECORDING = { width: 1080, height: 1284 };

/** The frames the recording's last scene fades in over the one before. */
export const FADE = 12;

/**
 * One scene: where it starts in the film and how long it lasts, and where it starts in the
 * recording and how fast it plays it. All in frames at 60 fps.
 */
type Cut = { from: number; duration: number; trimBefore: number; playbackRate: number };

/**
 * The three scenes, back to back except for the fade into the invite.
 *
 *   scroll  the page from the hero to the booking heading, as recorded
 *           recording 0 to 56.0 s → film 0 to 56.0 s (3360 frames)
 *   slots   the calendar, its time slots and the footer, at 2.5× so they do not drag
 *           recording 56.0 to 66.0 s (600 frames) → 600 / 2.5 = 240 frames, 4 s
 *   invite  the invite-only page, the last thing the recording shows, held 4.5 s; it starts
 *           at frame 3962 (66.03 s), where the recording jumps to it, and fades in over
 *           the slots' last 12 frames instead of cutting
 *           3360 + 240 − 12 = 3588
 */
export const CUTS = {
	scroll: { from: 0, duration: 3360, trimBefore: 0, playbackRate: 1 },
	slots: { from: 3360, duration: 240, trimBefore: 3360, playbackRate: 2.5 },
	invite: { from: 3588, duration: 270, trimBefore: 3962, playbackRate: 1 },
} satisfies Record<string, Cut>;

/** The whole film: 3588 + 270 = 3858 frames, 64.3 s. */
export const DURATION = CUTS.invite.from + CUTS.invite.duration;
