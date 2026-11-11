"use client";

import { cx } from "class-variance-authority";
import { useTranslations } from "next-intl";

import { glide, phase } from "@/components/landing/motion";
import { amount, START } from "@/components/landing/prices";
import { useFlow } from "@/components/landing/scenes/scene";

const CELLS = ["applied", "call", "task", "interview", "best"] as const;
type Cell = (typeof CELLS)[number];
type Reading = { value: number; reached: boolean };

/** The cell each step is about, the one it narrows; the first step, posting, has none. */
const FOCUS: (Cell | null)[] = [null, "applied", "call", "task", "interview", "best", "best"];

/**
 * The funnel along the bottom of the stage, carried across every step: how many applied, then
 * how many are left for the call, the task and the interview, and the best of them, the
 * interviewed themselves, as the story reaches them. Example: reading CVs (step 2) counts the call cell down from 100 to 40.
 */
function readings(at: number): Record<Cell, Reading> {
	const run = (start: number, length: number) => glide(phase({ value: at, at: start, length }));
	const count = (from: number, to: number, done: number) => from + (to - from) * done;
	return {
		applied: { value: count(0, START.applied, run(1.08, 0.62)), reached: at >= 1 },
		call: { value: count(START.applied, START.call, run(2.1, 0.5)), reached: at >= 2 },
		task: { value: count(START.call, START.task, run(3.2, 0.4)), reached: at >= 3 },
		interview: { value: count(START.task, START.interview, run(4.2, 0.4)), reached: at >= 4 },
		best: { value: START.interview, reached: at >= 5.66 },
	};
}

export function Meter({ at }: { at: number }) {
	const { dir } = useFlow();
	const values = readings(at);
	const focus = FOCUS.at(Math.floor(at));

	return (
		<div
			dir={dir}
			className="absolute inset-x-4 bottom-4 grid h-16 grid-cols-5 overflow-hidden rounded-md border border-hairline bg-canvas-elevated"
		>
			{CELLS.map((cell) => (
				<Count key={cell} cell={cell} reading={values[cell]} focused={cell === focus} />
			))}
		</div>
	);
}

function Count({ cell, reading, focused }: { cell: Cell; reading: Reading; focused: boolean }) {
	const t = useTranslations("journey.meter");
	const { value, reached } = reading;

	return (
		<div
			className={cx(
				"relative border-s border-hairline px-3.5 pt-2.5 first:border-s-0",
				focused ? "bg-hairline-soft/50" : "",
			)}
		>
			<span
				className={cx(
					"absolute inset-x-0 top-0 h-0.5 origin-left transition-transform duration-500 rtl:origin-right",
					cell === "best" ? "bg-link" : "bg-ink",
				)}
				style={{ scale: `${Number(focused)} 1` }}
			/>
			<b className={cx("block font-mono text-xl leading-6 font-medium", tone({ cell, reached }))}>
				{amount.format(reached ? value : 0)}
			</b>
			<span className={cx("text-body-sm", reached ? "text-body" : "text-faint")}>{t(cell)}</span>
		</div>
	);
}

function tone({ cell, reached }: { cell: Cell; reached: boolean }): string {
	if (!reached) return "text-faint";
	if (cell === "best") return "text-link";
	return "text-ink";
}
