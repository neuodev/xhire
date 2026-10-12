"use client";

import { type RefObject, useEffect, useRef, useState } from "react";

import { type Event, getSlots } from "@/components/landing/booking/cal";
import { Host } from "@/components/landing/booking/host";
import { Month } from "@/components/landing/booking/month";
import { type Loaded, type Place, usePlace } from "@/components/landing/booking/place";
import { Times } from "@/components/landing/booking/times";
import { useVisible } from "@/hooks/visible";

/**
 * A booker in Cal.com's shape, drawn in ours: the host and the call's length, the month with its
 * free days, and the chosen day's free times, each opening Cal.com to confirm. It rises in the
 * first time it scrolls into view.
 */
export function Booker({ event }: { event: Event }) {
	const box = useRef<HTMLDivElement>(null);
	const seen = useSeen(box);
	const place = usePlace();
	const [length, setLength] = useState(event.length);
	const [picked, setPicked] = useState<{ month?: string; day?: string }>({});
	const month = picked.month ?? place?.month;
	const loaded = useSlots({ month, length, place });
	const day = chosen({ loaded, day: picked.day });

	return (
		<div
			ref={box}
			className="mx-auto grid w-full max-w-5xl overflow-hidden rounded-lg border border-hairline bg-canvas-elevated shadow-float transition-[opacity,translate] duration-700 lg:grid-cols-[240px_1fr_260px]"
			style={{ opacity: Number(seen), translate: `0 ${seen ? 0 : 24}px` }}
		>
			<Host event={event} length={length} onLength={setLength} place={place} />
			<Month
				place={place}
				month={month}
				loaded={loaded}
				day={day}
				onMonth={(next) => setPicked({ month: next })}
				onDay={(next) => setPicked({ month, day: next })}
			/>
			<Times loaded={loaded} day={day} length={length} place={place} />
		</div>
	);
}

/** Shown once on screen, and from then on, so it rises in only once. */
function useSeen(box: RefObject<HTMLDivElement | null>): boolean {
	const visible = useVisible(box);
	const [seen, setSeen] = useState(false);
	useEffect(() => {
		if (visible) setSeen(true);
	}, [visible]);
	return seen;
}

/**
 * The month's free slots, fetched again when the month, length or place changes. A reply that
 * lands after the visitor moved on is dropped.
 */
function useSlots({
	month,
	length,
	place,
}: {
	month: string | undefined;
	length: number;
	place: Place | null;
}): Loaded {
	const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });

	useEffect(() => {
		if (!month || !place) return;
		let current = true;
		setLoaded({ state: "loading" });
		void getSlots({ month, length, timeZone: place.timeZone }).then((slots) => {
			if (!current) return;
			setLoaded(slots ? { state: "ready", slots } : { state: "failed" });
		});
		return () => {
			current = false;
		};
	}, [month, length, place]);

	return loaded;
}

/**
 * The day whose times show: the picked one while it has free times, else the month's first free
 * day. Example: the 14th is picked, then 1h leaves it full, so the first day with an hour free shows.
 */
function chosen({ loaded, day }: { loaded: Loaded; day: string | undefined }): string | null {
	if (loaded.state !== "ready") return null;
	if (day && loaded.slots[day]) return day;
	return Object.keys(loaded.slots).sort().at(0) ?? null;
}
