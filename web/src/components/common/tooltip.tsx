"use client";

import { Tooltip as BaseTooltip } from "@base-ui/react/tooltip";
import type { ReactElement, ReactNode } from "react";

/** How long the pointer rests on the element before its tooltip opens, so passing over does not. */
const OPEN_DELAY_MS = 300;

/**
 * DESIGN.md's floating tooltip, for what an element shows only in part or only as an icon: the
 * whole of a name or value cut with an ellipsis, or what an icon button does. `children` is the
 * one element it is for, which gets its hover and focus handlers (a DOM element, or a component
 * passing its props and ref on to one, as Button does); `content` is what it shows. It opens
 * after a short rest on hover and at once on keyboard focus, never on touch: anything a phone
 * user needs belongs in a Hint (components/common/hint.tsx) or on the page.
 *
 *   <Tooltip content={entry.name}><code className="truncate">{entry.name}</code></Tooltip>
 *   <Tooltip content={label}><Button size="icon" aria-label={label}>…</Button></Tooltip>
 *
 * Long content wraps at any character, so a token or URL with no spaces stays inside it.
 * `onOpen` is told each time it opens, for content loaded only once it is wanted.
 */
export function Tooltip({
	content,
	children,
	onOpen,
}: {
	content: ReactNode;
	children: ReactElement;
	onOpen?(): void;
}) {
	return (
		<BaseTooltip.Root onOpenChange={(open) => open && onOpen?.()}>
			<BaseTooltip.Trigger delay={OPEN_DELAY_MS} render={children} />
			<BaseTooltip.Portal>
				<BaseTooltip.Positioner side="top" sideOffset={6} className="z-50">
					<BaseTooltip.Popup className="max-w-80 rounded-md border border-hairline bg-canvas-elevated px-2.5 py-1.5 text-body-sm text-ink shadow-float wrap-anywhere outline-none">
						{content}
					</BaseTooltip.Popup>
				</BaseTooltip.Positioner>
			</BaseTooltip.Portal>
		</BaseTooltip.Root>
	);
}
