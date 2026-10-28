"use client";

import { useTranslations } from "next-intl";
import { type RefObject, useRef } from "react";

import { Heading } from "@/components/landing/heading";
import { clamp, crossfade } from "@/components/landing/motion";
import { Stage } from "@/components/landing/stage";
import { useClock } from "@/hooks/clock";
import { useScrollProgress } from "@/hooks/scroll";
import { useVisible } from "@/hooks/visible";

/** The journey's steps, in order, from the job's link to the shortlist. */
const STEPS = ["post", "apply", "screen", "call", "task", "interview", "shortlist"] as const;

/** One step of the journey. */
type Step = (typeof STEPS)[number];

/**
 * How a job goes from its link to an offer, told by scrolling: the stage stays pinned while
 * each screen of scroll plays one step, its line beside it (under it, below lg). It only runs
 * while on screen. The pinned screen is padded by the sticky header's height (pt-16, 64px), so
 * the stage and the line centre in what the header leaves visible instead of under it.
 */
export function Journey() {
	const t = useTranslations("journey");
	const track = useRef<HTMLDivElement>(null);
	const visible = useVisible(track);
	// Without motion, the clock rests past the first step's own play, so it shows complete.
	const time = useClock({ running: visible, still: 3 });

	/**
	 * Which step is showing, and how far into it: the scroll's progress over the steps, kept just
	 * under 7 so the end of the scroll is the last step, not one past it.
	 *   progress 0.5 → 0.5 × 6.999 = 3.5 (halfway through "call")
	 *   progress 1   → 6.999 ("shortlist", complete)
	 */
	const at = useScrollProgress(track) * (STEPS.length - 0.001);

	return (
		<section id="how" aria-label={t("title")} className="scroll-mt-16">
			<Heading eyebrow={t("eyebrow")} title={t("title")} description={t("description")} />
			<div ref={track} className="relative h-[750vh]">
				<div className="sticky top-0 mx-auto grid h-dvh max-w-6xl content-center items-center gap-8 px-6 pt-16 lg:grid-cols-[1fr_600px] lg:gap-18">
					<Story at={at} track={track} />
					<Stage at={at} time={time} />
				</div>
			</div>
		</section>
	);
}

/** The steps' rail, which jumps to a step, over the line of the step showing. */
function Story({ at, track }: { at: number; track: RefObject<HTMLDivElement | null> }) {
	/**
	 * Scrolls to a step, a little past its start (55% in) so its scene has begun.
	 *   track 7500px tall, screen 1000px, step 2 → top + (2.55 / 7) × 6500 = top + 2368px
	 */
	function jump(index: number) {
		const element = track.current;
		if (!element) return;
		const top = element.getBoundingClientRect().top + scrollY;
		const travel = element.offsetHeight - innerHeight;
		scrollTo({ top: top + ((index + 0.55) / STEPS.length) * travel, behavior: "smooth" });
	}

	return (
		<div className="order-last lg:order-none">
			<div className="mb-6 flex gap-1.5">
				{STEPS.map((step, index) => (
					<Tick key={step} index={index} at={at} onJump={jump} />
				))}
			</div>
			<div className="relative h-52 lg:h-72">
				{STEPS.map((step, index) => (
					<Chapter key={step} step={step} index={index} at={at} />
				))}
			</div>
		</div>
	);
}

/**
 * One step's tick on the rail, filling from the start as its step plays, and jumping to it when
 * clicked.
 *   index 3, at 3.5 → half full;  at 5 → full;  at 2 → empty
 */
function Tick({ index, at, onJump }: { index: number; at: number; onJump(index: number): void }) {
	const t = useTranslations("journey");

	return (
		<button
			type="button"
			onClick={() => onJump(index)}
			aria-label={t("step", { number: index + 1 })}
			data-track={`step-${index + 1}`}
			className="py-2"
		>
			<span className="block h-1 w-8 overflow-hidden rounded-full bg-hairline">
				<span
					className="block h-full origin-left bg-ink rtl:origin-right"
					style={{ scale: `${clamp(at - index)} 1` }}
				/>
			</span>
		</button>
	);
}

/**
 * One step's line, its number over its title and what it does, cross-fading in while it is the
 * step showing; hidden from screen readers once mostly faded.
 */
function Chapter({ step, index, at }: { step: Step; index: number; at: number }) {
	const t = useTranslations("journey.steps");
	const { shown, rise } = crossfade({ index, at, count: STEPS.length });

	return (
		<div
			aria-hidden={shown < 0.5}
			className="absolute inset-0 flex flex-col justify-center"
			style={{ opacity: shown, translate: `0 ${rise * 20}px` }}
		>
			<span className="font-mono text-body-md text-mute">0{index + 1}</span>
			<h3 className="mt-2.5 text-heading-lg text-ink lg:text-4xl lg:leading-tight">
				{t(`${step}.title`)}
			</h3>
			<p className="mt-4 max-w-md text-body-lg text-body lg:text-[17px]">{t(`${step}.body`)}</p>
		</div>
	);
}
