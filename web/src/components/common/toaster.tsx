"use client";

/** Where every page's toasts appear (Toaster), and a toast's action (ToastAction). */
import { CircleAlert, CircleCheck } from "lucide-react";
import { Toaster as Sonner } from "sonner";

/**
 * The corner toasts stack in: DESIGN.md's bottom right, read as the page's bottom end, so it
 * is the bottom left in Arabic.
 *   "ltr" → bottom-right;  "rtl" → bottom-left
 */
const CORNERS = { ltr: "bottom-right", rtl: "bottom-left" } as const;

/**
 * A toast's text read in its own direction, whatever the page's, and aligned to where it starts:
 * an English error in the Arabic page reads left to right from the left, an Arabic title from the
 * right.
 *   "This application has no…" on the Arabic page → left-aligned;  an Arabic title → right-aligned
 */
const OWN_DIRECTION = "[unicode-bidi:plaintext] text-start";

/**
 * Where every page's toasts appear (`toast` from sonner), in DESIGN.md's toast: a raised card
 * with a hairline border and a 12px radius, a 16px status icon (a check, or an alert in the error's
 * colour), then the title, and the body under it in the meta colour, then its action, a link at
 * its end (`action`, a ReactNode, so it carries its own data-track). Sonner keeps its own
 * stacking and motion; `unstyled` drops only its look for ours. Its list sets the system's font
 * (ui-sans-serif, so SF Arabic on a Mac), which `unstyled` keeps: each toast sets ours back
 * (font-sans, Rubik), as every other text on the page is.
 */
export function Toaster({
	dir,
}: {
	/** The page's direction, which picks the corner (CORNERS). */
	dir: "ltr" | "rtl";
}) {
	return (
		<Sonner
			dir={dir}
			position={CORNERS[dir]}
			icons={{
				success: <CircleCheck className="size-4 text-ink" aria-hidden />,
				error: <CircleAlert className="size-4 text-error" aria-hidden />,
			}}
			toastOptions={{
				unstyled: true,
				classNames: {
					toast:
						"flex w-full items-center gap-2 rounded-md font-sans border border-hairline bg-canvas-elevated px-4 py-3 shadow-float",
					content: "flex-1",
					title: `text-label-sm text-ink ${OWN_DIRECTION}`,
					description: `text-body-sm text-mute ${OWN_DIRECTION}`,
				},
			}}
		/>
	);
}

/**
 * A toast's action as a button, styled as its links are (AuthLink, the "Sign in" of a taken
 * email): ink at weight 500, underlined on hover. Try again after a failure is one: it runs
 * `onClick`, or, with `form`, sends that form again by its id.
 */
export function ToastAction({
	track,
	form,
	onClick,
	children,
}: {
	/** The stable id analytics reports a click under, as data-track. */
	track: string;
	/** The id of the form it sends again, as a submit button; none for a plain button. */
	form?: string;
	/** What it does when clicked. */
	onClick?(): void;
	/** Its words: "Try again". */
	children: string;
}) {
	/** A plain button, or, with a form, the button that sends it. */
	const type = form === undefined ? "button" : "submit";
	return (
		<button
			type={type}
			form={form}
			onClick={onClick}
			data-track={track}
			className="shrink-0 cursor-pointer text-menu font-medium text-ink underline-offset-3 hover:underline"
		>
			{children}
		</button>
	);
}
