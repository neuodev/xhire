"use client";

import { cx } from "class-variance-authority";
import { ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";

import { TAB } from "@/components/applicants/tabs";
import { DRAFT_TABS, type DraftTab } from "@/components/jobs/schema";

/**
 * A draft's steps, numbered in the order a recruiter takes them, each open to a click.
 * A `flagged` step has something to fix.
 */
export function DraftSteps({
	current,
	onChange,
	flagged,
}: {
	current: DraftTab;
	onChange(step: DraftTab): void;
	flagged: readonly DraftTab[];
}) {
	const t = useTranslations("assessment.tabs");
	return (
		<div role="tablist" aria-label={t("label")} className={STEPS}>
			{DRAFT_TABS.map((step, index) => (
				<Step
					key={step}
					step={step}
					number={index + 1}
					selected={step === current}
					flagged={flagged.includes(step)}
					onClick={() => onChange(step)}
				/>
			))}
		</div>
	);
}

/** The steps while their page loads, the first one open. */
export function DraftStepsSkeleton() {
	return (
		<div aria-hidden className={STEPS}>
			{DRAFT_TABS.map((step, index) => (
				<StepSkeleton key={step} step={step} number={index + 1} />
			))}
		</div>
	);
}

/** The steps in a row, a chevron between each. */
const STEPS = "flex items-center gap-1";

/** A step: a tab with its number in a circle before its label. */
const STEP = cx(TAB, "ps-1.5");

/** A step's tab, after the chevron from the one before. */
function Step({
	step,
	number,
	selected,
	flagged,
	onClick,
}: {
	step: DraftTab;
	number: number;
	selected: boolean;
	flagged: boolean;
	onClick(): void;
}) {
	const t = useTranslations("assessment.tabs");
	return (
		<>
			<Chevron show={number > 1} />
			<button
				type="button"
				role="tab"
				aria-selected={selected}
				data-track={`${step}-step`}
				onClick={onClick}
				className={STEP}
			>
				<StepNumber number={number} tone={tone(selected, flagged)} />
				{t(step)}
			</button>
		</>
	);
}

/** A step while the page loads, the first one open. */
function StepSkeleton({ step, number }: { step: DraftTab; number: number }) {
	const t = useTranslations("assessment.tabs");
	const open = number === 1;
	return (
		<>
			<Chevron show={!open} />
			<span aria-current={open} className={STEP}>
				<StepNumber number={number} tone={tone(open, false)} />
				{t(step)}
			</span>
		</>
	);
}

/** A step's number in its circle, in its tone (see tone). */
function StepNumber({ number, tone }: { number: number; tone: string }) {
	return (
		<span
			className={cx(
				"flex size-5 items-center justify-center rounded-full text-body-sm font-medium",
				tone,
			)}
		>
			{number}
		</span>
	);
}

/** The number's circle: red when flagged, ink when open, soft otherwise. */
function tone(selected: boolean, flagged: boolean): string {
	if (flagged) return "bg-error text-on-primary";
	if (selected) return "bg-primary text-on-primary";
	return "bg-hairline text-body";
}

/** Points from a step to the next, in the page's direction. */
function Chevron({ show }: { show: boolean }) {
	if (!show) return null;
	return <ChevronRight className="size-4 text-mute rtl:-scale-x-100" aria-hidden />;
}
