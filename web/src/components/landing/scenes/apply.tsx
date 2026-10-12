"use client";

import { useTranslations } from "next-intl";

import {
	along,
	ease,
	glide,
	type Path,
	phase,
	pick,
	seeded,
	smooth,
} from "@/components/landing/motion";
import { START } from "@/components/landing/prices";
import { CHANNELS, Channel } from "@/components/landing/scenes/channels";
import type { SceneProps } from "@/components/landing/scenes/scene";

const APPLICANTS = START.applied;
const INBOX = { x: 280, y: 300, ring: 90 };
const TONES = ["fill-mute", "fill-mute", "fill-faint", "fill-body"];

/** The applicants, each on its own curve from the channel it saw the job on into the count. */
const DROPS = Array.from({ length: 140 }, (_, order) => {
	const channel = CHANNELS.at(order % CHANNELS.length);
	if (!channel) throw new Error("No channel to apply from");
	const start = channel.x + (seeded(order * 1.3) - 0.5) * 70;
	const angle = (seeded(order * 2.1) - 0.5) * 1.6 + (channel.x - INBOX.x) / 260;
	const end = { x: INBOX.x + Math.sin(angle) * 80, y: INBOX.y - Math.cos(angle) * 80 };
	const path: Path = {
		from: { x: start, y: 74 },
		c1: { x: start + (seeded(order * 3.7) - 0.5) * 60, y: 150 + seeded(order * 4.1) * 40 },
		c2: { x: end.x + (end.x - INBOX.x) * 0.8, y: end.y - 70 - seeded(order * 5.3) * 30 },
		to: end,
	};
	return {
		order,
		path,
		speed: 0.3 + seeded(order * 6.7) * 0.25,
		offset: seeded(order * 7.9),
		size: 1.6 + seeded(order * 8.3) * 1.6,
		tone: pick({ list: TONES, seed: order * 9.7 }),
		// The crowd thickens as the step plays: a drop joins once the density passes this.
		joins: seeded(order * 10.1),
	};
});

type Drop = (typeof DROPS)[number];

/** Step 2: applicants pour in from every channel, and the count climbs as they land. */
export function Apply({ p, time }: SceneProps) {
	const t = useTranslations("journey");
	const count = Math.round(APPLICANTS * glide(phase({ value: p, at: 0.08, length: 0.62 })));
	const density = 0.12 + 0.88 * smooth(p / 0.45) - 0.6 * smooth((p - 0.75) / 0.2);
	const pulse = (time * 1.1) % 1;
	const arrived = ease(phase({ value: p, at: 0, length: 0.15 }));
	const circumference = 2 * Math.PI * INBOX.ring;

	return (
		<>
			{CHANNELS.map((channel) => (
				<Channel
					key={channel.id}
					id={channel.id}
					style={{
						left: channel.x - 75,
						top: 24,
						opacity: arrived,
						translate: `0 ${(arrived - 1) * 10}px`,
					}}
				/>
			))}
			<svg aria-hidden viewBox="0 0 560 480" className="absolute inset-0">
				<circle
					cx={INBOX.x}
					cy={INBOX.y}
					r={INBOX.ring}
					fill="none"
					strokeWidth={3}
					className="stroke-hairline-soft"
				/>
				<circle
					cx={INBOX.x}
					cy={INBOX.y}
					r={INBOX.ring}
					fill="none"
					strokeWidth={3}
					strokeLinecap="round"
					strokeDasharray={circumference}
					strokeDashoffset={circumference * (1 - count / APPLICANTS)}
					transform={`rotate(-90 ${INBOX.x} ${INBOX.y})`}
					className="stroke-ink"
				/>
				<circle
					cx={INBOX.x}
					cy={INBOX.y}
					r={76 + pulse * 34}
					fill="none"
					className="stroke-ink"
					strokeOpacity={0.14 * (1 - pulse) * arrived}
				/>
				{DROPS.map((drop) => (
					<Applicant key={drop.order} drop={drop} time={time} density={density} />
				))}
			</svg>
			<div className="absolute top-[225px] left-[205px] flex size-[150px] flex-col items-center justify-center rounded-full border border-hairline bg-canvas-elevated shadow-float">
				<b className="font-mono text-[42px] leading-none font-medium tracking-tight text-ink">
					{count}
				</b>
				<span className="mt-1.5 text-body-md text-mute">{t("applicants")}</span>
			</div>
		</>
	);
}

function Applicant({ drop, time, density }: { drop: Drop; time: number; density: number }) {
	if (drop.joins > density) return null;
	const t = (time * drop.speed + drop.offset) % 1;
	const { x, y } = along({ path: drop.path, t: smooth(t) * 0.6 + t * 0.4 });
	const opacity = Math.min(1, t * 8, (1 - t) * 6);
	return <circle cx={x} cy={y} r={drop.size} className={drop.tone} opacity={opacity} />;
}
