import { safeAsync } from "@xhire/common";
import { z } from "zod";

/**
 * The calendar visitors book a demo on, cal.com/neuodev/chat, read through Cal.com's public API
 * (no key: both endpoints are open, and the slots one allows any origin, so the browser calls
 * it directly). We draw the booker ourselves rather than embed Cal.com's, whose package is
 * AGPL; picking a time hands off to Cal.com's own page to confirm.
 */
export const CAL = { username: "neuodev", event: "chat", page: "https://cal.com/neuodev/chat" };

const API = "https://api.cal.com/v2";

/**
 * The event is read while the landing page renders, uncached, so a slow Cal.com must not hold
 * the page: past this, the booker gives way to a plain link to Cal.com.
 */
const TIMEOUT = 2000;

/**
 * Cal.com's responses carry many more fields than we read, and add new ones over time, so these
 * schemas are not strict: they check only what the booker uses.
 */
const EventSchema = z.object({
	data: z.array(
		z.object({
			lengthInMinutes: z.number(),
			lengthInMinutesOptions: z.array(z.number()),
			users: z.array(z.object({ name: z.string(), avatarUrl: z.string().nullable() })),
		}),
	),
});

const SlotsSchema = z.object({
	data: z.record(z.string(), z.array(z.object({ start: z.string() }))),
});

export type Event = {
	host: { name: string; avatar: string | null };
	/** The meeting lengths a visitor may pick, in minutes, and the one picked first. */
	lengths: number[];
	length: number;
};

/**
 * Free start times by day: "2026-10-12" → ["2026-10-12T09:00:00.000+03:00", …], in the
 * visitor's time zone. Days with nothing free are absent.
 */
export type Slots = Record<string, string[]>;

/**
 * The event's host and lengths, or null when Cal.com can't be reached. An event with a single
 * length lists no options, so its own length is the only one.
 * Example: Quick Chat lists [15, 30, 60] and defaults to 30.
 */
export async function getEvent(): Promise<Event | null> {
	const reply = await request({
		path: `/event-types?username=${CAL.username}&eventSlug=${CAL.event}`,
		version: "2024-06-14",
		schema: EventSchema,
	});
	const event = reply?.data.at(0);
	const host = event?.users.at(0);
	if (!event || !host) return null;
	const options = event.lengthInMinutesOptions;
	return {
		host: { name: host.name, avatar: host.avatarUrl },
		lengths: options.length > 0 ? options : [event.lengthInMinutes],
		length: event.lengthInMinutes,
	};
}

/**
 * A month's free slots for a meeting of `length` minutes, or null when Cal.com can't be reached.
 * `month` is "2026-10"; Cal.com leaves out the past, so the current month starts from now.
 */
export async function getSlots({
	month,
	length,
	timeZone,
}: {
	month: string;
	length: number;
	timeZone: string;
}): Promise<Slots | null> {
	const query = new URLSearchParams({
		username: CAL.username,
		eventTypeSlug: CAL.event,
		start: `${month}-01`,
		end: `${month}-${String(daysIn(month)).padStart(2, "0")}`,
		timeZone,
		duration: String(length),
	});
	const reply = await request({
		path: `/slots?${query}`,
		version: "2024-09-04",
		schema: SlotsSchema,
	});
	if (!reply) return null;

	return Object.fromEntries(
		Object.entries(reply.data).map(([day, slots]) => [day, slots.map(({ start }) => start)]),
	);
}

/** Cal.com's reply at `path`, checked against `schema`, or null when it fails or takes too long. */
async function request<T>({
	path,
	version,
	schema,
}: {
	path: string;
	version: string;
	schema: z.ZodType<T>;
}): Promise<T | null> {
	const result = await safeAsync(async () => {
		const response = await fetch(`${API}${path}`, {
			headers: { "cal-api-version": version },
			signal: AbortSignal.timeout(TIMEOUT),
		});
		return schema.parse(await response.json());
	});
	if (result.errored()) return null;
	return result.unwrap();
}

/**
 * The Cal.com page that confirms a slot, opened on that day and time.
 * Example: a 30-minute slot at 9:00 Cairo time on 12 October 2026 opens
 * cal.com/neuodev/chat?duration=30&month=2026-10&date=2026-10-12&slot=2026-10-12T06%3A00%3A00.000Z
 */
export function bookingLink({ slot, length }: { slot: string; length: number }): string {
	const day = slot.slice(0, 10);
	const query = new URLSearchParams({
		duration: String(length),
		month: day.slice(0, 7),
		date: day,
		slot: new Date(slot).toISOString(),
	});
	return `${CAL.page}?${query}`;
}

/** The days in a month. Example: "2026-02" has 28, "2026-10" has 31. */
export function daysIn(month: string): number {
	// Day 0 of the next month is this month's last day (Date's months count from 0).
	return new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
}
