import { createIcon } from "@/shared/icons/icon";

/**
 * The calendar's previous and next arrows, from lucide (ISC). Kept here: only the calendar
 * uses them.
 */
export const LucideChevronLeft = createIcon({
	width: 24,
	height: 24,
	body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m15 18l-6-6l6-6"/>',
});
export const LucideChevronRight = createIcon({
	width: 24,
	height: 24,
	body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m9 18l6-6l-6-6"/>',
});
