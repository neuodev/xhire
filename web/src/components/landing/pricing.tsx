"use client";

import { route } from "@xhire/common";
import { cx } from "class-variance-authority";
import { useTranslations } from "next-intl";
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";

import { ButtonLink } from "@/components/common/button";
import { Hint } from "@/components/common/hint";
import { Heading } from "@/components/landing/heading";
import {
	amount,
	type Counts,
	fullPrice,
	limits,
	PAID,
	type PaidStage,
	PRICE,
	STAGES,
	START,
	type Stage,
	settle,
	WAITLIST_DISCOUNT,
} from "@/components/landing/prices";
import {
	createRiver,
	GATES,
	type Palette,
	RIVER_HEIGHT,
	revealed,
} from "@/components/landing/river";
import { Slider } from "@/components/landing/slider";
import { Stepper } from "@/components/landing/stepper";
import { Discount } from "@/components/landing/tags";
import { useClock } from "@/hooks/clock";
import { useDirection } from "@/hooks/direction";
import { useVisible } from "@/hooks/visible";

type Change = (stage: Stage, value: number) => void;

/**
 * What a job costs, told with the video's river, on one screen: the visitor sets how many
 * candidates reach each stage, watches the river take that shape, and reads the price beside
 * it, before and after the waitlist discount.
 */
export function Pricing() {
	const t = useTranslations("pricing");
	const [counts, setCounts] = useState(START);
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
 */
function River({ counts }: { counts: Counts }) {
	const box = useRef<HTMLDivElement>(null);
	const canvas = useRef<HTMLCanvasElement>(null);
	const time = useClock({ running: useVisible(box), still: 12 });
	const width = useCanvasWidth(canvas);
	const palette = usePalette(canvas);
	const rtl = useDirection() === "rtl";
	const [draw] = useState(createRiver);

	useEffect(() => {
		const context = canvas.current?.getContext("2d");
		if (!context || !palette || width === 0) return;
		draw({ context, width, time, counts, rtl, palette });
	}, [draw, time, counts, width, rtl, palette]);

	return (
		<div ref={box}>
			<div className="relative hidden h-14 sm:block">
				{STAGES.map((stage) => (
					<Gate key={stage} stage={stage} shown={revealed({ time, share: GATES[stage] })}>
						<Count stage={stage} value={counts[stage]} />
					</Gate>
				))}
			</div>
			<canvas ref={canvas} className="block w-full" style={{ height: RIVER_HEIGHT }} />
		</div>
	);
}

/** A column centred on a stage's gate, fading in as the river reaches it. */
function Gate({ stage, shown, children }: { stage: Stage; shown: number; children: ReactNode }) {
	return (
		<div
			className="absolute top-0 flex w-0 justify-center"
			style={{
				insetInlineStart: `${GATES[stage] * 100}%`,
				opacity: shown,
				translate: `0 ${(1 - shown) * 8}px`,
			}}
		>
			<div className="w-32 shrink-0 text-center">{children}</div>
		</div>
	);
}

function Count({ stage, value }: { stage: Stage; value: number }) {
	const t = useTranslations("pricing.stages");
	return (
		<>
			<b
				className={cx(
					"block font-mono text-2xl leading-tight font-medium",
					stage === "shortlist" ? "text-link" : "text-ink",
				)}
			>
				{amount.format(value)}
			</b>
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
	const { min, max } = limits(counts)[stage];
	const label = t(`stages.${stage}.control`);
	const step = stage === "applied" ? 10 : 1;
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
				tone={stage === "shortlist" ? "link" : "ink"}
				onChange={set}
			/>
		</div>
	);
}

/** A stage's price per candidate; the shortlist's is free. */
function Price({ stage }: { stage: Stage }) {
	const t = useTranslations("pricing");
	if (stage === "shortlist") return t("free");
	return t("each", { price: PRICE[stage] });
}

/**
 * The price, the first thing read: the waitlist price, the full one it replaces and the saving,
 * then the bill behind it and the way to claim it.
 */
function Total({ counts }: { counts: Counts }) {
	const t = useTranslations();
	const full = fullPrice(counts);

	return (
		<aside className="flex flex-col border-t border-hairline pt-6 lg:border-t-0 lg:border-s lg:ps-8 lg:pt-0">
			<p className="flex items-center gap-2 text-body-md text-body">
				<Discount />
				{t("pricing.yours")}
			</p>
			<Money value={full * (1 - WAITLIST_DISCOUNT)} large />
			<p className="flex flex-wrap items-center gap-x-2 text-body-sm text-mute">
				{t("pricing.full")}
				<s className="inline-flex">
					<Money value={full} struck />
				</s>
				<span className="text-link">
					{t("pricing.save", { amount: amount.format(full * WAITLIST_DISCOUNT) })}
				</span>
			</p>
			<Bill counts={counts} />
			<ButtonLink href={route("signUp")} size="lg" className="mt-5 w-full" track="join-waitlist">
				{t("home.cta")}
			</ButtonLink>
			<p className="mt-2 text-center text-body-sm text-mute">{t("pricing.fine")}</p>
		</aside>
	);
}

function Bill({ counts }: { counts: Counts }) {
	const t = useTranslations("pricing");

	return (
		<table className="mt-4 w-full border-t border-hairline text-body-sm">
			<tbody>
				{PAID.map((stage) => (
					<Line key={stage} stage={stage} count={counts[stage]} />
				))}
				<tr>
					<td className="py-1.5 text-body">{t("stages.shortlist.line")}</td>
					<td dir="ltr" className="text-center font-mono text-mute">
						{counts.shortlist}
					</td>
					<td className="text-end text-link">{t("free")}</td>
				</tr>
			</tbody>
		</table>
	);
}

function Line({ stage, count }: { stage: PaidStage; count: number }) {
	const t = useTranslations("pricing.stages");

	return (
		<tr className="border-b border-hairline-soft">
			<td className="py-1.5 text-body">{t(`${stage}.line`)}</td>
			<td dir="ltr" className="text-center font-mono text-mute">
				{amount.format(count)} × {PRICE[stage]}
			</td>
			<td className="text-end">
				<Money value={count * PRICE[stage]} />
			</td>
		</tr>
	);
}

/**
 * An amount in pounds, the currency after the number in both languages. A large amount (the
 * total) sits at the start of its line; a struck one is the one the discount replaces.
 */
function Money({
	value,
	large = false,
	struck = false,
}: {
	value: number;
	large?: boolean;
	struck?: boolean;
}) {
	const t = useTranslations("pricing");

	return (
		<span className={cx("inline-flex items-baseline gap-1.5", large ? "my-1 self-start" : "")}>
			<span
				className={cx(
					"font-mono text-ink",
					large ? "text-5xl font-medium tracking-tight" : "",
					struck ? "text-mute line-through decoration-error decoration-[1.5px]" : "",
				)}
			>
				{amount.format(value)}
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

/**
 * The design tokens the river paints with, resolved for the page's theme, and again whenever
 * the device switches theme.
 */
function usePalette(canvas: RefObject<HTMLCanvasElement | null>): Palette | null {
	const [palette, setPalette] = useState<Palette | null>(null);

	useEffect(() => {
		const element = canvas.current;
		if (!element) return;
		const resolve = (color: string) => {
			element.style.color = color;
			const resolved = getComputedStyle(element).color;
			element.style.color = "";
			return resolved;
		};
		const read = () =>
			setPalette({
				mute: resolve("var(--mute)"),
				faint: resolve("var(--faint)"),
				body: resolve("var(--body)"),
				link: resolve("var(--link)"),
				hairline: resolve("var(--hairline)"),
				water: resolve("color-mix(in srgb, var(--hairline-soft) 70%, var(--link-soft))"),
			});
		read();
		const scheme = matchMedia("(prefers-color-scheme: dark)");
		scheme.addEventListener("change", read);
		return () => scheme.removeEventListener("change", read);
	}, [canvas]);

	return palette;
}
