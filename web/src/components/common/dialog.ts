/**
 * The classes every dialog is drawn with, as Linear draws its modals (DESIGN.md §7, Overlays):
 * a raised surface edged by a 0.5px line, lifted by the modal shadow, over the page dimmed by a
 * scrim; both fade in, the surface growing from 96% on Linear's 300ms spring (§5), and leave the
 * same way.
 */

/** The dimmed page behind a dialog: the scrim at 95%, fading in and out with it. */
export const dialogBackdrop =
	"fixed inset-0 z-50 bg-scrim opacity-95 transition-opacity duration-300 ease-spring data-starting-style:opacity-0 data-ending-style:opacity-0";

/** The surface every dialog is, centred across the page, 1rem clear of its sides on a phone. */
export const dialogSurface =
	"fixed inset-x-0 z-50 mx-auto flex w-[calc(100%-2rem)] flex-col border-[0.5px] border-modal-edge bg-raised text-ink shadow-modal outline-none transition-[opacity,scale] duration-300 ease-spring data-starting-style:scale-96 data-starting-style:opacity-0 data-ending-style:scale-96 data-ending-style:opacity-0";

/** A dialog asking a question or holding a short form, as Linear's confirm: 480px, 12px corners. */
export const dialogPopup = `${dialogSurface} top-[20vh] max-w-[480px] gap-4 rounded-md p-5`;

/** A short notice: a drawing and two lines, centred in a rounder, narrow card closed by its ×. */
export const dialogPopupNotice = `${dialogSurface} top-[20vh] max-w-[340px] items-center rounded-lg px-6 pt-9 pb-8 text-center`;

/**
 * Wider and taller, scrolling within the page's height, for a form holding a file's worth of
 * text: Linear's modal, 750px with 21px corners.
 */
export const dialogPopupWide = `${dialogSurface} top-[8vh] max-h-[84vh] max-w-[750px] gap-5 overflow-y-auto rounded-[21px] p-6`;

/** Most of the page, for a list beside a preview: its parts lay themselves out and scroll. */
export const dialogPopupLarge = `${dialogSurface} top-[6vh] h-[88vh] max-w-5xl overflow-hidden rounded-[21px]`;
