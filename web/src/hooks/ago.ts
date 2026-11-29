"use client";

import { msOf } from "@xhire/common";
import { useLocale, useNow } from "next-intl";

/** A day: when a browser or an app was last used is told to the day. */
const DAY_MS = msOf("1d");

/**
 * How long ago a time was, to the day, in the page's language with Western digits (-u-nu-latn).
 * A time just after this computer's clock, which runs a little behind the server's, is today.
 *   3 hours ago → "today";  30 hours ago → "yesterday";  3 days ago → "3 days ago"
 */
export function useDaysAgo(at: number): string {
	const now = useNow();
	const locale = useLocale();
	/**
	 * Whole days ago, never below 0: 30 hours → floor(30 / 24) = 1; a time 2 s ahead of this
	 * clock → max(0, floor(−0.00002)) = max(0, −1) = 0.
	 */
	const days = Math.max(0, Math.floor((now.getTime() - at) / DAY_MS));
	/** In the page's language with Western digits, "yesterday" for −1 day (numeric: auto). */
	const format = new Intl.RelativeTimeFormat(`${locale}-u-nu-latn`, { numeric: "auto" });
	return format.format(-days, "day");
}
