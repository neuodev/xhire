import { useLocale } from "next-intl";
import { useEffect, useState } from "react";

import type { Slots } from "@/components/landing/booking/cal";

/** Where the visitor is: their time zone, today in it ("2026-10-09") and its month ("2026-10"). */
export type Place = { timeZone: string; today: string; month: string };

export type Loaded = { state: "loading" } | { state: "failed" } | { state: "ready"; slots: Slots };

/** Known only in the visitor's browser, so null on the server's render and set once mounted. */
export function usePlace(): Place | null {
	const [place, setPlace] = useState<Place | null>(null);
	useEffect(() => {
		const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
		const today = new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date());
		setPlace({ timeZone, today, month: today.slice(0, 7) });
	}, []);
	return place;
}

/** The page's language for dates and times, with Western digits in Arabic as everywhere else. */
export function useTag(): string {
	return `${useLocale()}-u-nu-latn`;
}

/** A date at midnight UTC, so formatting it with `timeZone: "UTC"` gives back the same day. */
export function utc(day: string): Date {
	return new Date(`${day}T00:00:00Z`);
}
