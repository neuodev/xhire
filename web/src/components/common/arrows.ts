import { type KeyboardEvent, type RefObject, useEffect, useRef } from "react";

/**
 * Moving through a screen with the arrow keys, as a file explorer does: the screen is made of
 * zones, each a list of items along one axis (a side list down, a row of tabs across, a tree
 * down), and the keys move focus within a zone, then on to the zone beside it.
 *
 *   ↑ ↓ in a vertical zone, ← → in a horizontal one   the previous or next item
 *   past either end, or across the zone's axis        the zone named on that side (arrowZone)
 *   Home / End                                        the zone's first or last item
 *
 * A zone is entered at its current item (arrowItem: the one selected), or its first. A zone that
 * follows (`follow`) selects each item it moves to, by clicking it, as a list whose selection
 * shows beside it does. Each zone is one stop for Tab: its current item; the arrows reach the
 * rest.
 *
 * A component with keys of its own (the JSON tree's: dev/json.tsx) handles them first and marks
 * them handled (preventDefault); what it leaves bubbles up to the screen's handler, so its edges
 * lead on to the zones beside it: ↑ on a tree's first row, to the tabs above it. Keys typed into a
 * field, or a player's own, are left to them. The element around the zones takes the handler, its
 * role `application`, as it handles the arrow keys itself (dev/inspector.tsx, Explorer).
 *
 *   <div role="application" onKeyDown={moveByArrows}>
 *     <nav {...arrowZone({ name: "side", axis: "vertical", follow: true, beside: { right: ["content"] } })}>
 *       <button {...arrowItem(selected)} onClick={select}>…</button>
 *     </nav>
 *     <section {...arrowZone({ name: "content", axis: "vertical", beside: { left: ["side"] } })}>…</section>
 *   </div>
 */

/** Where a key moves focus. */
export type Direction = "up" | "down" | "left" | "right";

/** The way a zone's items run: down (a list, a tree) or across (a row of tabs). */
export type Axis = "vertical" | "horizontal";

/** What marks a zone, an item, and a zone's current item. */
const ZONE = "data-arrow-zone";
const ITEM = "data-arrow-item";
const CURRENT = "data-arrow-current";
const OPENS = "data-arrow-opens";

/** Each arrow key's direction. */
const DIRECTIONS: Record<string, Direction> = {
	ArrowUp: "up",
	ArrowDown: "down",
	ArrowLeft: "left",
	ArrowRight: "right",
};

/** The directions that move along each axis: back first, then on. */
const ALONG: Record<Axis, readonly [Direction, Direction]> = {
	vertical: ["up", "down"],
	horizontal: ["left", "right"],
};

/** Where keys belong to what has focus, not to the screen: fields, and players' seeking. */
const OWN_KEYS = "input, textarea, select, audio, video, [contenteditable='true']";

/**
 * A zone's attributes, for its container: its name, its axis, whether its selection follows
 * focus, and the zones beside it, by direction, each a list tried in order (the first with an
 * item shown wins: the tabs when a group is shown, else the content):
 *   arrowZone({ name: "side", axis: "vertical", follow: true, beside: { right: ["tabs", "content"] } })
 */
export function arrowZone({
	name,
	axis,
	follow = false,
	beside = {},
}: {
	name: string;
	axis: Axis;
	follow?: boolean;
	beside?: Partial<Record<Direction, readonly string[]>>;
}): Record<string, string> {
	return {
		[ZONE]: name,
		"data-arrow-axis": axis,
		"data-arrow-follow": String(follow),
		...Object.fromEntries(
			Object.entries(beside).map(([direction, names]) => [
				`data-arrow-${direction}`,
				names.join(" "),
			]),
		),
	};
}

/**
 * An item's attributes: marked for the keys, and, when it is its zone's current one (selected),
 * the zone's one stop for Tab and where the zone is entered. An item that `opens` something when
 * pressed, such as a tab that is a menu, is not pressed as a zone that follows reaches it, which
 * would open its menu at each key: it selects itself as it takes focus instead (onFocus).
 *   arrowItem(selected)                    → pressed as the keys reach it
 *   arrowItem(selected, { opens: true })   → focused only
 */
export function arrowItem(
	current: boolean,
	{ opens = false }: { opens?: boolean } = {},
): Record<string, string | number> {
	return {
		[ITEM]: "",
		[CURRENT]: String(current),
		[OPENS]: String(opens),
		tabIndex: current ? 0 : -1,
	};
}

/**
 * An item that keeps its own stop for Tab, as a tree's rows do (its root's row the one): marked
 * for the keys alone, its zone entered at its first.
 */
export const ARROW_ITEM = { [ITEM]: "" } as const;

/**
 * A ref for the zone that takes focus once it mounts, at its entry (its current item, or its
 * first), so the keys work at once, without a click first:
 *   const side = useArrowEntry<HTMLElement>();
 *   <nav ref={side} {...SIDE_ZONE}>…</nav>   → the side list's selected item has focus
 */
export function useArrowEntry<T extends HTMLElement>(): RefObject<T | null> {
	const zone = useRef<T>(null);
	useEffect(() => {
		if (zone.current === null) return;
		entryIn(zone.current)?.focus();
	}, []);
	return zone;
}

/**
 * The screen's key handler, on the element around its zones: moves focus as the arrows, Home and
 * End say (see the top), and marks the key handled when it does. A key a component already
 * handled, one with a modifier, or one typed into a field or player, is left as it is.
 */
export function moveByArrows(event: KeyboardEvent<HTMLElement>): void {
	if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
		return;
	if (!(event.target instanceof HTMLElement) || event.target.closest(OWN_KEYS) !== null) return;
	const zone = event.target.closest<HTMLElement>(`[${ZONE}]`);
	if (zone === null || !event.currentTarget.contains(zone)) return;
	const target = targetOf({
		screen: event.currentTarget,
		zone,
		from: event.target,
		key: event.key,
	});
	if (target === null) return;
	event.preventDefault();
	move(target);
}

/** Where a key leads: an item to focus, and whether to select it; null where it leads nowhere. */
type Target = { item: HTMLElement; select: boolean };

/**
 * Where the key leads from the element in focus, in its zone: along the zone's axis to the next
 * or previous item, Home and End to its ends, and past its ends or across its axis to the zone
 * beside it.
 */
function targetOf({
	screen,
	zone,
	from,
	key,
}: {
	screen: HTMLElement;
	zone: HTMLElement;
	from: HTMLElement;
	key: string;
}): Target | null {
	const items = itemsOf(zone);
	const follow = zone.dataset.arrowFollow === "true";
	if (key === "Home") return within(items.at(0), follow);
	if (key === "End") return within(items.at(-1), follow);
	const direction = DIRECTIONS[key];
	if (direction === undefined) return null;
	const [back, on] = ALONG[axisOf(zone)];
	const current = from.closest<HTMLElement>(`[${ITEM}]`);
	const at = current === null ? -1 : items.indexOf(current);
	/** Along the axis, the item before or after, while there is one. */
	if (at !== -1 && direction === back && at > 0) return within(items.at(at - 1), follow);
	if (at !== -1 && direction === on && at < items.length - 1)
		return within(items.at(at + 1), follow);
	return besideOf({ screen, zone, direction });
}

/** An item of the zone to move to, selected as it is reached when the zone follows. */
function within(item: HTMLElement | undefined, follow: boolean): Target | null {
	if (item === undefined) return null;
	return { item, select: follow };
}

/**
 * The zone beside this one in the direction, the first of its names with an item shown, entered
 * at its current item, or its first: entering it selects nothing, as its current item already is.
 */
function besideOf({
	screen,
	zone,
	direction,
}: {
	screen: HTMLElement;
	zone: HTMLElement;
	direction: Direction;
}): Target | null {
	const listed = zone.getAttribute(`data-arrow-${direction}`);
	if (listed === null) return null;
	const entries = listed.split(" ").map((name) => entryOf(screen, name));
	const entry = entries.find((item) => item !== null);
	if (entry === undefined || entry === null) return null;
	return { item: entry, select: false };
}

/** Where the zone of this name is entered (entryIn); null with no such zone. */
function entryOf(screen: HTMLElement, name: string): HTMLElement | null {
	const zone = screen.querySelector<HTMLElement>(`[${ZONE}="${name}"]`);
	if (zone === null) return null;
	return entryIn(zone);
}

/** Where a zone is entered: its current item shown, or its first; null with none. */
function entryIn(zone: HTMLElement): HTMLElement | null {
	const items = itemsOf(zone);
	const current = items.find((item) => item.getAttribute(CURRENT) === "true");
	if (current !== undefined) return current;
	const first = items.at(0);
	if (first === undefined) return null;
	return first;
}

/**
 * A zone's items a reader sees, in order: not those of a zone inside it (the tabs inside the
 * content), nor those hidden (a tree's rows inside a closed object).
 */
function itemsOf(zone: HTMLElement): HTMLElement[] {
	return [...zone.querySelectorAll<HTMLElement>(`[${ITEM}]`)].filter(
		(item) => item.closest(`[${ZONE}]`) === zone && item.checkVisibility(),
	);
}

/** A zone's axis, as arrowZone wrote it; vertical for one that does not say. */
function axisOf(zone: HTMLElement): Axis {
	if (zone.dataset.arrowAxis === "horizontal") return "horizontal";
	return "vertical";
}

/**
 * Focuses the item, scrolling only as far as it needs to be seen, and selects it when its zone
 * follows focus, by clicking it, as a click would; an item that opens something only takes focus,
 * selecting itself (arrowItem's `opens`).
 */
function move({ item, select }: Target): void {
	item.focus({ preventScroll: true });
	item.scrollIntoView({ block: "nearest", inline: "nearest" });
	if (select && item.getAttribute(OPENS) !== "true") item.click();
}
