"use client";

import { Popover } from "@base-ui/react/popover";
import { Info } from "lucide-react";
import type { ReactNode } from "react";

/**
 * A small ⓘ placed beside a label, explaining it in a sentence or two. It opens on hover on
 * a desktop (after a short delay, so passing over it does nothing), on a tap on a phone,
 * where there is no hover, and with Enter or Space from the keyboard. A popover rather than
 * a tooltip for that reason: Base UI's tooltip never opens on touch.
 *
 *   <Hint label="About: Screening interview">A 15-minute live video interview …</Hint>
 *
 * `label` names the button for screen readers; `children` is the explanation; `track` is the
 * id analytics reports opening it under.
 */
export function Hint({
	label,
	track,
	children,
}: {
	label: string;
	track?: string;
	children: ReactNode;
}) {
	return (
		<Popover.Root>
			<Popover.Trigger
				openOnHover
				delay={150}
				aria-label={label}
				data-track={track}
				className="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-mute transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-link"
			>
				<Info className="size-3.5" aria-hidden />
			</Popover.Trigger>
			<Popover.Portal>
				<Popover.Positioner side="top" sideOffset={6} className="z-50">
					<Popover.Popup className="max-w-64 rounded-md border border-hairline bg-canvas-elevated px-3 py-2 text-body-sm text-body shadow-float outline-none">
						{children}
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}
