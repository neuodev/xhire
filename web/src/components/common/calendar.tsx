"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { momentOf, monthOf, monthWeeks, shiftMonth } from "@/blog/schedule";
import { Button } from "@/components/common/button";

/** A Sunday, from which the weekdays' names are read in order: 4 October 2026. */
const FIRST_SUNDAY = "2026-10-04";

/** Days in a week. */
const WEEK_DAYS = 7;

/**
 * A month to pick a day in, as Linear's date picker: its name between the arrows that page
 * through the months, the weekdays' initials, then its days in weeks from Sunday, the one picked
 * filled. Days before `min` are out of reach, and so are the months before it. Names are in the
 * page's language, digits Western in either.
 *   value "2026-10-30", min "2026-10-24" → October 2026, the 30th filled, the 1st to 23rd faint
 */
export function Calendar({
	value,
	min,
	onChange,
}: {
	value: string;
	min: string;
	onChange(day: string): void;
}) {
	const t = useTranslations("calendar");
	const locale = useLocale();
	const [month, setMonth] = useState(monthOf(value));

	/**
	 * The month's name in the page's language, its year in Western digits whatever the language,
	 * read from its 1st: "2026-10" in English → "October 2026".
	 */
	const name = new Intl.DateTimeFormat(locale, {
		month: "long",
		year: "numeric",
		numberingSystem: "latn",
	}).format(momentOf(`${month}-01`, "00:00"));

	/**
	 * Whether the month shown is the first in reach, `min`'s, so there is none to page back to;
	 * months compare as their text does.
	 *   month "2026-10", min "2026-10-24" → true;  month "2026-11" → false
	 */
	const first = month <= monthOf(min);

	return (
		<div className="flex flex-col gap-2">
			<div className="flex items-center justify-between">
				<span className="ps-1 text-label-sm text-ink">{name}</span>
				<div className="flex">
					<Button
						variant="ghost"
						size="icon"
						track="calendar-previous"
						aria-label={t("previous")}
						disabled={first}
						onClick={() => setMonth(shiftMonth(month, -1))}
					>
						<ChevronLeft className="size-4 rtl:-scale-x-100" aria-hidden />
					</Button>
					<Button
						variant="ghost"
						size="icon"
						track="calendar-next"
						aria-label={t("next")}
						onClick={() => setMonth(shiftMonth(month, 1))}
					>
						<ChevronRight className="size-4 rtl:-scale-x-100" aria-hidden />
					</Button>
				</div>
			</div>
			<table aria-label={name} className="w-full table-fixed border-separate border-spacing-0.5">
				<Weekdays locale={locale} />
				<tbody>
					{monthWeeks(month).map((week) => (
						<Week key={week.join()} week={week} value={value} min={min} onChange={onChange} />
					))}
				</tbody>
			</table>
		</div>
	);
}

/**
 * The weekdays over the days, Sunday first, in the page's language: their initials shown
 * (S M T W T F S), their names read out.
 */
function Weekdays({ locale }: { locale: string }) {
	const initial = new Intl.DateTimeFormat(locale, { weekday: "narrow" });
	const full = new Intl.DateTimeFormat(locale, { weekday: "long" });

	/**
	 * The week's days, a day on from FIRST_SUNDAY each, as their initial and name.
	 *   index 0 → Sunday 4 October 2026, "S" "Sunday";  index 6 → Saturday 10 October, "S" "Saturday"
	 */
	const days = Array.from({ length: WEEK_DAYS }, (_, index) => {
		const day = new Date(momentOf(FIRST_SUNDAY, "00:00"));
		day.setDate(day.getDate() + index);
		return { initial: initial.format(day), name: full.format(day) };
	});
	return (
		<thead>
			<tr>
				{days.map((day) => (
					<Weekday key={day.name} initial={day.initial} name={day.name} />
				))}
			</tr>
		</thead>
	);
}

/** A weekday's column heading: its initial shown, its name read out ("S", "Sunday"). */
function Weekday({ initial, name }: { initial: string; name: string }) {
	return (
		<th scope="col" abbr={name} className="font-normal text-body-sm text-mute">
			{initial}
		</th>
	);
}

/**
 * A week's row: its days, and a blank for each day of the months around it. A cell's key is its
 * column, which is its weekday: what keeps a cell, a blank one too, from one month to the next.
 */
function Week({
	week,
	value,
	min,
	onChange,
}: {
	week: (string | null)[];
	value: string;
	min: string;
	onChange(day: string): void;
}) {
	return (
		<tr>
			{week.map((day, index) => (
				<Day
					// biome-ignore lint/suspicious/noArrayIndexKey: a week's seven columns never move.
					key={index}
					day={day}
					picked={day === value}
					disabled={beforeMin(day, min)}
					onPick={onChange}
				/>
			))}
		</tr>
	);
}

/**
 * Whether a cell's day is before `min`, out of reach; a blank is not. Days compare as their text
 * does.
 *   ("2026-10-23", "2026-10-24") → true;  ("2026-10-24", "2026-10-24") → false;  (null, …) → false
 */
function beforeMin(day: string | null, min: string): boolean {
	if (day === null) return false;
	return day < min;
}

/** A day to pick, filled while picked and faint while out of reach; a blank for none. */
function Day({
	day,
	picked,
	disabled,
	onPick,
}: {
	day: string | null;
	picked: boolean;
	disabled: boolean;
	onPick(day: string): void;
}) {
	if (day === null) return <td />;

	/** The day's date, the number after its month: "2026-10-09" → 9. */
	const date = Number(day.slice("YYYY-MM-".length));

	return (
		<td>
			<button
				type="button"
				data-track="calendar-day"
				aria-pressed={picked}
				disabled={disabled}
				onClick={() => onPick(day)}
				className="flex size-8 w-full items-center justify-center rounded-sm text-body-sm text-ink tabular-nums hover:bg-hairline-soft aria-pressed:bg-primary aria-pressed:text-on-primary disabled:pointer-events-none disabled:text-faint"
			>
				{date}
			</button>
		</td>
	);
}
