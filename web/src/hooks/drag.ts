"use client";

import { type CSSProperties, type KeyboardEvent, type PointerEvent, useRef, useState } from "react";

/**
 * A spot in the parent's free space, from 0 to 1 on each axis, counted from the top left. The user
 * put it there by hand, so it does not mirror in Arabic.
 */
type Position = { x: number; y: number };

/** A drag in progress: its pointer, where it started, and the free space in pixels. */
type Drag = { id: number; pointer: Position; from: Position; free: Position };

/** How far an arrow key moves, as a share of the free space. */
const STEP = 0.1;

/** Each arrow key's direction. */
const ARROWS: Partial<Record<string, Position>> = {
	ArrowLeft: { x: -1, y: 0 },
	ArrowRight: { x: 1, y: 0 },
	ArrowUp: { x: 0, y: -1 },
	ArrowDown: { x: 0, y: 1 },
};

/** `value` held between 0 and 1. */
function clamp(value: number): number {
	return Math.min(Math.max(value, 0), 1);
}

/** `offset` as a share of `free`, from 0 to 1; 0 when nothing is free. */
function share({ offset, free }: { offset: number; free: number }): number {
	if (free <= 0) return 0;
	return clamp(offset / free);
}

/** Where `element` sits in its parent's free space, and that space in pixels. */
function measure(element: HTMLElement): { at: Position; free: Position } | null {
	const parent = element.parentElement;
	if (!parent) return null;
	const box = element.getBoundingClientRect();
	const area = parent.getBoundingClientRect();
	const free = { x: area.width - box.width, y: area.height - box.height };
	const at = {
		x: share({ offset: box.left - area.left, free: free.x }),
		y: share({ offset: box.top - area.top, free: free.y }),
	};
	return { at, free };
}

/**
 * The style that puts an element at `position`. Example: at x 0.5, a 200px tile in a 600px parent
 * sits 50% of 600 minus 50% of 200 = 200px from the left.
 */
function place({ x, y }: Position): CSSProperties {
	return {
		top: `${y * 100}%`,
		right: "auto",
		bottom: "auto",
		left: `${x * 100}%`,
		translate: `${-x * 100}% ${-y * 100}%`,
	};
}

/**
 * Moves an element around its parent by pointer or arrow keys, one pointer at a time. The spot is
 * kept as a share of the free space, so it holds, in bounds, as the parent resizes. `style` is
 * undefined until the first move, leaving the element where its classes put it.
 */
export function useDrag() {
	const [position, setPosition] = useState<Position | null>(null);
	const drag = useRef<Drag | null>(null);

	function onPointerDown(event: PointerEvent<HTMLElement>) {
		const measured = !drag.current && event.button === 0 && measure(event.currentTarget);
		if (!measured) return;
		event.currentTarget.setPointerCapture(event.pointerId);
		const pointer = { x: event.clientX, y: event.clientY };
		drag.current = { id: event.pointerId, pointer, from: measured.at, free: measured.free };
	}

	function onPointerMove(event: PointerEvent<HTMLElement>) {
		if (drag.current?.id !== event.pointerId) return;
		const { pointer, from, free } = drag.current;
		const dx = event.clientX - pointer.x;
		const dy = event.clientY - pointer.y;
		if (dx === 0 && dy === 0) return;
		setPosition({
			x: share({ offset: from.x * free.x + dx, free: free.x }),
			y: share({ offset: from.y * free.y + dy, free: free.y }),
		});
	}

	function onLostPointerCapture(event: PointerEvent<HTMLElement>) {
		if (drag.current?.id === event.pointerId) drag.current = null;
	}

	function onKeyDown(event: KeyboardEvent<HTMLElement>) {
		const arrow = ARROWS[event.key];
		const measured = arrow && measure(event.currentTarget);
		if (!arrow || !measured) return;
		event.preventDefault();
		const { at } = measured;
		setPosition({ x: clamp(at.x + arrow.x * STEP), y: clamp(at.y + arrow.y * STEP) });
	}

	return {
		moved: position !== null,
		style: position === null ? undefined : place(position),
		handlers: { onPointerDown, onPointerMove, onLostPointerCapture, onKeyDown },
	};
}
