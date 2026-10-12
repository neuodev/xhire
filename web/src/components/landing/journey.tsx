"use client";

import { useTranslations } from "next-intl";
import { type RefObject, useRef } from "react";

import { Heading } from "@/components/landing/heading";
import { clamp, crossfade } from "@/components/landing/motion";
import { Stage } from "@/components/landing/stage";
import { useClock } from "@/hooks/clock";
import { useScrollProgress } from "@/hooks/scroll";
import { useVisible } from "@/hooks/visible";

const STEPS = ["post", "apply", "screen", "call", "task", "interview", "shortlist"] as const;
type Step = (typeof STEPS)[number];

/**
 * How a job goes from its link to an offer, told by scrolling: the stage stays pinned while
 * each screen of scroll plays one step, its line beside it. It only runs while on screen.
 */
export function Journey() {
	const t = useTranslations("journey");
	const track = useRef<HTMLDivElement>(null);
	const visible = useVisible(track);
	// Without motion, the clock rests past the first step's own play, so it shows complete.
	const time = useClock({ running: visible, still: 3 });
	const at = useScrollProgress(track) * (STEPS.length - 0.001);

	return (
		<section id="how" aria-label={t("title")} className="scroll-mt-16">
			<Heading eyebrow={t("eyebrow")} title={t("title")} description={t("description")} />
			<div ref={track} className="relative h-[750vh]">
				<div className="sticky top-0 mx-auto grid h-dvh max-w-6xl content-center items-center gap-8 px-6 lg:grid-cols-[1fr_600px] lg:gap-18">
					<Story at={at} track={track} />
					<Stage at={at} time={time} />
				</div>
			</div>
		</section>
	);
}

/** The steps' rail, which jumps to a step, over the line of the step showing. */
function Story({ at, track }: { at: number; track: RefObject<HTMLDivElement | null> }) {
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
