import { cx } from "class-variance-authority";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Skeleton } from "@/components/common/skeleton";
import { daysIn } from "@/components/landing/booking/cal";
import { type Loaded, type Place, useTag, utc } from "@/components/landing/booking/place";

/** How far ahead a visitor may page: this month and the next two. */
const AHEAD = 2;

/** 4 October 2026 is a Sunday, the day the host's week starts on. */
const WEEK = Array.from(
	{ length: 7 },
	(_, index) => `2026-10-${String(4 + index).padStart(2, "0")}`,
);

type Props = {
	place: Place | null;
	month: string | undefined;
	loaded: Loaded;
	day: string | null;
	onMonth(month: string): void;
	onDay(day: string): void;
};

/** The month's free days, filled, under its name and the arrows that page through it. */
export function Month({ place, month, ...props }: Props) {
	if (!place || !month) return <Placeholder />;

	return (
		<div className="p-6">
			<Bar place={place} month={month} onMonth={props.onMonth} />
			<Weekdays />
			<Days place={place} month={month} {...props} />
		</div>
	);
}

function Placeholder() {
	return (
		<div className="p-6">
			<Skeleton className="h-6 w-32" />
			<Skeleton className="mt-8 h-64 w-full rounded-md" />
		</div>
	);
}

function Bar({
	place,
	month,
	onMonth,
}: {
	place: Place;
	month: string;
	onMonth(month: string): void;
}) {
	const t = useTranslations("booking");
	const tag = useTag();
	const name = new Intl.DateTimeFormat(tag, { month: "long", year: "numeric", timeZone: "UTC" });

	return (
		<div className="mb-4 flex items-center justify-between">
			<h3 className="text-body-lg font-semibold text-ink">{name.format(utc(`${month}-01`))}</h3>
			<div className="flex gap-1">
				<Arrow
					label={t("previous")}
					track="previous-month"
					disabled={month <= place.month}
					onClick={() => onMonth(shift({ month, by: -1 }))}
				>
					<ChevronRight className="size-4 ltr:-scale-x-100" aria-hidden />
				</Arrow>
				<Arrow
					label={t("next")}
					track="next-month"
					disabled={month >= shift({ month: place.month, by: AHEAD })}
					onClick={() => onMonth(shift({ month, by: 1 }))}
				>
					<ChevronLeft className="size-4 ltr:-scale-x-100" aria-hidden />
				</Arrow>
			</div>
		</div>
	);
}

function Arrow({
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
		<button
			type="button"
			aria-label={label}
			data-track={track}
			disabled={disabled}
			onClick={onClick}
			className="grid size-8 place-items-center rounded-pill text-body hover:bg-hairline-soft hover:text-ink disabled:opacity-30"
		>
			{children}
		</button>
	);
}

/** A month moved by `by` months. Example: "2026-12" by 1 is "2027-01". */
function shift({ month, by }: { month: string; by: number }): string {
	const date = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + by));
	return date.toISOString().slice(0, 7);
}

function Weekdays() {
	const tag = useTag();
	const format = new Intl.DateTimeFormat(tag, { weekday: "short", timeZone: "UTC" });

	return (
		<div className="mb-1 grid grid-cols-7 text-center text-body-sm text-mute">
			{WEEK.map((day) => (
				<span key={day} className="py-2">
					{format.format(utc(day))}
				</span>
			))}
		</div>
	);
}

/**
 * The month's days under their weekdays, the 1st starting in its own column.
 * Example: October 2026 starts on a Thursday, the fifth column.
 */
function Days({
	place,
	month,
	loaded,
	day,
	onDay,
}: Omit<Props, "onMonth"> & { place: Place; month: string }) {
	const t = useTranslations("booking");
	const start = utc(`${month}-01`).getUTCDay() + 1;
	const days = Array.from(
		{ length: daysIn(month) },
		(_, index) => `${month}-${String(index + 1).padStart(2, "0")}`,
	);

	return (
		<div className="grid grid-cols-7 gap-1.5" aria-busy={loaded.state === "loading"}>
			<Announce loaded={loaded} text={t("loading")} />
			{days.map((date, index) => (
				<Day
					key={date}
					date={date}
					column={index === 0 ? start : undefined}
					tone={tone({ loaded, date, day })}
					today={date === place.today}
					onDay={onDay}
				/>
			))}
		</div>
	);
}

function Announce({ loaded, text }: { loaded: Loaded; text: string }) {
	if (loaded.state !== "loading") return null;
	return <span className="sr-only">{text}</span>;
}

type Tone = "loading" | "chosen" | "free" | "taken";

function tone({ loaded, date, day }: { loaded: Loaded; date: string; day: string | null }): Tone {
	if (loaded.state === "loading") return "loading";
	if (date === day) return "chosen";
	if (loaded.state === "ready" && loaded.slots[date]) return "free";
	return "taken";
}

/** Free days are filled and bold, the chosen one ink, the rest plain; while loading they pulse. */
const TONES: Record<Tone, string> = {
	loading: "animate-pulse bg-hairline-soft text-faint",
	chosen: "bg-primary font-medium text-on-primary",
	free: "bg-hairline-soft font-medium text-ink hover:ring-1 hover:ring-ink",
	taken: "text-mute",
};

function Day({
	date,
	column,
	tone,
	today,
	onDay,
}: {
	date: string;
	column: number | undefined;
	tone: Tone;
	today: boolean;
	onDay(day: string): void;
}) {
	return (
		<button
			type="button"
			disabled={tone !== "free" && tone !== "chosen"}
			aria-pressed={tone === "chosen"}
			data-track="pick-day"
			onClick={() => onDay(date)}
			className={cx(
				"relative grid aspect-square place-items-center rounded-md text-body-md transition-colors",
				TONES[tone],
			)}
			style={{ gridColumnStart: column }}
		>
			{Number(date.slice(8))}
			<Today show={today} />
		</button>
	);
}

function Today({ show }: { show: boolean }) {
	if (!show) return null;
	return <span className="absolute bottom-1.5 size-1 rounded-full bg-current" />;
}
