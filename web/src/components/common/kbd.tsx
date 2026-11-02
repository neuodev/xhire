"use client";

import { useSyncExternalStore } from "react";

/**
 * A keyboard shortcut: ⌘ (Ctrl off a Mac) with a letter, and Shift too where the letter alone is
 * the browser's own (⌘N opens a window, and no page can take it), as every shortcut here is.
 *   { letter: "j" } → ⌘J;  { letter: "o", shift: true } → ⌘⇧O
 */
export type Keys = { letter: string; shift?: boolean };

/**
 * A keyboard shortcut as Linear shows one beside an action (DESIGN.md §7, Kbd): each key in a
 * small box, 11px, its edge faint, its text muted. The modifier is the reader's own: ⌘ and ⇧ on a
 * Mac, Ctrl and Shift elsewhere.
 *   { letter: "j" } → [⌘] [J] on a Mac;  [Ctrl] [J] on Windows or Linux
 *   { letter: "o", shift: true } → [⌘] [⇧] [O] on a Mac;  [Ctrl] [Shift] [O] elsewhere
 *
 * The server cannot know the reader's system, so it draws a Mac's, and the page swaps in Ctrl and
 * Shift once it runs off a Mac.
 */
export function Shortcut({ keys }: { keys: Keys }) {
	const names = useSyncExternalStore(never, readerKeys, () => MAC_KEYS);
	return (
		<span className="flex items-center gap-0.5" dir="ltr">
			<Key>{names.modifier}</Key>
			<ShiftKey show={keys.shift === true} name={names.shift} />
			<Key>{keys.letter.toUpperCase()}</Key>
		</span>
	);
}

/** The Shift key's box, for a shortcut that takes it; nothing for one that does not. */
function ShiftKey({ show, name }: { show: boolean; name: string }) {
	if (!show) return null;
	return <Key>{name}</Key>;
}

/**
 * What a tooltip says of an action with a shortcut: its name, then its keys.
 *   <ShortcutHint label="Agent" keys={{ letter: "j" }} /> → Agent [⌘] [J]
 */
export function ShortcutHint({ label, keys }: { label: string; keys: Keys }) {
	return (
		<span className="flex items-center gap-2">
			{label}
			<Shortcut keys={keys} />
		</span>
	);
}

/** The modifier keys' names on a reader's system. */
type KeyNames = { modifier: string; shift: string };

/** The modifier keys on a Mac. */
const MAC_KEYS: KeyNames = { modifier: "⌘", shift: "⇧" };

/** The modifier keys off a Mac. */
const OTHER_KEYS: KeyNames = { modifier: "Ctrl", shift: "Shift" };

/** The modifier keys of the reader's system, by their browser's user agent. */
function readerKeys(): KeyNames {
	if (navigator.userAgent.includes("Mac")) return MAC_KEYS;
	return OTHER_KEYS;
}

/** Subscribes to nothing: the reader's system does not change while the page is open. */
function never(): () => void {
	return () => {};
}

/** One key, in its box: 4px corners, its text 11px (text-kbd). */
export function Key({ children }: { children: string }) {
	return (
		<kbd className="flex h-4 min-w-4 items-center justify-center rounded-[4px] border border-hairline px-1 font-sans text-kbd text-mute">
			{children}
		</kbd>
	);
}

/** What isShortcut reads of a keydown, the DOM's or React's alike. */
type PressedKeys = Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "shiftKey">;

/**
 * Whether a keydown is the shortcut: ⌘ or Ctrl with its letter, with Shift exactly when it takes
 * it, so ⌘J and ⌘⇧J are told apart.
 *   { letter: "j" }: ⌘J or Ctrl+J → true;  ⌘⇧J → false;  J alone → false
 *   { letter: "o", shift: true }: ⌘⇧O or Ctrl+Shift+O → true;  ⌘O → false
 */
export function isShortcut(event: PressedKeys, keys: Keys): boolean {
	const modified = event.metaKey || event.ctrlKey;
	const shifted = event.shiftKey === (keys.shift === true);
	return modified && shifted && event.key.toLowerCase() === keys.letter;
}

/**
 * The shortcut as aria-keyshortcuts names it, for screen readers, on a Mac and off one.
 *   { letter: "o", shift: true } → "Meta+Shift+O Control+Shift+O"
 */
export function ariaShortcut(keys: Keys): string {
	const shift = keys.shift === true ? "Shift+" : "";
	const letter = keys.letter.toUpperCase();
	return `Meta+${shift}${letter} Control+${shift}${letter}`;
}
