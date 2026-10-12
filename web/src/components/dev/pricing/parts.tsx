"use client";

import type { ReactNode } from "react";

import { Button } from "@/components/common/button";
import { Slider } from "@/components/landing/slider";

/**
 * The small pieces the simulator is built from: a titled group of controls, a toggle, a
 * slider with its label and note, a bar, and table cells.
 */

/** A titled group of controls in the side panel, with a line on what it does. */
export function Group({
	title,
	note,
	children,
}: {
	title: string;
	note: string;
	children: ReactNode;
}) {
	return (
		<div className="flex flex-col gap-3">
			<div className="flex flex-col gap-0.5">
				<h2 className="text-label-sm text-ink">{title}</h2>
				<p className="text-body-sm text-mute">{note}</p>
			</div>
			{children}
		</div>
	);
}

/** One of a few values to pick: a margin preset, an applicant count, on or off. */
export function Choice({
	label,
	pressed,
	onPick,
}: {
	label: string;
	pressed: boolean;
	onPick(): void;
}) {
	return (
		<Button
			variant="ghost"
			aria-pressed={pressed}
			className="border border-hairline tabular-nums"
			onClick={onPick}
		>
			{label}
		</Button>
	);
}

/**
 * A slider with its value written above it and a note below: "Assessed: 20", "20% of
 * applicants". `label` also names the slider for screen readers.
 */
export function Setting({
	label,
	value,
	note,
	min,
	max,
	step,
	onChange,
}: {
	label: string;
	value: number;
	note: string;
	min: number;
	max: number;
	step?: number;
	onChange(value: number): void;
}) {
	return (
		<div className="flex flex-col gap-1">
			<span className="text-label-sm text-ink tabular-nums">{label}</span>
			<Slider label={label} value={value} min={min} max={max} step={step} onChange={onChange} />
			<p className="text-body-sm text-mute tabular-nums">{note}</p>
		</div>
	);
}

/** `part` as a share of `whole`, filled from the start side; full when it is more. */
export function Bar({ part, whole }: { part: number; whole: number }) {
	const filled = whole > 0 ? Math.min(1, part / whole) : 1;
	return (
		<div className="h-2 w-full overflow-hidden rounded-pill bg-hairline">
			<div className="h-full rounded-pill bg-ink" style={{ width: `${filled * 100}%` }} />
		</div>
	);
}

/** A table's column heading, over numbers. */
export function HeadCell({ title }: { title: string }) {
	return <th className="py-2 ps-4 text-end font-medium whitespace-nowrap">{title}</th>;
}

/** A row's label, at the start of a table row. */
export function RowLabel({ label }: { label: string }) {
	return <th className="py-2 pe-4 text-start font-normal text-body whitespace-nowrap">{label}</th>;
}

/** A number in a table. */
export function Cell({ value }: { value: string }) {
	return <td className="py-2 ps-4 text-end text-ink whitespace-nowrap">{value}</td>;
}
