"use client";

import { Dialog } from "@base-ui/react/dialog";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { dayOf, dayTimes, momentOf, type Schedule, scheduleFrom } from "@/blog/schedule";
import { Button } from "@/components/common/button";
import { Calendar } from "@/components/common/calendar";
import { dialogBackdrop, dialogPopup } from "@/components/common/dialog";
import { Select } from "@/components/common/select";

/**
 * Schedules the post, in a dialog: a day on the calendar and a time of it, on the half hour, in
 * the writer's own time zone, which it names. It opens on the post's schedule when it has one,
 * else on tomorrow at 9:00; a time already past today is not offered. Schedule publishes the
 * drafts as they stand, to go public then (onSchedule, with the moment); until then the blog
 * does not show the post, or shows the version it had.
 *   Tomorrow, 09:00 → "Goes public on Saturday, October 31 at 9:00 AM (Africa/Cairo)."
 */
export function ScheduleDialog({
	open,
	publishAt,
	busy,
	onSchedule,
	onClose,
}: {
	open: boolean;
	/** When the post is public from, scheduled or not; null while it is unpublished. */
	publishAt: number | null;
	busy: boolean;
	onSchedule(moment: number): void;
	onClose(): void;
}) {
	const t = useTranslations("admin.blog.editor.scheduling");

	/** Closing the dialog (Escape, the backdrop) tells Publish; it opens only from its chevron. */
	function onOpenChange(next: boolean) {
		if (!next) onClose();
	}

	/**
	 * The picker's key, which changes each time the dialog opens or closes, so it opens afresh on
	 * the post's schedule as it is then: "true", then "false".
	 */
	const opening = String(open);

	return (
		<Dialog.Root open={open} onOpenChange={onOpenChange}>
			<Dialog.Portal>
				<Dialog.Backdrop className={dialogBackdrop} />
				<Dialog.Popup className={dialogPopup}>
					<Dialog.Title className="text-heading-md text-ink">{t("title")}</Dialog.Title>
					<Picker
						key={opening}
						publishAt={publishAt}
						busy={busy}
						onSchedule={onSchedule}
						onClose={onClose}
					/>
				</Dialog.Popup>
			</Dialog.Portal>
		</Dialog.Root>
	);
}

/** The day, the time, when that is, and the buttons. */
function Picker({
	publishAt,
	busy,
	onSchedule,
	onClose,
}: {
	publishAt: number | null;
	busy: boolean;
	onSchedule(moment: number): void;
	onClose(): void;
}) {
	const t = useTranslations("admin.blog.editor.scheduling");
	const locale = useLocale();

	/**
	 * The moment the picker opened, kept as it was while it stays open, so what is past does not
	 * shift under the writer; and the day and time picked, starting on the post's schedule
	 * (scheduleFrom), else tomorrow at 9:00.
	 *   publishAt null, opened 24 October 2026 → { day: "2026-10-25", time: "09:00" }
	 */
	const [now] = useState(Date.now);
	const [picked, setPicked] = useState<Schedule>(() => scheduleFrom(publishAt, now));

	/** The first day the calendar offers: today, as the writer's clock has it. "2026-10-24" */
	const today = dayOf(now);

	/**
	 * The times the picked day still has, on the half hour: all of them on a day to come, those
	 * after now today.
	 *   "2026-10-25"                    → ["00:00", "00:30", …, "23:30"]
	 *   "2026-10-24", now 14:10 there   → ["14:30", "15:00", …, "23:30"]
	 *   "2026-10-24", now 23:40 there   → []
	 */
	const times = dayTimes().filter((time) => momentOf(picked.day, time) > now);

	/**
	 * The time it will go public at: the one picked while the day still has it, else the day's
	 * first left, else none (undefined), when today has no time left.
	 *   picked "09:00", times from "14:30" → "14:30";  times [] → undefined
	 */
	const time = times.includes(picked.time) ? picked.time : times.at(0);

	/** The writer's own time zone, which the time is in and the dialog names: "Africa/Cairo". */
	const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;

	/**
	 * Each time left, as the select offers it: its value, and its label as a clock in the page's
	 * language. "14:30" → { value: "14:30", label: "2:30 PM" }
	 */
	const options = times.map((each) => ({
		value: each,
		label: clockOf({ moment: momentOf(picked.day, each), locale }),
	}));

	/** A day picked on the calendar, its time kept, or moved to the day's first left if past. */
	function pickDay(day: string) {
		setPicked((current) => ({ ...current, day }));
	}

	/** A time picked in the select; null, nothing chosen, keeps the time it had. */
	function pickTime(chosen: string | null) {
		if (chosen !== null) setPicked((current) => ({ ...current, time: chosen }));
	}

	/** Schedules the post for the day and time picked; nothing while the day has no time left. */
	function schedule() {
		if (time !== undefined) onSchedule(momentOf(picked.day, time));
	}

	return (
		<>
			<Calendar value={picked.day} min={today} onChange={pickDay} />
			<div className="flex flex-col gap-2">
				<label htmlFor="schedule-time" className="text-body-sm text-mute">
					{t("time")}
				</label>
				<Select id="schedule-time" value={time ?? null} options={options} onChange={pickTime} />
			</div>
			<When day={picked.day} time={time} zone={zone} locale={locale} />
			<div className="flex justify-end gap-2">
				<Button variant="ghost" track="cancel-schedule-post" onClick={onClose}>
					{t("cancel")}
				</Button>
				<Button track="schedule-post" busy={busy} disabled={time === undefined} onClick={schedule}>
					{t("schedule")}
				</Button>
			</div>
		</>
	);
}

/**
 * When the post goes public, in words, with the time zone it is told in; that the day has no
 * time left, when it is today and too late.
 */
function When({
	day,
	time,
	zone,
	locale,
}: {
	day: string;
	time: string | undefined;
	zone: string;
	locale: string;
}) {
	const t = useTranslations("admin.blog.editor.scheduling");
	if (time === undefined) return <p className="text-body-sm text-error">{t("tooLate")}</p>;

	/**
	 * The moment it goes public, and its day in words, in the page's language, in Western digits.
	 *   ("2026-10-31", "09:00"), en → "Saturday, October 31"
	 */
	const moment = momentOf(day, time);
	const date = new Intl.DateTimeFormat(locale, {
		weekday: "long",
		month: "long",
		day: "numeric",
		numberingSystem: "latn",
	}).format(moment);
	return (
		<p className="text-body-sm text-body">
			{t("when", { date, time: clockOf({ moment, locale }), zone })}
		</p>
	);
}

/** A moment's time of day, in the page's language, in Western digits: "9:00 AM". */
function clockOf({ moment, locale }: { moment: number; locale: string }): string {
	return new Intl.DateTimeFormat(locale, {
		hour: "numeric",
		minute: "2-digit",
		numberingSystem: "latn",
	}).format(moment);
}
