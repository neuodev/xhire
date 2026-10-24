/** DESIGN.md's elevated card as a centred dialog over a dimmed page: its backdrop. */
export const dialogBackdrop = "fixed inset-0 z-50 bg-black/40";

/** The card every dialog is, centred across the page. */
const popup =
	"fixed inset-x-0 z-50 mx-auto flex w-full flex-col rounded-md border border-hairline bg-canvas-elevated text-ink shadow-[0_2px_2px_rgba(0,0,0,0.04),0_8px_16px_-4px_rgba(0,0,0,0.08)] outline-none";

/** A dialog holding a short form or a question. */
export const dialogPopup = `${popup} top-[20vh] max-w-md gap-5 p-6`;

/** Wider and taller, scrolling within the page's height: for a form holding a file's worth of text. */
export const dialogPopupWide = `${popup} top-[8vh] max-h-[84vh] max-w-2xl gap-5 overflow-y-auto p-6`;

/** Most of the page, for a list beside a preview: its parts lay themselves out and scroll. */
export const dialogPopupLarge = `${popup} top-[6vh] h-[88vh] max-w-5xl overflow-hidden`;
