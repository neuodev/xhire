"use client";

import { westernDigits } from "@xhire/common";
import { MAX_DURATION_MINUTES, MIN_DURATION_MINUTES, MINUTES_PER_HOUR } from "@xhire/db/schemas";
import { Minus, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { type KeyboardEvent, type ReactNode, useState } from "react";

import { Button } from "@/components/common/button";
import { control } from "@/components/common/input";
import { Tooltip } from "@/components/common/tooltip";

/** The fewest hours a time may take, as typed: 60 minutes / 60 = 1. */
const MIN_HOURS = MIN_DURATION_MINUTES / MINUTES_PER_HOUR;

/** The most hours a time may take, as typed: 1,200 minutes / 60 = 20. */
const MAX_HOURS = MAX_DURATION_MINUTES / MINUTES_PER_HOUR;

/** The faint sample while no time is set, and where − and + start from: 4 hours. */
const SAMPLE_HOURS = 4;

/**
 * The time an assessment asks for, in whole hours typed in place, its unit after it: "5 hours".
 * Its − and + show on hover or keyboard focus, always on a touch screen, which cannot hover; the
 * arrow keys step too. Kept in minutes, as stored: 5 hours → 300.
 */
export function HoursField({
	minutes,
	onChange,
	invalid = false,
}: {
	minutes: number | null;
	onChange(minutes: number): void;
	invalid?: boolean;
}) {
	const t = useTranslations("assessment");
	const hours = minutes === null ? null : minutes / MINUTES_PER_HOUR;
	/** What is typed while the field has the focus; null shows the stored hours. */
	const [typed, setTyped] = useState<string | null>(null);
	const stored = hours === null ? "" : String(hours);

	/** Sets `next` hours, kept within 1 to 20. */
	function set(next: number) {
		setTyped(null);
		onChange(Math.min(MAX_HOURS, Math.max(MIN_HOURS, next)) * MINUTES_PER_HOUR);
	}

	/** Moves an hour either way; from no time, starts at the sample. */
	function step(by: number) {
		if (hours === null) return set(SAMPLE_HOURS);
		set(hours + by);
	}

	/**
	 * Keeps the digits typed, Western, while they make 1 to 20, saving each: "٥" → 5; "21", a
	 * leading 0 and anything not a digit are refused. Emptied, nothing saves until a number is.
	 */
	function type(text: string) {
		const digits = westernDigits(text).replace(/\D/g, "");
		if (digits.startsWith("0") || Number(digits) > MAX_HOURS) return;
		setTyped(digits);
		if (digits !== "") onChange(Number(digits) * MINUTES_PER_HOUR);
	}

	/** Up and down step an hour, as + and − do. */
	function keyDown(event: KeyboardEvent<HTMLInputElement>) {
		if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
		event.preventDefault();
		step(event.key === "ArrowUp" ? 1 : -1);
	}

	return (
		<label
			data-invalid={invalid}
			className={control({
				look: "property",
				className:
					"group/hours flex h-9 cursor-text items-center has-focus-visible:outline-2 has-focus-visible:outline-link data-[invalid=true]:border-error",
			})}
		>
			<input
				inputMode="numeric"
				dir="ltr"
				value={typed ?? stored}
				placeholder={String(SAMPLE_HOURS)}
				onChange={(event) => type(event.target.value)}
				onKeyDown={keyDown}
				onBlur={() => setTyped(null)}
				aria-invalid={invalid}
				aria-label={t("time")}
				className="field-sizing-content min-w-[1ch] tabular-nums outline-none placeholder:text-faint"
			/>
			<Unit hours={hours} />
			<span className="ms-auto flex opacity-0 transition-opacity group-hover/hours:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100">
				<Step
					label={t("hours.less")}
					track="fewer-assessment-hours"
					disabled={hours !== null && hours <= MIN_HOURS}
					onClick={() => step(-1)}
				>
					<Minus className="size-3.5" aria-hidden />
				</Step>
				<Step
					label={t("hours.more")}
					track="more-assessment-hours"
					disabled={hours !== null && hours >= MAX_HOURS}
					onClick={() => step(1)}
				>
					<Plus className="size-3.5" aria-hidden />
				</Step>
			</span>
		</label>
	);
}

/** The unit after the number, agreeing with it; faint with the sample while no time is set. */
function Unit({ hours }: { hours: number | null }) {
	const t = useTranslations("assessment.hours");
	return (
		<span data-sample={hours === null} className="ms-1 text-mute data-[sample=true]:text-faint">
			{t("unit", { count: hours ?? SAMPLE_HOURS })}
		</span>
	);
}

/** − or +, a small icon button named by its tooltip. */
function Step({
	label,
	track,
	disabled,
	onClick,
	children,
}: {
	label: string;
	track: string;
	disabled: boolean;
	onClick(): void;
	children: ReactNode;
}) {
	return (
		<Tooltip content={label}>
			<Button
				variant="ghost"
				size="icon-sm"
				track={track}
				aria-label={label}
				disabled={disabled}
				onClick={onClick}
			>
				{children}
			</Button>
		</Tooltip>
	);
}
