"use client";

import { type ReactNode, useId, useState } from "react";
import { NumericFormat, type SourceInfo } from "react-number-format";

import { Input } from "@/components/common/input";
import { formatWhole } from "@/components/dev/pricing/format";

/**
 * The pieces the simulator is built from, as Linear draws a project's properties (DESIGN.md §7): a
 * card of controls in the properties column, a row of segmented pills, a number typed in place as
 * a property's value, a thin bar, and a titled part of the numbers' column. Its tables are the
 * shared one (common/table.tsx).
 */

/**
 * A card of controls in the properties column, as Linear groups a project's properties: 12px
 * corners, a step off the panel (bg-card), edged by a 0.5px ring (shadow-card), its title as tall
 * as a row, then its rows close together and an optional line on what it does in grey.
 *
 *   ┌ Gross margin ─────────────────────────┐
 *   │ (All 30%) (All 50%) (All 70%)         │
 *   │ Analysis                       73%    │
 *   └───────────────────────────────────────┘
 */
export function ControlCard({
	title,
	note,
	children,
}: {
	title: string;
	/** What the card's controls change, in grey under its title. */
	note?: string;
	children: ReactNode;
}) {
	return (
		<section className="flex flex-col gap-1 rounded-md bg-card px-3 py-2 shadow-card">
			<h2 className="flex h-8 items-center text-ui-label text-ink">{title}</h2>
			<CardNote note={note} />
			{children}
		</section>
	);
}

/** A card's line on what it does, under its title; nothing for a card without one. */
function CardNote({ note }: { note: string | undefined }) {
	if (note === undefined) return null;
	return <p className="pb-1 text-meta text-mute">{note}</p>;
}

/** A row of segmented pills, as Linear's view tabs and segmented controls (DESIGN.md §7). */
export function Segments({ children }: { children: ReactNode }) {
	return <div className="flex flex-wrap gap-1 py-1">{children}</div>;
}

/**
 * One pill of a row of them: Linear's 28px tab, on the tab fill, the picked one on its own
 * (tab-active), lit on hover; the picked one is pressed for screen readers.
 *   <Segment label="All 50%" pressed={false} onPick={…} />
 */
export function Segment({
	label,
	pressed,
	onPick,
}: {
	label: string;
	pressed: boolean;
	onPick(): void;
}) {
	return (
		<button
			type="button"
			aria-pressed={pressed}
			onClick={onPick}
			className="flex h-7 items-center rounded-pill bg-tab px-2.5 text-button-md text-body tabular-nums transition-colors duration-150 hover:bg-ghost-hover hover:text-ink aria-pressed:bg-tab-active aria-pressed:text-ink"
		>
			{label}
		</button>
	);
}

/**
 * A property's row: its label in grey at the start, its value in a 128px column at the end, so
 * every card's values line up; the label is cut with an ellipsis rather than pushing them.
 */
export const SETTING_ROW = "grid min-h-9 grid-cols-[minmax(0,1fr)_8rem] items-center gap-2";

/** What a number field takes. */
type SettingProps = {
	/** What the number is, at the row's start: "Technical interview", "Called". */
	label: string;
	/**
	 * What it counts, written in the field after the number, its space included: "%" shows
	 * "60%", " EGP" "60 EGP", " minutes" "15 minutes"; none for a plain count.
	 */
	suffix?: string;
	/** The number as the scenario holds it, a whole one. */
	value: number;
	/** A line under the row: "Costs 87.73 EGP · priced at 220 EGP". */
	note?: string;
	/** The lowest number taken. */
	min: number;
	/** The highest number taken; none for a number with no upper bound (a call's minutes). */
	max?: number;
	/** Called with every number typed within `min` and `max`, and only those. */
	onChange(value: number): void;
};

/**
 * A whole number typed into a field, as the settings pages' inputs are (Input's field look:
 * DESIGN.md's 32px text input, its 0.5px edge on the raised fill), its unit inside after the
 * number, a note in grey under the row:
 *
 *   Technical interview         [ 220 EGP      ]
 *   Costs 87.73 EGP · 60% margin
 *
 * The field groups thousands and keeps its suffix as it is typed (react-number-format): typing
 * 1500 shows "1,500", and the suffix cannot be deleted. Each number typed within range is
 * applied at once. What is not a number in range yet (the field emptied to type anew, "9" on the
 * way to "95", or 95 itself over a margin's 90) is kept in the field, marked invalid, its note
 * giving the range, and the scenario left as it was; leaving the field puts the scenario's
 * number back. While the field is not being typed in, it shows the scenario's number, so a
 * preset picked or a cap lowered elsewhere shows here.
 */
export function Setting({ label, suffix, value, note, min, max, onChange }: SettingProps) {
	const id = useId();

	/** What is typed while the field has focus, number or not; null shows `value`. */
	const [typed, setTyped] = useState<string | null>(null);
	const text = typed ?? String(value);
	const invalid = readNumberInRange({ text, min, max }) === null;

	/** Keeps what is typed, and applies it when it is a number in range: "6" of 40–100 is kept only. */
	const applyTyped = (next: string) => {
		setTyped(next);
		const number = readNumberInRange({ text: next, min, max });
		if (number !== null) onChange(number);
	};

	return (
		<div className="flex flex-col">
			<div className={SETTING_ROW}>
				<label htmlFor={id} className="truncate text-ui-label text-body">
					{label}
				</label>
				<NumericFormat
					id={id}
					customInput={Input}
					inputMode="numeric"
					value={text}
					valueIsNumericString
					thousandSeparator=","
					decimalScale={0}
					allowNegative={false}
					suffix={suffix}
					aria-invalid={invalid}
					aria-describedby={`${id}-note`}
					className="tabular-nums"
					onValueChange={(values, change) =>
						runIfTyped(change.source, () => applyTyped(values.value))
					}
					onBlur={() => setTyped(null)}
				/>
			</div>
			<Note id={`${id}-note`} note={note} invalid={invalid} min={min} max={max} />
		</div>
	);
}

/**
 * Runs `apply` for a change the user typed only: react-number-format also reports the value the
 * field is given (`prop`), which is the scenario's own and nothing to apply back.
 *
 *   "event" (typed 60)          → applied
 *   "prop"  (a preset set 50)   → left alone
 */
function runIfTyped(source: SourceInfo["source"], apply: () => void): void {
	if (source === "event") apply();
}

/**
 * Reads the number in `text` when it is one from `min` to `max` (or `min` and up, with no `max`),
 * or null.
 *
 *   ("60", 40–100) → 60
 *   ("6", 40–100)  → null: under the range
 *   ("", 40–100)   → null: nothing typed yet
 *   ("90", 1 and up) → 90
 */
function readNumberInRange({
	text,
	min,
	max,
}: {
	text: string;
	min: number;
	max: number | undefined;
}): number | null {
	if (text === "") return null;
	const number = Number(text);
	if (number < min) return null;
	if (max !== undefined && number > max) return null;
	return number;
}

/**
 * The line under a row: the range it takes while what is typed is out of it, its own note
 * otherwise, or nothing when it has none.
 *
 *   95 typed into a margin of 0–90  → "From 0 to 90."
 *   0 typed into minutes, 1 and up  → "At least 1."
 */
function Note({
	id,
	note,
	invalid,
	min,
	max,
}: {
	id: string;
	note: string | undefined;
	invalid: boolean;
	min: number;
	max: number | undefined;
}) {
	if (invalid)
		return (
			<p id={id} className="pb-1 text-meta text-error tabular-nums">
				{describeRange({ min, max })}
			</p>
		);
	if (note === undefined) return null;
	return (
		<p id={id} className="pb-1 text-meta text-mute tabular-nums">
			{note}
		</p>
	);
}

/** Describes the numbers a field takes, in words: "From 0 to 90.", or "At least 1." with no upper bound. */
function describeRange({ min, max }: { min: number; max: number | undefined }): string {
	if (max === undefined) return `At least ${formatWhole(min)}.`;
	return `From ${formatWhole(min)} to ${formatWhole(max)}.`;
}

/**
 * `part` as a share of `whole`, filled from the start side in the accent; full when it is more,
 * or when the whole is nothing. 4px, as Linear's progress bars.
 *
 *   30 of 120 → 25% filled; 150 of 120 → 100%; 5 of 0 → 100%
 */
export function Bar({ part, whole }: { part: number; whole: number }) {
	const filled = whole > 0 ? Math.min(1, part / whole) : 1;
	return (
		<div className="h-1 w-full overflow-hidden rounded-pill bg-hairline">
			<div className="h-full rounded-pill bg-primary" style={{ width: `${filled * 100}%` }} />
		</div>
	);
}

/**
 * A part of the numbers' column: its heading, Linear's section head (15px, 600), over what it
 * holds, a table (common/table.tsx) and what goes with it, 12px apart.
 *
 *   Margins side by side
 *   ┌───────────────┬─────────┬─────────┐
 */
export function Titled({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section className="flex flex-col gap-3">
			<h2 className="text-section text-ink">{title}</h2>
			{children}
		</section>
	);
}
