/**
 * The look of a toolbar of tabs, as Linear's view tabs (DESIGN.md §2, §4, §6), shared by a job's
 * tabs, an application's, a draft's steps and a list's chips.
 */

/**
 * The toolbar, the tabs and their skeleton alike: across the panel, pinned under the navbar as the
 * page scrolls, its content 24px from the panel's edge as the navbar's and the list's under it. 44px
 * high as the navbar, a 28px tab with 8px above and below; the applicants' group headers stick under
 * it (GroupHeader's `below`), above them. With no line under it, as over an application.
 */
export const OPEN_BAR = "sticky top-11 z-[6] flex h-11 shrink-0 items-center gap-2 bg-panel px-6";

/** The toolbar with its hairline under it, as over a list. */
export const BAR = `${OPEN_BAR} border-b-[0.5px] border-panel-edge`;

/** The row of tabs in the bar, 4px apart as Linear's view tabs. */
export const TABS = "flex items-center gap-1";

/**
 * A tab; links, buttons and their skeleton alike: as tall as an app button, its label inset as
 * one's (28px, 10px), filled while not current (bg-tab), ghost-hover while hovered, and the current
 * one's own fill (tab-active), its label in ink.
 */
export const TAB =
	"flex h-7 items-center gap-2 whitespace-nowrap rounded-pill bg-tab px-2.5 text-button-md text-body transition-colors duration-150 hover:bg-ghost-hover hover:text-ink aria-[current=page]:bg-tab-active aria-[current=page]:text-ink aria-[current=true]:bg-tab-active aria-[current=true]:text-ink aria-selected:bg-tab-active aria-selected:text-ink";
