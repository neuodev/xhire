"use client";

import { CircleCheck } from "lucide-react";
import { Toaster as Sonner } from "sonner";

/**
 * The corner toasts stack in: DESIGN.md's bottom right, read as the page's bottom end, so it
 * is the bottom left in Arabic.
 *   "ltr" → bottom-right;  "rtl" → bottom-left
 */
const CORNERS = { ltr: "bottom-right", rtl: "bottom-left" } as const;

/**
 * Where every page's toasts appear (`toast` from sonner), in DESIGN.md's toast: a raised card
 * with a hairline border and a 12px radius, a 16px status icon, then the title. Sonner keeps
 * its own stacking and motion; `unstyled` drops only its look for ours. Its list sets the
 * system's font (ui-sans-serif, so SF Arabic on a Mac), which `unstyled` keeps: each toast sets
 * ours back (font-sans, Rubik), as every other text on the page is.
 */
export function Toaster({ dir }: { dir: "ltr" | "rtl" }) {
	return (
		<Sonner
			dir={dir}
			position={CORNERS[dir]}
			icons={{ success: <CircleCheck className="size-4 text-ink" aria-hidden /> }}
			toastOptions={{
				unstyled: true,
				classNames: {
					toast:
						"flex w-full items-center gap-2 rounded-md font-sans border border-hairline bg-canvas-elevated px-4 py-3 shadow-float",
					title: "text-label-sm text-ink",
				},
			}}
		/>
	);
}
