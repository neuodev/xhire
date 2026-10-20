// DESIGN.md's elevated card as a centred dialog over a dimmed page.
export const dialogBackdrop = "fixed inset-0 z-50 bg-black/40";

const popup =
	"fixed inset-x-0 z-50 mx-auto flex w-full flex-col gap-5 rounded-md border border-hairline bg-canvas-elevated p-6 text-ink shadow-[0_2px_2px_rgba(0,0,0,0.04),0_8px_16px_-4px_rgba(0,0,0,0.08)] outline-none";

export const dialogPopup = `${popup} top-[20vh] max-w-md`;

// Wider and taller, scrolling within the page's height: for a form holding a file's worth of text.
export const dialogPopupWide = `${popup} top-[8vh] max-h-[84vh] max-w-2xl overflow-y-auto`;
