"use client";

import { useTranslations } from "next-intl";
import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";

import { useDirection } from "@/hooks/direction";
import { clampWidth, PANES, type Pane } from "@/panes/config";
import { keepCookie } from "@/panes/cookie";

/**
 * The edge a pane is resized by, as Linear's sidebar and panels are: an 8px strip along it, on
 * the pane's own side, its hairline lit while hovered or dragged, fading out at both ends as
 * Linear's does (a mask: clear at the top and bottom, solid from 15% to 85% of its height,
 * so on a 900px-tall pane it is solid from 135px to 765px). Dragging it sets the pane's
 * width (its CSS variable on <html>, panes/config.ts) within its bounds, and lifting the pointer
 * keeps it in its cookie; a double-click puts it back to its initial width. It is a splitter
 * (WAI-ARIA's separator) to the keyboard too: focused, ← and → resize it 16px a step. While it
 * drags, <html> carries data-resizing, which stops what animates the pane's width and keeps the
 * page's text from being selected.
 *
 * `edge` is the pane's side it sits on, in the page's direction: the sidebar's end, the agent
 * panel's start. It straddles its parent's edge on that side, 4px either way: the parent is the
 * pane, or a mark where the edge should be (the agent panel's, in the gap before it). Positioned
 * (relative or absolute).
 */
export function ResizeHandle({ pane, edge }: { pane: Pane; edge: "start" | "end" }) {
	const t = useTranslations("resize");
	const { width, resize, save } = usePaneWidth(pane);
	const growth = useGrowth(edge);
	const drag = useRef<{ id: number; x: number; width: number } | null>(null);
	const { min, max, initial } = PANES[pane];

	/** Takes the pointer, from the pane's width now. */
	function onPointerDown(event: PointerEvent<HTMLDivElement>) {
		if (event.button !== 0 || width === null) return;
		event.preventDefault();
		event.currentTarget.setPointerCapture(event.pointerId);
		drag.current = { id: event.pointerId, x: event.clientX, width };
		document.documentElement.dataset.resizing = "";
	}

	/**
	 * Follows the pointer: the pane grows by as far as it moved toward the pane's edge's side.
	 *   the sidebar in Arabic (its end is the left), 260px, the pointer 30px left → 290px
	 */
	function onPointerMove(event: PointerEvent<HTMLDivElement>) {
		if (drag.current?.id !== event.pointerId) return;
		resize(drag.current.width + growth * (event.clientX - drag.current.x));
	}

	/** Lets the pointer go, keeping the width it left. */
	function onLostPointerCapture(event: PointerEvent<HTMLDivElement>) {
		if (drag.current?.id !== event.pointerId) return;
		drag.current = null;
		delete document.documentElement.dataset.resizing;
		save();
	}

	/** ← and → resize it a step (KEY_STEP_PX), the way the pointer would move it. */
	function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
		const arrow = ARROWS[event.key];
		if (arrow === undefined || width === null) return;
		event.preventDefault();
		resize(width + growth * arrow * KEY_STEP_PX);
		save();
	}

	/** Puts it back to its initial width. */
	function onDoubleClick() {
		resize(initial);
		save();
	}

	return (
		// biome-ignore lint/a11y/useSemanticElements: a resizable splitter is a focusable separator; <hr> takes no focus or keys.
		<div
			role="separator"
			aria-orientation="vertical"
			aria-label={t(pane)}
			aria-valuemin={min}
			aria-valuemax={max}
			aria-valuenow={width === null ? undefined : width}
			tabIndex={0}
			data-edge={edge}
			onPointerDown={onPointerDown}
			onPointerMove={onPointerMove}
			onLostPointerCapture={onLostPointerCapture}
			onKeyDown={onKeyDown}
			onDoubleClick={onDoubleClick}
			className="group/resize absolute inset-y-0 z-20 hidden w-2 cursor-col-resize touch-none outline-none data-[edge=end]:-end-1 data-[edge=start]:-start-1 md:block"
		>
			<span className="absolute inset-y-0 start-1/2 w-px bg-transparent transition-colors [mask-image:linear-gradient(to_bottom,transparent,black_15%,black_85%,transparent)] group-hover/resize:bg-hairline group-focus-visible/resize:bg-link group-active/resize:bg-faint" />
		</div>
	);
}

/** How far an arrow key resizes a pane, in pixels. */
const KEY_STEP_PX = 16;

/** Each arrow key's way along the screen: left −1, right +1. */
const ARROWS: Partial<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1 };

/**
 * Which way along the screen grows the pane: +1 when moving right widens it, −1 when moving left
 * does. A pane widens toward the edge its handle sits on, which logical sides flip in Arabic:
 *   end edge, English (end = right) → +1;  end edge, Arabic (end = left) → −1
 *   start edge, English (start = left) → −1;  start edge, Arabic (start = right) → +1
 */
function useGrowth(edge: "start" | "end"): number {
	const toTheRight = (edge === "end") === (useDirection() === "ltr");
	if (toTheRight) return 1;
	return -1;
}

/**
 * A pane's width: as drawn (its CSS variable, read once the page runs; null until then, as the
 * server set it from the cookie), set within its bounds as it resizes, and saved to its cookie.
 */
function usePaneWidth(pane: Pane) {
	const { variable, cookie } = PANES[pane];
	const [width, setWidth] = useState<number | null>(null);

	/** The width last drawn, for save() right after a resize, before the state has it. */
	const latest = useRef<number | null>(null);

	/**
	 * Reads the width the pane is drawn at, from its CSS variable on <html>, which the server set
	 * from the cookie: "260px" → 260. Nothing while it is unset.
	 */
	useEffect(() => {
		const drawn = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(variable));
		if (!Number.isFinite(drawn)) return;
		latest.current = drawn;
		setWidth(drawn);
	}, [variable]);

	/** Draws the pane at `next`, within its bounds. */
	function resize(next: number) {
		const clamped = clampWidth(pane, next);
		document.documentElement.style.setProperty(variable, `${clamped}px`);
		latest.current = clamped;
		setWidth(clamped);
	}

	/** Keeps the width last drawn in its cookie (keepCookie), for the next page. */
	function save() {
		if (latest.current === null) return;
		keepCookie(cookie, String(latest.current));
	}

	return { width, resize, save };
}
