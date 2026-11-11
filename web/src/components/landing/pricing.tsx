"use client";

import { GrainGradient } from "@paper-design/shaders-react";
import { type Egp, route } from "@xhire/common";
import { cva, cx } from "class-variance-authority";
import { useTranslations } from "next-intl";
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";

import { ButtonLink } from "@/components/common/button";
import { Hint } from "@/components/common/hint";
import { Slider } from "@/components/common/slider";
import { Stepper } from "@/components/common/stepper";
import { Heading } from "@/components/landing/heading";
import {
	amount,
	type Counts,
	countStagePrice,
	FINAL,
	formatPounds,
	limits,
	PRICE,
	STAGES,
	START,
	type Stage,
	settle,
	totalPrice,
} from "@/components/landing/prices";
import {
	createRiver,
	GATE_BY_STAGE,
	measureReveal,
	RIVER_BY_SCHEME,
	RIVER_HEIGHT,
	type WaterColors,
} from "@/components/landing/river";
import { useClock } from "@/hooks/clock";
import { useDirection } from "@/hooks/direction";
import { useScheme } from "@/hooks/scheme";
import { useVisible } from "@/hooks/visible";

/** Sets one stage's count, the others settling to fit it. */
type Change = (stage: Stage, value: number) => void;

/**
 * What a job costs, told with the video's river, on one screen: the visitor sets how many
 * candidates reach each stage, watches the river take that shape, and reads the price beside it.
 */
export function Pricing() {
	const t = useTranslations("pricing");
	const [counts, setCounts] = useState(START);

	/** A stage's new count, with every stage after it cut down to fit (see settle). */
	const change: Change = (stage, value) =>
		setCounts((current) => settle({ ...current, [stage]: value }));

	return (
		<section
			id="pricing"
			className="scroll-mt-16 flex min-h-dvh flex-col justify-center gap-10 px-6 py-10"
		>
			<Heading eyebrow={t("eyebrow")} title={t("title")} description={t("description")} />
			<div className="mx-auto grid w-full max-w-6xl gap-6 rounded-lg border border-hairline bg-canvas-elevated p-5 shadow-float sm:p-6 lg:grid-cols-[1fr_340px] lg:gap-8">
				<div className="flex min-w-0 flex-col gap-5">
					<River counts={counts} />
					<div className="grid gap-x-10 gap-y-4 sm:grid-cols-2">
						{STAGES.map((stage) => (
							<Control key={stage} stage={stage} counts={counts} onChange={change} />
						))}
					</div>
				</div>
				<Total counts={counts} />
			</div>
		</section>
	);
}

/**
 * The river under its counts, each over its own gate. It draws itself in the first time it is
 * seen and flows only while on screen.
 *
 * Two layers: the water, Paper Shaders' grain gradient in waves of blue (Water), and over it the
 * canvas (river.ts), which paints the card's colour all around the river, so the waves show in
 * the river alone, and draws its banks, the candidates and the final list. Both take their
 * colours from the scheme (RIVER_BY_SCHEME), as neither reads CSS tokens.
 */
export function River({ counts }: { counts: Counts }) {
	const box = useRef<HTMLDivElement>(null);
	const canvas = useRef<HTMLCanvasElement>(null);
	const visible = useVisible(box);
	const time = useClock({ running: visible, still: 12 });
	const width = useCanvasWidth(canvas);
	const colors = RIVER_BY_SCHEME[useScheme()];
	const rtl = useDirection() === "rtl";
	const [draw] = useState(createRiver);

	/** Redraws the river on every tick, resize, theme or count change, once it can be drawn. */
	useEffect(() => {
		const context = canvas.current?.getContext("2d");
		if (!context || width === 0) return;
		draw({ context, width, time, counts, rtl, palette: colors.palette });
	}, [draw, time, counts, width, rtl, colors]);

	return (
		<div ref={box}>
			<div className="relative hidden h-14 sm:block">
				{STAGES.map((stage) => (
					<Gate
						key={stage}
						stage={stage}
						shown={measureReveal({ time, share: GATE_BY_STAGE[stage] })}
					>
						<Count stage={stage} value={counts[stage]} />
					</Gate>
				))}
			</div>
			<div className="relative">
				<Water colors={colors.water} flowing={visible} />
				<canvas ref={canvas} className="relative block w-full" style={{ height: RIVER_HEIGHT }} />
			</div>
		</div>
	);
}

/** How fast the water's waves move, in the shader's own units: a slow drift, under the dots. */
const WAVE_SPEED = 0.6;

/**
 * The water: grain gradient waves from deep blue through to the link's, falling away to the card
 * between them, grainy as print. Laid under the river's canvas, which shows it in the river
 * alone, and mirrored for Arabic, so it flows toward the final list as the dots do. It moves only
 * while on screen, as the canvas does.
 */
function Water({ colors, flowing }: { colors: WaterColors; flowing: boolean }) {
	const speed = flowing ? WAVE_SPEED : 0;
	return (
		<div className="absolute inset-0 rtl:-scale-x-100">
			<GrainGradient
				className="absolute inset-0"
				colorBack={colors.card}
				colors={[colors.deep, colors.glow, colors.link]}
				shape="wave"
				softness={0.7}
				intensity={0.25}
				noise={0.2}
				speed={speed}
			/>
		</div>
	);
}

/** A column centred on a stage's gate, fading in as the river reaches it. */
function Gate({ stage, shown, children }: { stage: Stage; shown: number; children: ReactNode }) {
	return (
		<div
			className="absolute top-0 flex w-0 justify-center"
			style={{
				insetInlineStart: `${GATE_BY_STAGE[stage] * 100}%`,
				opacity: shown,
				translate: `0 ${(1 - shown) * 8}px`,
			}}
		>
			<div className="w-32 shrink-0 text-center">{children}</div>
		</div>
	);
}

/** A stage's count, in the link's blue for the final list's (FINAL), its slider blue too. */
const countLook = cva("block font-mono text-2xl leading-tight font-medium", {
	variants: { final: { true: "text-link", false: "text-ink" } },
});

/** How many candidates reach a stage, over its name; the final list's in blue. */
function Count({ stage, value }: { stage: Stage; value: number }) {
	const t = useTranslations("pricing.stages");
	return (
		<>
			<b className={countLook({ final: stage === FINAL })}>{amount.format(value)}</b>
			<span className="text-body-sm text-mute">{t(`${stage}.count`)}</span>
		</>
	);
}

/**
 * A stage's control: its name, with a hint on what happens at the stage, and its price per
 * candidate; its exact count to type or step; and a slider for the big moves.
 */
function Control({ stage, counts, onChange }: { stage: Stage; counts: Counts; onChange: Change }) {
	const t = useTranslations("pricing");

	/**
	 * Its bounds, steps of 10 applicants or 1 candidate at the later stages, and its slider in
	 * blue for the final list's.
	 */
	const { min, max } = limits(counts)[stage];
	const label = t(`stages.${stage}.control`);
	const step = stage === "applied" ? 10 : 1;
	const tone = stage === FINAL ? "link" : "ink";
	const set = (value: number) => onChange(stage, value);

	return (
		<div className="flex flex-col gap-1">
			<div className="flex items-center justify-between gap-3">
				<span className="flex min-w-0 flex-col">
					<span className="flex items-center gap-1">
						<span className="text-label-sm text-ink">{label}</span>
						<Hint label={t("about", { stage: label })} track={`about-${stage}`}>
							{t(`stages.${stage}.about`)}
						</Hint>
					</span>
					<span className="text-body-sm text-mute">
						<Price stage={stage} />
					</span>
				</span>
				<Stepper
					id={stage}
					label={label}
					value={counts[stage]}
					min={min}
					max={max}
					step={step}
					onChange={set}
				/>
			</div>
			<Slider
				label={label}
				value={counts[stage]}
				min={min}
				max={max}
				step={step}
				tone={tone}
				onChange={set}
			/>
		</div>
	);
}

/** A stage's price per candidate: "20 EGP per candidate". */
function Price({ stage }: { stage: Stage }) {
	const t = useTranslations("pricing");
	return t("each", { price: formatPounds(PRICE[stage].units) });
}

/** The price, the first thing read, then the bill behind it and the way in. */
function Total({ counts }: { counts: Counts }) {
	const t = useTranslations();

	return (
		<aside className="flex flex-col border-t border-hairline pt-6 lg:border-t-0 lg:border-s lg:ps-8 lg:pt-0">
			<p className="text-body-md text-body">{t("pricing.total")}</p>
			<Money value={totalPrice(counts)} large />
			<Bill counts={counts} />
			<ButtonLink href={route("waitlist")} size="lg" className="mt-5 w-full" track="join-waitlist">
				{t("home.cta")}
			</ButtonLink>
		</aside>
	);
}

/** Each stage's line, the technical interview's last. */
function Bill({ counts }: { counts: Counts }) {
	return (
		<table className="mt-4 w-full border-t border-hairline text-body-sm">
			<tbody>
				{STAGES.map((stage) => (
					<Line key={stage} stage={stage} count={counts[stage]} />
				))}
			</tbody>
		</table>
	);
}

/** A stage's line: its name, its candidates times its price, and what they cost. */
function Line({ stage, count }: { stage: Stage; count: number }) {
	const t = useTranslations("pricing.stages");

	return (
		<tr className="border-b border-hairline-soft">
			<td className="py-1.5 text-body">{t(`${stage}.line`)}</td>
			<td dir="ltr" className="text-center font-mono text-mute">
				{amount.format(count)} × {formatPounds(PRICE[stage].units)}
			</td>
			<td className="text-end">
				<Money value={countStagePrice({ stage, candidates: count })} />
			</td>
		</tr>
	);
}

/**
 * An amount in pounds, the currency after the number in both languages. A large amount (the
 * total) sits at the start of its line.
 */
function Money({ value, large = false }: { value: Egp; large?: boolean }) {
	const t = useTranslations("pricing");

	return (
		<span className={cx("inline-flex items-baseline gap-1.5", large ? "my-1 self-start" : "")}>
			<span
				className={cx("font-mono text-ink", large ? "text-5xl font-medium tracking-tight" : "")}
			>
				{formatPounds(value)}
			</span>
			<small className={cx("text-mute", large ? "text-lg" : "text-body-sm")}>{t("currency")}</small>
		</span>
	);
}

/** The canvas's drawn width, in CSS pixels, with its backing store sized for the screen. */
function useCanvasWidth(canvas: RefObject<HTMLCanvasElement | null>): number {
	const [width, setWidth] = useState(0);

	useEffect(() => {
		const element = canvas.current;
		if (!element) return;

		/** On each resize, a backing store of up to 2 device pixels per CSS pixel: 600 px → 1,200. */
		const observer = new ResizeObserver(() => {
			const ratio = Math.min(2, devicePixelRatio);
			element.width = element.clientWidth * ratio;
			element.height = RIVER_HEIGHT * ratio;
			setWidth(element.clientWidth);
		});
		observer.observe(element);
		return () => observer.disconnect();
	}, [canvas]);

	return width;
}
