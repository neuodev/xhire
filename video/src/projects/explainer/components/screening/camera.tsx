import type { ReactNode } from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { progress } from "@/projects/explainer/components/motion";
import { appear, room } from "@/projects/explainer/components/screening/beats";
import {
	NODE,
	REACH,
	ROOM,
	SOURCES,
	useLayout,
} from "@/projects/explainer/components/screening/layout";
import { SETTLE } from "@/projects/explainer/components/screening/sources";

type Layout = ReturnType<typeof useLayout>;

/**
 * Keeps the portrait stack centred on y 750 while it grows at both ends. layout.ts places it
 * whole: the sources' arc on top, then the lens, two profile rows and the count. Until those
 * come in, part of that height is missing:
 *   below, the count sits `counter.step` higher for each of the first ROOM rows not yet in;
 *   above, the stack's top is the ring until the sources rise over it (LinkedIn's node 152
 *   higher, the side ones 49).
 * The scene moves by half the difference so the middle of what shows stays put.
 * Example: before any row or source, 256 missing below and 152 above: (256 - 152) / 2 = 52
 * lower. Rows in, no source yet: (0 - 152) / 2 = 76 higher. Everything in: 0.
 * Landscape keeps its fixed framing.
 */
export function Camera({ children }: { children: ReactNode }) {
	const frame = useCurrentFrame();
	const layout = useLayout();
	if (!layout.camera) return children;

	const below = (ROOM - room(frame)) * layout.counter.step;
	const above = rise(layout) - risen({ frame, layout });

	return (
		<AbsoluteFill style={{ translate: `0 ${(below - above) / 2}px` }}>{children}</AbsoluteFill>
	);
}

/**
 * How far source `node` reaches above the ring's top, 0 if it stays below it.
 * Example: in portrait LinkedIn's node top is 336 - 48 = 288, the ring's 606 - 166 = 440: 152.
 */
function over({ layout, source }: { layout: Layout; source: (typeof SOURCES)[number] }): number {
	const top = layout.nodes[source].y - NODE.size / 2;
	return Math.max(0, layout.lens.y - REACH - top);
}

/** How far the whole arc reaches above the ring. */
function rise(layout: Layout): number {
	return Math.max(...SOURCES.map((source) => over({ layout, source })));
}

/** How far the arc reaches above the ring so far: each node's reach as it settles in. */
function risen({ frame, layout }: { frame: number; layout: Layout }): number {
	return Math.max(
		...SOURCES.map(
			(source) =>
				over({ layout, source }) * progress({ frame, at: appear[source], frames: SETTLE }),
		),
	);
}
