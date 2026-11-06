"use client";

import { Tooltip as BaseTooltip } from "@base-ui/react/tooltip";
import type { ReactElement, ReactNode } from "react";

/** How long the pointer rests on the element before its tooltip opens, so passing over does not. */
const OPEN_DELAY_MS = 300;

/**
 * Linear's tooltip (DESIGN.md §7): a 28px tall label of 12px text on the popover's fill, edged
 * 0.5px, rounded 8px, over the low shadow; it appears as Linear's popovers do (§5), fading in and
 * growing from 98.3% over 150ms, and goes at once. For what an element shows only in part or only
 * as an icon: the whole of a name or value cut with an ellipsis, what an icon button does, or what
 * an icon says (the call's connection, components/call/connection.tsx). `children` is the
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
					<BaseTooltip.Popup className="max-w-80 origin-(--transform-origin) rounded-[8px] border-[0.5px] border-popover-edge bg-popover px-2 py-1.5 text-meta text-ink shadow-low wrap-anywhere outline-none transition-[opacity,scale] duration-150 ease-out data-ending-style:duration-0 data-starting-style:scale-[0.983] data-starting-style:opacity-0">
						{content}
					</BaseTooltip.Popup>
				</BaseTooltip.Positioner>
			</BaseTooltip.Portal>
		</BaseTooltip.Root>
	);
}
