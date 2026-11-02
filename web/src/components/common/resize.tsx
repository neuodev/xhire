"use client";

import { useTranslations } from "next-intl";
import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";

import { useDirection } from "@/hooks/direction";
import { clampSize, PANES, type Pane } from "@/panes/config";
import { keepCookie } from "@/panes/cookie";

/** The pane's side its handle sits on: start or end for a width, top for a height. */
type Edge = "start" | "end" | "top";

/** Each edge's 8px strip, straddling its parent's edge 4px either way. */
const STRIPS: Record<Edge, string> = {
	start: "inset-y-0 -start-1 w-2 cursor-col-resize",
	end: "inset-y-0 -end-1 w-2 cursor-col-resize",
	top: "inset-x-0 -top-1 h-2 cursor-row-resize",
};

/**
 * The hairline down the middle of each axis's strip, fading out at both ends (a mask: clear at
 * either end, solid from 15% to 85%, so on a 900px-tall pane it is solid from 135px to 765px).
 */
const LINES = {
	x: "inset-y-0 start-1/2 w-px [mask-image:linear-gradient(to_bottom,transparent,black_15%,black_85%,transparent)]",
	y: "inset-x-0 top-1/2 h-px [mask-image:linear-gradient(to_right,transparent,black_15%,black_85%,transparent)]",
};

/**
 * The edge a pane is resized by, as Linear's sidebar and panels are: an 8px strip along it, its
 * hairline lit while hovered or dragged. Dragging it sets the pane's size (its CSS variable on
 * <html>, panes/config.ts) within its bounds, and lifting the pointer keeps it in its cookie; a
 * double-click puts it back to its initial size. It is a splitter (WAI-ARIA's separator) to the
 * keyboard too: focused, the arrows along its axis resize it 16px a step. While it drags, <html>
 * carries data-resizing (the axis), which stops what animates the pane's size and keeps the
 * page's text from being selected.
 *
 * `edge` is the pane's side it sits on, in the page's direction: the sidebar's end, the agent
 * panel's start, the call's top. It straddles its parent's edge on that side, 4px either way: the
 * parent is the pane, or a mark where the edge should be (in the gap before it). Positioned
 * (relative or absolute).
 */
export function ResizeHandle({ pane, edge }: { pane: Pane; edge: Edge }) {
	const t = useTranslations("resize");
	const { size, resize, save } = usePaneSize(pane);
	const growth = useGrowth(edge);
	const drag = useRef<{ id: number; at: number; size: number } | null>(null);
	const { axis, min, max, initial } = PANES[pane];

	/** Where the pointer is along the axis: x across the screen, y down it. */
	function position(event: PointerEvent<HTMLDivElement>): number {
		if (axis === "x") return event.clientX;
		return event.clientY;
	}

	/** Takes the pointer, from the pane's size now. */
	function onPointerDown(event: PointerEvent<HTMLDivElement>) {
		if (event.button !== 0 || size === null) return;
		event.preventDefault();
		event.currentTarget.setPointerCapture(event.pointerId);
		drag.current = { id: event.pointerId, at: position(event), size };
		document.documentElement.dataset.resizing = axis;
	}

	/**
	 * Follows the pointer: the pane grows by as far as it moved toward the pane's edge's side.
	 *   the sidebar in Arabic (its end is the left), 260px, the pointer 30px left → 290px
	 *   the call, 224px, the pointer 40px up → 264px
	 */
	function onPointerMove(event: PointerEvent<HTMLDivElement>) {
		if (drag.current?.id !== event.pointerId) return;
		resize(drag.current.size + growth * (position(event) - drag.current.at));
	}

	/** Lets the pointer go, keeping the size it left. */
	function onLostPointerCapture(event: PointerEvent<HTMLDivElement>) {
		if (drag.current?.id !== event.pointerId) return;
		drag.current = null;
		delete document.documentElement.dataset.resizing;
		save();
	}

	/** The arrows along the axis resize it a step (KEY_STEP_PX), the way the pointer would move it. */
	function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
		const arrow = ARROWS[axis][event.key];
		if (arrow === undefined || size === null) return;
		event.preventDefault();
		resize(size + growth * arrow * KEY_STEP_PX);
		save();
	}

	/** Puts it back to its initial size. */
	function onDoubleClick() {
		resize(initial);
		save();
	}

	return (
		// biome-ignore lint/a11y/useSemanticElements: a resizable splitter is a focusable separator; <hr> takes no focus or keys.
		<div
			role="separator"
			aria-orientation={axis === "x" ? "vertical" : "horizontal"}
			aria-label={t(pane)}
			aria-valuemin={min}
			aria-valuemax={max}
			aria-valuenow={size === null ? undefined : size}
			tabIndex={0}
			onPointerDown={onPointerDown}
			onPointerMove={onPointerMove}
			onLostPointerCapture={onLostPointerCapture}
			onKeyDown={onKeyDown}
			onDoubleClick={onDoubleClick}
			className={`group/resize absolute z-20 hidden touch-none outline-none md:block ${STRIPS[edge]}`}
		>
			<span
				className={`absolute bg-transparent transition-colors group-hover/resize:bg-hairline group-focus-visible/resize:bg-link group-active/resize:bg-faint ${LINES[axis]}`}
			/>
		</div>
	);
}

/** How far an arrow key resizes a pane, in pixels. */
const KEY_STEP_PX = 16;

/** Each arrow key's way along the screen, by axis: left and up −1, right and down +1. */
const ARROWS: Record<"x" | "y", Partial<Record<string, number>>> = {
	x: { ArrowLeft: -1, ArrowRight: 1 },
	y: { ArrowUp: -1, ArrowDown: 1 },
};

/**
 * Which way along the screen grows the pane: +1 when moving right (or down) grows it, −1 when
 * moving left (or up) does. A pane grows toward the edge its handle sits on, which logical sides
 * flip in Arabic:
 *   end edge, English (end = right) → +1;  end edge, Arabic (end = left) → −1
 *   start edge, English (start = left) → −1;  start edge, Arabic (start = right) → +1
 *   top edge → −1
 */
function useGrowth(edge: Edge): number {
	const ltr = useDirection() === "ltr";
	if (edge === "top") return -1;
	if ((edge === "end") === ltr) return 1;
	return -1;
}

/**
 * A pane's size: as drawn (its CSS variable, read once the page runs; null until then, as the
 * server set it from the cookie), set within its bounds as it resizes, and saved to its cookie.
 */
function usePaneSize(pane: Pane) {
	const { variable, cookie } = PANES[pane];
	const [size, setSize] = useState<number | null>(null);

	/** The size last drawn, for save() right after a resize, before the state has it. */
	const latest = useRef<number | null>(null);

	/**
	 * Reads the size the pane is drawn at, from its CSS variable on <html>, which the server set
	 * from the cookie: "260px" → 260. Nothing while it is unset.
	 */
	useEffect(() => {
		const drawn = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(variable));
		if (!Number.isFinite(drawn)) return;
		latest.current = drawn;
		setSize(drawn);
	}, [variable]);

	/** Draws the pane at `next`, within its bounds. */
	function resize(next: number) {
		const clamped = clampSize(pane, next);
		document.documentElement.style.setProperty(variable, `${clamped}px`);
		latest.current = clamped;
		setSize(clamped);
	}

	/** Keeps the size last drawn in its cookie (keepCookie), for the next page. */
	function save() {
		if (latest.current === null) return;
		keepCookie(cookie, String(latest.current));
	}

	return { size, resize, save };
}
