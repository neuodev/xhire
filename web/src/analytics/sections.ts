import { safe } from "@xhire/common";
import { z } from "zod";

import { track } from "@/analytics/client";

/** The sections seen this session, as page#id: ["/#hero", "/#video"]. */
const SEEN_KEY = "seen-sections";
const SeenSchema = z.array(z.string());

/** Ratios from 0 to 1 in steps of 5%, so a section is measured often enough as it scrolls in. */
const THRESHOLDS = Array.from({ length: 21 }, (_, step) => step / 20);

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
 * Marks a section seen in this session, and whether it was new. Storage can be off (a private
 * window, blocked site data); then every page load counts afresh.
 */
function markSeen(key: string): boolean {
	const result = safe(() => {
		const stored = sessionStorage.getItem(SEEN_KEY);
		const seen = stored === null ? [] : SeenSchema.parse(JSON.parse(stored));
		if (seen.includes(key)) return false;
		sessionStorage.setItem(SEEN_KEY, JSON.stringify([...seen, key]));
		return true;
	});
	if (result.errored()) return true;
	return result.unwrap();
}
