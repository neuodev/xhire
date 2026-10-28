"use client";

import { useTranslations } from "next-intl";
import { type ComponentType, type RefObject, useEffect, useRef, useState } from "react";

import { Meter } from "@/components/landing/meter";
import { clamp, crossfade, ease } from "@/components/landing/motion";
import { Apply } from "@/components/landing/scenes/apply";
import { Call } from "@/components/landing/scenes/call";
import { Interview } from "@/components/landing/scenes/interview";
import { Post } from "@/components/landing/scenes/post";
import { JOB_CODE, type SceneProps, useFlow } from "@/components/landing/scenes/scene";
import { Screen } from "@/components/landing/scenes/screen";
import { Shortlist } from "@/components/landing/scenes/shortlist";
import { Task } from "@/components/landing/scenes/task";
import { Open } from "@/components/landing/tags";

/**
 * The stage is drawn at this size, in px, then scaled to the width it is given: the column's,
 * or less on a short screen, so the step's line still fits beside or under it (see Stage).
 */
const BOX = { width: 600, height: 620 };

/**
 * The first step's own play: how long it takes, and how far it goes (the link out on all three
 * channels).
 */
const INTRO = { seconds: 2.4, reach: 0.8 };

/** One scene a step, in the journey's order. */
const SCENES: { id: string; Scene: ComponentType<SceneProps> }[] = [
	{ id: "post", Scene: Post },
	{ id: "apply", Scene: Apply },
	{ id: "screen", Scene: Screen },
	{ id: "call", Scene: Call },
	{ id: "task", Scene: Task },
	{ id: "interview", Scene: Interview },
	{ id: "shortlist", Scene: Shortlist },
];

/**
 * The journey's picture: one scene a step, cross-fading as the story moves on, between the job
 * it is all about (once posted) and the funnel counting down underneath.
 *
 * Its width is the column's, at most BOX's 600px, and short enough for the screen:
 * - Stacked over the step's line (below lg), the stage gets the screen's height less 22rem
 *   (352px): the header (64), the gap under the stage (32), the step's ticks (44), its line
 *   (208), and 4 to spare. Its width keeps BOX's ratio, and never drops under 12rem (192px), so
 *   a phone held sideways still shows it.
 *   900px tall → (900 − 352) × 600 / 620 = 530px wide, 548px tall
 *   500px tall → (500 − 352) × 600 / 620 = 143 → 192px wide
 * - Beside it (lg and up), the stage only shares the screen with the header: 80% of its height.
 *   900px tall → min(600, 720) = 600px wide
 */
export function Stage({ at, time }: { at: number; time: number }) {
	const box = useRef<HTMLDivElement>(null);
	const scale = useFit(box);

	return (
		<div
			ref={box}
			className="relative aspect-[600/620] w-full max-w-[clamp(12rem,calc((100dvh_-_22rem)*600/620),600px)] justify-self-center lg:max-w-[min(600px,80dvh)]"
		>
			<div
				dir="ltr"
				className="absolute top-0 left-0 origin-top-left overflow-hidden rounded-lg border border-hairline bg-canvas-elevated shadow-float"
				style={{ width: BOX.width, height: BOX.height, scale }}
			>
				<div className="absolute inset-0 bg-[radial-gradient(var(--hairline)_1px,transparent_1px)] bg-size-[20px_20px] [mask-image:radial-gradient(70%_60%_at_50%_50%,#000,transparent)]" />
				<Job shown={clamp((at - 0.85) / 0.12)} />
				<div className="absolute top-[70px] left-5 h-[480px] w-[560px] origin-top scale-[0.94]">
					{SCENES.map(({ id, Scene }, index) => (
						<Shot key={id} index={index} at={at} time={time} Scene={Scene} />
					))}
				</div>
				<Meter at={at} />
			</div>
		</div>
	);
}

/** One step's scene, faded in and risen while it is the step showing, gone once it is not. */
function Shot({
	index,
	at,
	time,
	Scene,
}: {
	index: number;
	at: number;
	time: number;
	Scene: ComponentType<SceneProps>;
}) {
	const { shown, rise } = crossfade({ index, at, count: SCENES.length });
	if (shown === 0) return null;

	return (
		<div className="absolute inset-0" style={{ opacity: shown, translate: `0 ${rise * 14}px` }}>
			<Scene p={progress({ index, at, time })} time={time} />
		</div>
	);
}

/**
 * How far a scene has played. Scrolling drives every step, but the first also plays on its own
 * once the stage is in view, up to where the link is shared, so it never opens on an empty stage.
 *   index 2, at 2.4 → 0.4 (scrolled 40% into its step)
 *   index 0, at 0.1, 1.2s in view → max(0.1, 0.8 × ease(1.2 / 2.4)) ≈ max(0.1, 0.8 × 0.95) = 0.76
 */
function progress({ index, at, time }: { index: number; at: number; time: number }): number {
	const scrolled = clamp(at - index);
	if (index > 0) return scrolled;
	return Math.max(scrolled, INTRO.reach * ease(clamp(time / INTRO.seconds)));
}

/** The job the story follows, pinned to the top once its link is out. */
function Job({ shown }: { shown: number }) {
	const t = useTranslations("journey.job");
	const { dir } = useFlow();

	return (
		<div
			dir={dir}
			className="absolute inset-x-4 top-4 z-10 flex h-11 items-center gap-2.5 rounded-md border border-hairline bg-canvas-elevated/90 ps-3.5 pe-2 text-label-sm"
			style={{ opacity: shown, translate: `0 ${(shown - 1) * 8}px` }}
		>
			<span className="size-2 animate-pulse rounded-full bg-link ring-3 ring-link-soft" />
			<b className="font-semibold text-ink">{t("title")}</b>
			<Open />
			<span
				dir="ltr"
				className="ms-auto rounded-pill bg-hairline-soft px-2.5 py-1 font-mono text-body-sm text-body"
			>
				xhire.net/{JOB_CODE}
			</span>
		</div>
	);
}

/**
 * The scale that fits the stage's drawing into its box, kept as the box resizes.
 *   box 530px wide → 530 / 600 = 0.88
 */
function useFit(box: RefObject<HTMLDivElement | null>): number {
	const [scale, setScale] = useState(1);

	useEffect(() => {
		const element = box.current;
		if (!element) return;
		const observer = new ResizeObserver(() => setScale(element.clientWidth / BOX.width));
		observer.observe(element);
		return () => observer.disconnect();
	}, [box]);

	return scale;
}
