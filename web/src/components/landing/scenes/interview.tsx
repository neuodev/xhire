"use client";

import { useTranslations } from "next-intl";

import { ease, phase, seeded, smooth } from "@/components/landing/motion";
import { type SceneProps, useFlow } from "@/components/landing/scenes/scene";
import { Mark } from "@/components/logo";

const HUB = { x: 280, y: 190 };
const RINGS = [
	{ radius: 70, count: 10 },
	{ radius: 116, count: 16 },
	{ radius: 162, count: 24 },
];
// The five who come out best, by their order from the hub out.
const BEST = new Set([2, 13, 21, 34, 45]);

// Fifty calls in three rings around the assistant, nearest first, so they light up outward.
const CALLS = RINGS.flatMap(({ radius, count }, ring) =>
	Array.from({ length: count }, (_, slot) => {
		const angle = (slot / count) * Math.PI * 2 + ring * 0.35 - Math.PI / 2;
		return { x: HUB.x + Math.cos(angle) * radius * 1.12, y: HUB.y + Math.sin(angle) * radius };
	}),
)
	.sort((a, b) => Math.hypot(a.x - HUB.x, a.y - HUB.y) - Math.hypot(b.x - HUB.x, b.y - HUB.y))
	.map((spot, order) => ({ ...spot, order, best: BEST.has(order) }));

type Call = (typeof CALLS)[number];

const BARS = Array.from({ length: 14 }, (_, order) => order);

// Step 5: the assistant takes call after call at once, one of them heard up front, until all
// fifty are done and the best five stand out in blue.
export function Interview({ p, time }: SceneProps) {
	const live = Math.round(CALLS.length * ease(phase({ value: p, at: 0, length: 0.5 })));
	const picked = smooth((p - 0.6) / 0.14);

	return (
		<>
			<svg aria-hidden viewBox="0 0 560 480" className="absolute inset-0">
				{CALLS.map((call) => (
					<Caller key={call.order} call={call} live={live} picked={picked} time={time} />
				))}
			</svg>
			<span className="absolute top-[164px] left-[254px] grid size-13 place-items-center rounded-full bg-primary shadow-float">
				<Mark inverted className="h-6" />
			</span>
			<Heard p={p} time={time} />
		</>
	);
}

// A call: a spoke from the assistant and the candidate on it, ringing while they speak, faded
// or lifted in blue once the five are picked.
function Caller({
	call,
	live,
	picked,
	time,
}: {
	call: Call;
	live: number;
	picked: number;
	time: number;
}) {
	if (call.order >= live) return null;
	const lit = call.best && picked > 0.3;
	const speaking = (time * 0.8 + seeded(call.order) * 3) % 1;
	const talking =
		picked < 0.5 && seeded(call.order * 3 + Math.floor(time * 0.8 + seeded(call.order) * 3)) < 0.35;
	const opacity = call.best ? 1 : 1 - 0.75 * picked;

	return (
		<g opacity={opacity}>
			<line
				x1={HUB.x}
				y1={HUB.y}
				x2={call.x}
				y2={call.y}
				className={lit ? "stroke-link-soft" : "stroke-hairline"}
				opacity={call.best ? 1 : 1 - picked}
			/>
			<g transform={`translate(${call.x} ${call.y}) scale(${call.best ? 1 + 0.3 * picked : 1})`}>
				<circle
					r={11 + speaking * 10}
					fill="none"
					className="stroke-ink"
					opacity={talking ? (1 - speaking) * 0.4 : 0}
				/>
				<circle
					r={11}
					strokeWidth={lit ? 2 : 1}
					className={lit ? "fill-link-soft stroke-link" : "fill-canvas-elevated stroke-faint"}
				/>
				<circle cy={-2.5} r={3.6} className="fill-faint" />
				<path d="M-6.5 7.5a6.5 5.5 0 0 1 13 0" className="fill-faint" />
			</g>
		</g>
	);
}

// The call heard up front: the assistant asking, in Arabic then English, over its voice.
function Heard({ p, time }: SceneProps) {
	const t = useTranslations("journey");
	const { dir } = useFlow();
	const entered = ease(phase({ value: p, at: 0.12, length: 0.2 }));
	const language = Math.floor(time / 3.2) % 2 === 0 ? "ar" : "en";

	return (
		<div
			dir={dir}
			className="absolute top-96 left-20 flex h-18 w-[400px] items-center gap-3 rounded-lg border border-hairline bg-canvas-elevated px-4 shadow-float"
			style={{
				opacity: entered * (1 - 0.9 * smooth((p - 0.62) / 0.12)),
				translate: `0 ${(1 - entered) * 20}px`,
			}}
		>
			<span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary">
				<Mark inverted className="h-4.5" />
			</span>
			<span className="min-w-0 flex-1">
				<span className="block text-[11px] text-mute">{t("voice")}</span>
				<span dir={language === "ar" ? "rtl" : "ltr"} className="block text-body-md text-ink">
					{t(`questions.${language}`)}
				</span>
			</span>
			<span className="flex h-7 items-center gap-[3px]">
				{BARS.map((bar) => (
					<Bar key={bar} order={bar} time={time} />
				))}
			</span>
		</div>
	);
}

function Bar({ order, time }: { order: number; time: number }) {
	const height = 6 + Math.abs(Math.sin(time * 7 + order * 0.7) * Math.sin(time * 2.3 + order)) * 20;
	return <i className="w-[3px] rounded-full bg-ink" style={{ height }} />;
}
