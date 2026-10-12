"use client";

import { cx } from "class-variance-authority";
import { Phone } from "lucide-react";
import { useTranslations } from "next-intl";

import { clamp, ease, glide, phase, seeded, voice } from "@/components/landing/motion";
import { amount, START } from "@/components/landing/prices";
import { Avatar } from "@/components/landing/scenes/avatar";
import { type SceneProps, useFlow } from "@/components/landing/scenes/scene";

/**
 * The video's calls scene (video/src/projects/explainer/components/calls), laid out for Arabic:
 * the call card on the right, and the line queuing for it from its left edge, running off the
 * stage (mirrored in English).
 */

/**
 * The card, with its label over a hairline, and the seat in it on the line's centre line, so a
 * person glides straight across into it, growing to the seat's size. With the count above it,
 * the card is centred in the stage: from the count's top at 92 to the card's bottom at 388.
 */
const CARD = { x: 360, y: 152, width: 180, height: 236, header: 40 };
const SEAT = { x: CARD.x + CARD.width / 2, y: CARD.y + 100, size: 64 };

/** The line: its front person's centre, the spacing, each person's size and how many are drawn. */
const LINE = { front: 314, gap: 46, size: 36, drawn: 9 };

/**
 * One call's beats, in seconds: a new call every `period`; the person takes `go` to reach the
 * seat and `leave` to rise out at the end. In between, the call's clock runs its 15 minutes.
 * Example: 2.6 - 0.5 - 0.35 = 1.75 s on screen for each 15-minute call.
 */
const CALL = { period: 2.6, go: 0.5, leave: 0.35, minutes: 15 };

/**
 * As a call starts, the line moves up a place, front first: each place starts `step` later
 * than the one ahead of it and takes `length`.
 */
const RIPPLE = { after: 0.1, step: 0.04, length: 0.5 };

/** Whoever the screening passed gets a call: the count runs to the funnel's screening calls. */
const CALLED = START.call;

const BARS = Array.from({ length: 9 }, (_, order) => order);

/**
 * The scene runs this far ahead of the clock, so it opens on a call already under way, and the
 * reduced-motion still (3 s) lands mid-call rather than mid-glide.
 */
const LEAD = 1;

/**
 * Where the calls are at `time`: which call is on (one a period, from 0) and how many seconds
 * in it is. Example: at 3 s, call 1 is on, 1.4 s in ((3 + 1) - 1 × 2.6), its ring half full.
 */
function beat(time: number) {
	const call = Math.floor((time + LEAD) / CALL.period);
	return { call, into: time + LEAD - call * CALL.period };
}

/** How far the call on has run, 0 to 1: from the person sitting down to getting up. */
function elapsed(into: number): number {
	return clamp((into - CALL.go) / (CALL.period - CALL.go - CALL.leave));
}

function live(into: number): boolean {
	return into >= CALL.go && into < CALL.period - CALL.leave;
}

/**
 * Step 4: the line of candidates waits for one screening call card. One by one, the person at
 * the front sits in it for their 15 minutes and leaves, and the line moves up a place, while the
 * count of those called climbs.
 */
export function Call({ p, time }: SceneProps) {
	const { call, into } = beat(time);
	const shown = ease(phase({ value: p, at: 0, length: 0.2 }));
	const waiting = Array.from({ length: LINE.drawn }, (_, place) => call + 1 + place);

	return (
		<div className="absolute inset-0" style={{ opacity: shown }}>
			<Line waiting={waiting} call={call} into={into} />
			<Card into={into} time={time} />
			<Count called={(call % CALLED) + 1} />
			<Caller person={call} into={into} />
		</div>
	);
}

/** The people waiting, fading out toward the far end of the line. */
function Line({ waiting, call, into }: { waiting: number[]; call: number; into: number }) {
	const { dir } = useFlow();
	const fade = dir === "rtl" ? "90deg" : "270deg";

	return (
		<div
			className="absolute inset-0"
			style={{ maskImage: `linear-gradient(${fade}, transparent, #000 40%)` }}
		>
			{waiting.map((person) => (
				<Waiting key={person} person={person} call={call} into={into} />
			))}
		</div>
	);
}

/**
 * One person in line. As the call ahead of them starts they move up from their place to the
 * next one. Example: with call 4 on, person 6 stands 2 places back, moving to 1.
 */
function Waiting({ person, call, into }: { person: number; call: number; into: number }) {
	const { mirror } = useFlow();
	const ahead = person - call;
	const moved = glide(
		phase({ value: into, at: RIPPLE.after + (ahead - 1) * RIPPLE.step, length: RIPPLE.length }),
	);
	const centre = LINE.front - (ahead - moved) * LINE.gap;

	return (
		<div
			className="absolute"
			style={{
				left: mirror({ x: centre - LINE.size / 2, width: LINE.size }),
				top: SEAT.y - LINE.size / 2,
				width: LINE.size,
				height: LINE.size,
			}}
		>
			<Avatar dark={dark(person)} className="size-full" />
		</div>
	);
}

/** About a third of the crowd is drawn darker, the same people every lap. */
function dark(person: number): boolean {
	return seeded(person * 5.3) < 0.35;
}

/**
 * Whoever is on the call: they glide from the front of the line into the seat, sit through the
 * call while a ring fills around them, then rise out.
 */
function Caller({ person, into }: { person: number; into: number }) {
	const { mirror } = useFlow();
	const moved = glide(clamp(into / CALL.go));
	const leave = phase({ value: into, at: CALL.period - CALL.leave, length: CALL.leave });
	const centre = LINE.front + (SEAT.x - LINE.front) * moved;
	const size = LINE.size + (SEAT.size - LINE.size) * moved;

	return (
		<div
			className="absolute"
			style={{
				left: mirror({ x: centre - size / 2, width: size }),
				top: SEAT.y - size / 2 - leave * 28,
				width: size,
				height: size,
				opacity: 1 - leave,
			}}
		>
			<Avatar dark={dark(person)} className="size-full" />
			<Ring done={elapsed(into)} />
		</div>
	);
}

/** An ink ring around the caller, filling clockwise from the top as the call runs. */
function Ring({ done }: { done: number }) {
	if (done <= 0) return null;

	return (
		<svg aria-hidden viewBox="0 0 48 48" overflow="visible" className="absolute inset-0 size-full">
			<circle
				cx={24}
				cy={24}
				r={29}
				fill="none"
				strokeWidth={2}
				strokeLinecap="round"
				pathLength={1}
				strokeDasharray={1}
				strokeDashoffset={1 - done}
				transform="rotate(-90 24 24)"
				className="stroke-ink"
			/>
		</svg>
	);
}

/**
 * The call card: its label, an empty dashed seat between calls, the caller's voice and the
 * call's clock.
 */
function Card({ into, time }: { into: number; time: number }) {
	const t = useTranslations("journey.call");
	const { dir, mirror } = useFlow();

	return (
		<div
			dir={dir}
			className="absolute rounded-lg border border-hairline bg-canvas-elevated shadow-float"
			style={{
				left: mirror({ x: CARD.x, width: CARD.width }),
				top: CARD.y,
				width: CARD.width,
				height: CARD.height,
			}}
		>
			<div
				className="flex items-center justify-between border-b border-hairline px-3.5 text-body-sm text-mute"
				style={{ height: CARD.header }}
			>
				{t("label")}
				<Phone className="size-3.5" aria-hidden />
			</div>
			<Seat into={into} />
			<Voice on={live(into)} time={time} />
			<Clock into={into} />
		</div>
	);
}

/** The empty seat: a dashed circle, hidden while someone sits in it. */
function Seat({ into }: { into: number }) {
	if (into > CALL.go - 0.1 && into < CALL.period - CALL.leave / 2) return null;

	return (
		<span
			className="absolute rounded-full border-2 border-dashed border-hairline"
			style={{
				left: CARD.width / 2 - SEAT.size / 2,
				top: SEAT.y - CARD.y - SEAT.size / 2,
				width: SEAT.size,
				height: SEAT.size,
			}}
		/>
	);
}

/** The caller's voice: still stubs between calls, moving while one is on. */
function Voice({ on, time }: { on: boolean; time: number }) {
	return (
		<span
			dir="ltr"
			className="absolute inset-x-0 flex h-7 items-center justify-center gap-[4px]"
			style={{ top: SEAT.y - CARD.y + 46 }}
		>
			{BARS.map((bar) => (
				<Bar key={bar} order={bar} time={time} on={on} />
			))}
		</span>
	);
}

function Bar({ order, time, on }: { order: number; time: number; on: boolean }) {
	const height = 6 + Number(on) * voice({ order, time });
	return <i className="w-1 rounded-full bg-ink" style={{ height }} />;
}

/** The call's clock, running from 00:00 to 15:00 over each call; faint at 00:00 between calls. */
function Clock({ into }: { into: number }) {
	const on = live(into);
	const seconds = on ? elapsed(into) * CALL.minutes * 60 : 0;

	return (
		<span
			dir="ltr"
			className={cx(
				"absolute inset-x-0 bottom-4 text-center text-heading-lg tabular-nums",
				tone(on),
			)}
		>
			{clock(seconds)}
		</span>
	);
}

function tone(on: boolean): string {
	if (on) return "text-ink";
	return "text-faint";
}

/**
 * Seconds as a call clock, minutes and seconds with two digits each.
 * Example: 0 is "00:00", 450 is "07:30", 900 is "15:00".
 */
function clock(seconds: number): string {
	const minutes = Math.floor(seconds / 60);
	const rest = Math.floor(seconds % 60);
	return `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

/** How many have been called, over the card's outer edge: one more as each person sits down. */
function Count({ called }: { called: number }) {
	const t = useTranslations("journey.call");
	const { dir, mirror } = useFlow();

	return (
		<div
			dir={dir}
			className="absolute flex flex-col items-start"
			style={{
				left: mirror({ x: CARD.x, width: CARD.width }),
				top: CARD.y - 60,
				width: CARD.width,
			}}
		>
			<b dir="ltr" className="font-mono text-2xl leading-tight font-medium text-ink tabular-nums">
				{amount.format(called)} / {amount.format(CALLED)}
			</b>
			<span className="text-body-sm text-mute">{t("called")}</span>
		</div>
	);
}
