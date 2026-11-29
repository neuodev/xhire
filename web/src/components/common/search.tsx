"use client";

/** A list's search, as Linear's "Find in view" (FindField), shown by ⌘F. */
import { cva, type VariantProps } from "class-variance-authority";
import { Search } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";

/**
 * A list's search as Linear's "Find in view": hidden until ⌘F (Ctrl+F off a Mac) asks for it, which
 * shows it at the end of the row it sits in (a list's bar of chips, a navbar), focused, its edge in
 * the link blue; it stays while it holds a search. Escape empties and hides it, `onClear` told; a
 * field left empty hides when it loses the focus. Enter runs `onEnter`, for a search the server
 * runs (the companies').
 *
 *   (Production) (Staging) (Local)          ⌘F →          (Production) … [⌕ LIVEKIT_URL    ]
 *
 * While its page is open, ⌘F finds in the list rather than the browser's page. `size` sets its
 * height (input): md, 28px, in a list's bar; sm, 24px, in a navbar, as its buttons are.
 */
export function FindField({
	label,
	placeholder,
	value,
	onValue,
	onEnter,
	onClear,
	size,
}: VariantProps<typeof input> & {
	/** What it searches, for screen readers, as nothing labels it on screen. */
	label: string;
	/** A sample of what is searched: "LIVEKIT_URL". */
	placeholder: string;
	/** The search as typed. */
	value: string;
	/** Told the search as it is typed. */
	onValue(value: string): void;
	/** Runs the search on Enter, for one the server runs; Enter does nothing without it. */
	onEnter?(): void;
	/** Told once Escape empties it. */
	onClear?(): void;
}) {
	/** The input, focused as ⌘F shows it. */
	const field = useRef<HTMLInputElement>(null);
	/** Whether ⌘F asked for it, until it loses the focus or Escape hides it. */
	const [asked, setAsked] = useState(false);
	/** Shown while asked for, or while it holds a search. */
	const open = asked || value !== "";

	/** ⌘F or Ctrl+F shows the field and focuses it, instead of the browser's find. */
	useEffect(() => {
		function onShortcut(event: globalThis.KeyboardEvent) {
			if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== FIND_KEY) return;
			event.preventDefault();
			setAsked(true);
			field.current?.focus();
		}
		window.addEventListener("keydown", onShortcut);
		return () => window.removeEventListener("keydown", onShortcut);
	}, []);

	/** Escape empties and hides it; Enter runs the search, when the server runs it. */
	function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
		if (event.nativeEvent.isComposing) return;
		if (event.key === "Escape") {
			event.preventDefault();
			onValue("");
			setAsked(false);
			onClear?.();
		}
		if (event.key === "Enter" && onEnter !== undefined) {
			event.preventDefault();
			onEnter();
		}
	}

	if (!open) return null;
	return (
		<span className="relative ms-auto w-56 shrink-0">
			<Search
				className="pointer-events-none absolute start-2 top-1/2 size-3.5 -translate-y-1/2 text-mute"
				aria-hidden
			/>
			<input
				ref={field}
				// biome-ignore lint/a11y/noAutofocus: it shows because ⌘F asked to type a search.
				autoFocus
				type="search"
				aria-label={label}
				value={value}
				onChange={(event) => onValue(event.target.value)}
				onKeyDown={onKeyDown}
				onBlur={() => setAsked(false)}
				placeholder={placeholder}
				autoComplete="off"
				spellCheck={false}
				className={input({ size })}
			/>
		</span>
	);
}

/**
 * The field itself, its 14px search icon inset at its start; its height by where it sits:
 *   md: 28px, in a list's bar (its chips, its tabs);  sm: 24px, in a navbar (navbar.tsx)
 */
const input = cva(
	"w-full rounded-sm border border-hairline bg-transparent ps-7 pe-2 text-body-sm text-ink placeholder:text-faint focus:border-link focus:outline-none",
	{
		variants: { size: { md: "h-7", sm: "h-6" } },
		defaultVariants: { size: "md" },
	},
);

/** The key that, with ⌘ or Ctrl, asks for the search: F, as the browser's find. */
const FIND_KEY = "f";
