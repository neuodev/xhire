/**
 * The landing page's section-viewed events: each <section id> reported the first time it is seen
 * in a browser session, which keeps what it has seen (browserStorage.sections).
 */
import { track } from "@/analytics/client";
import { browserStorage } from "@/browser/storage";

/** How many steps a section is measured in as it scrolls in, from 0 to 1: 20, so every 5%. */
const STEPS = 20;

/** The ratios a section is measured at: 0, 0.05, 0.1, … 1, the 21 ends of STEPS steps. */
const THRESHOLDS = Array.from({ length: STEPS + 1 }, (_, step) => step / STEPS);

/**
 * Reports section-viewed the first time each <section id> on `page` is seen in this browser
 * session. Seen means half of it is on screen, or, for a section taller than the screen, that it
 * fills half the screen; otherwise a tall section (pricing on a phone) would never count:
 *   a 400px section on an 800px screen: seen once 200px of it show
 *   a 2000px section on an 800px screen: seen once 400px of it show
 * Returns the function that stops watching.
 */
export function watchSections(page: string): () => void {
	const observer = new IntersectionObserver(
		(entries) => {
			for (const entry of entries) {
				const { id } = entry.target;
				const half = Math.min(entry.boundingClientRect.height, innerHeight) / 2;
				const seen = entry.isIntersecting && entry.intersectionRect.height >= half;
				if (!seen || !markSeen(`${page}#${id}`)) continue;
				observer.unobserve(entry.target);
				track("section-viewed", { section: id, page });
			}
		},
		{ threshold: THRESHOLDS },
	);
	for (const section of document.querySelectorAll("section[id]")) observer.observe(section);
	return () => observer.disconnect();
}

/**
 * Marks a section seen in this session, and whether it was new. With the storage off (a private
 * window, blocked site data), nothing is kept, so every page load counts afresh:
 *   "/#hero", seen ["/#video"] → true, now ["/#video", "/#hero"];  "/#video" → false
 */
function markSeen(key: string): boolean {
	const seen = readSeen();
	if (seen.includes(key)) return false;
	browserStorage.sections.write([...seen, key]);
	return true;
}

/** The sections seen this session; none before the first, or with the storage off. */
function readSeen(): string[] {
	const seen = browserStorage.sections.read();
	if (seen === null) return [];
	return seen;
}
