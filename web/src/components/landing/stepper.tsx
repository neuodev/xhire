"use client";

import { westernDigits } from "@xhire/common";
import { Minus, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { type KeyboardEvent, useState } from "react";

type Props = {
	/** What is counted, as a stable id: analytics reports − and + as fewer-<id> and more-<id>. */
	id: string;
	label: string;
	value: number;
	min: number;
	max: number;
	step: number;
	onChange(value: number): void;
};

/**
 * A count set exactly: typed in, or stepped with − and +. What is being typed stays as typed
 * until it is a number within range, so a half-typed value never makes the river jump.
 */
export function Stepper({ id, label, value, min, max, step, onChange }: Props) {
	const t = useTranslations("pricing");
	const [draft, setDraft] = useState<string | null>(null);
	const set = (next: number) => onChange(Math.min(max, Math.max(min, Math.round(next))));

	function type(text: string) {
		// Digits as an Arabic keyboard types them become the Western ones shown.
		const clean = westernDigits(text).replace(/\D/g, "");
		setDraft(clean);
		const number = Number(clean);
		if (clean !== "" && number >= min && number <= max) onChange(number);
	}

	function finish() {
		if (draft) set(Number(draft));
		setDraft(null);
	}

	// The arrows step from what is shown, typed or not, and the box then shows the result.
	function key(event: KeyboardEvent<HTMLInputElement>) {
		if (event.key === "Enter") event.currentTarget.blur();
		const shown = draft ? Number(draft) : value;
		if (event.key === "ArrowUp") nudge(shown + step);
		if (event.key === "ArrowDown") nudge(shown - step);
	}

	function nudge(next: number) {
		setDraft(null);
		set(next);
	}

	return (
		<span
			dir="ltr"
			className="inline-flex h-9 shrink-0 items-center rounded-pill border border-hairline bg-canvas-elevated shadow-whisper focus-within:border-ink"
		>
			<button
				type="button"
				aria-label={t("fewer", { stage: label })}
				data-track={`fewer-${id}`}
				disabled={value <= min}
				onClick={() => set(value - step)}
				className="grid size-9 place-items-center rounded-full text-body hover:text-ink disabled:opacity-30"
			>
				<Minus className="size-3.5" aria-hidden />
			</button>
			<input
				aria-label={label}
				inputMode="numeric"
				value={draft === null ? String(value) : draft}
				onChange={(event) => type(event.target.value)}
				onFocus={(event) => event.target.select()}
				onBlur={finish}
				onKeyDown={key}
				className="w-12 bg-transparent text-center font-mono text-body-md font-medium text-ink outline-none"
			/>
			<button
				type="button"
				aria-label={t("more", { stage: label })}
				data-track={`more-${id}`}
				disabled={value >= max}
				onClick={() => set(value + step)}
				className="grid size-9 place-items-center rounded-full text-body hover:text-ink disabled:opacity-30"
			>
				<Plus className="size-3.5" aria-hidden />
			</button>
		</span>
	);
}
