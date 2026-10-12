import { track } from "@/analytics/client";
import { pageOf } from "@/analytics/page";

const CLICKABLE = "button, a[href], [role='button']";

/** The parts of a page a click is reported in: a section with an id, or a landmark. */
const SECTION = "section[id], header, footer, aside, nav, main, [role='dialog']";

/**
 * Reports every click on a button or link as button-clicked, from one listener on the document.
 * It listens while capturing, so a handler that stops the click's propagation still counts it.
 * Returns the function that stops listening.
 */
export function watchClicks(): () => void {
	const report = (event: MouseEvent) => {
		const element = event.target instanceof Element && event.target.closest(CLICKABLE);
		if (!(element instanceof HTMLElement)) return;
		track("button-clicked", {
			...labelOf(element),
			section: sectionOf(element),
			page: pageOf(location.pathname),
		});
	};
	document.addEventListener("click", report, { capture: true });
	return () => document.removeEventListener("click", report, { capture: true });
}

/**
 * The element's data-track id. Without one, public content (data-public) falls back to its
 * accessible name, and anything else to "unlabelled": dashboard text can be a candidate's name.
 *   <button data-track="join-waitlist">انضم</button>   → join-waitlist
 *   <a aria-label="Home" data-public> on the landing    → Home, labelled: false
 *   <button>Sara Ali</button> in the dashboard          → unlabelled, labelled: false
 */
function labelOf(element: HTMLElement): { label: string; labelled: boolean } {
	const id = element.dataset.track;
	if (id) return { label: id, labelled: true };
	if (process.env.NODE_ENV === "development") console.warn("no data-track on", element);
	if (!element.closest("[data-public]")) return { label: "unlabelled", labelled: false };
	const name = element.getAttribute("aria-label") ?? element.textContent;
	return { label: name.trim().slice(0, 80), labelled: false };
}

/** <section id="pricing"> → pricing; the sidebar's <aside> → aside; a dialog → dialog. */
function sectionOf(element: HTMLElement): string {
	const part = element.closest(SECTION);
	if (part === null) return "page";
	if (part.matches("section[id]")) return part.id;
	if (part.matches("[role='dialog']")) return "dialog";
	return part.localName;
}
