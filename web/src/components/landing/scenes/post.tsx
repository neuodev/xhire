"use client";

import { cx } from "class-variance-authority";
import { Check, Copy, Link2 } from "lucide-react";
import { useTranslations } from "next-intl";
import type { CSSProperties } from "react";

import { along, ease, glide, type Path, phase } from "@/components/landing/motion";
import { CHANNELS, Channel } from "@/components/landing/scenes/channels";
import { JOB_CODE as CODE, type SceneProps, useFlow } from "@/components/landing/scenes/scene";
import { Open } from "@/components/landing/tags";

const SKILLS = ["Node.js", "PostgreSQL", "Redis", "AWS"];

/** From under the link down to each channel. */
const WIRES = CHANNELS.map(({ id, x }, order) => ({
	id,
	order,
	path: { from: { x: 280, y: 280 }, c1: { x: 280, y: 324 }, c2: { x, y: 324 }, to: { x, y: 368 } },
}));

type Wire = (typeof WIRES)[number];

/** Step 1: the job, its link typed out and copied, then wired out to where it gets shared. */
export function Post({ p, time }: SceneProps) {
	const card = ease(phase({ value: p, at: 0, length: 0.2 }));

	return (
		<>
			<Job style={{ opacity: card, translate: `0 ${(1 - card) * 20}px` }} />
			<ShortLink p={p} time={time} />
			<svg aria-hidden viewBox="0 0 560 480" className="absolute inset-0">
				{WIRES.map((wire) => (
					<Line key={wire.id} wire={wire} p={p} time={time} />
				))}
			</svg>
			{CHANNELS.map((channel, order) => (
				<Shared key={channel.id} channel={channel} order={order} p={p} />
			))}
		</>
	);
}

function Job({ style }: { style: CSSProperties }) {
	const t = useTranslations("journey.job");
	const { dir } = useFlow();

	return (
		<div
			dir={dir}
			className="absolute top-9 left-[70px] flex h-40 w-[420px] flex-col rounded-md border border-hairline bg-canvas-elevated px-5.5 py-5 shadow-whisper"
			style={style}
		>
			<div className="flex items-center justify-between">
				<b className="text-heading-md text-ink">{t("title")}</b>
				<Open />
			</div>
			<p className="mt-1 text-body-md text-mute">{t("details")}</p>
			<div className="mt-auto flex gap-1.5">
				{SKILLS.map((skill) => (
					<Skill key={skill} name={skill} />
				))}
			</div>
		</div>
	);
}

function Skill({ name }: { name: string }) {
	return (
		<span className="rounded-sm border border-hairline px-2 py-0.5 font-mono text-[11px] text-body">
			{name}
		</span>
	);
}

/** The job's short link: its code typed in, then copied. */
function ShortLink({ p, time }: SceneProps) {
	const t = useTranslations("journey.job");
	const shown = ease(phase({ value: p, at: 0.1, length: 0.2 }));
	const typed = Math.round(phase({ value: p, at: 0.2, length: 0.22 }) * CODE.length);
	const copied = p > 0.47;
	const tip =
		phase({ value: p, at: 0.47, length: 0.04 }) * (1 - phase({ value: p, at: 0.62, length: 0.04 }));
	const caret = p < 0.46 && Math.floor(time * 2.4) % 2 === 0;

	return (
		<div
			dir="ltr"
			className="absolute top-[222px] left-[100px] flex h-14 w-[360px] items-center gap-2.5 rounded-pill border border-hairline bg-canvas-elevated ps-5 pe-2 font-mono text-[17px] shadow-float"
			style={{ opacity: shown, translate: `0 ${(1 - shown) * 16}px`, scale: 0.96 + 0.04 * shown }}
		>
			<Link2 className="size-4.5 text-mute" aria-hidden />
			<span>
				<span className="text-mute">xhire.net/</span>
				<span className="font-medium text-ink">{CODE.slice(0, typed)}</span>
			</span>
			<span className="-ms-2 h-5 w-0.5 bg-ink" style={{ opacity: Number(caret) }} />
			<span
				className={cx(
					"relative ms-auto grid size-10 place-items-center rounded-full text-on-primary transition-colors",
					copied ? "bg-link" : "bg-primary",
				)}
			>
				<CopyIcon copied={copied} />
				<span
					className="absolute -end-3 bottom-12 rounded-sm bg-primary px-2.5 py-1 font-sans text-body-sm whitespace-nowrap text-on-primary"
					style={{ opacity: tip, translate: `0 ${(1 - tip) * 6}px` }}
				>
					{t("copied")}
				</span>
			</span>
		</div>
	);
}

function CopyIcon({ copied }: { copied: boolean }) {
	if (copied) return <Check className="size-4.5" strokeWidth={2.5} aria-hidden />;
	return <Copy className="size-4" aria-hidden />;
}

/** A wire drawing itself from the link to a channel, then four dots running down it. */
function Line({ wire, p, time }: { wire: Wire; p: number; time: number }) {
	const { from, c1, c2, to } = wire.path;
	const drawn = ease(phase({ value: p, at: 0.5, length: 0.16 }));
	const flowing = phase({ value: p, at: 0.68, length: 0.08 });

	return (
		<>
			<path
				d={`M${from.x} ${from.y}C${c1.x} ${c1.y} ${c2.x} ${c2.y} ${to.x} ${to.y}`}
				pathLength={1}
				strokeDasharray={1}
				strokeDashoffset={1 - drawn}
				fill="none"
				className="stroke-hairline"
				strokeWidth={1.5}
			/>
			{[0, 1, 2, 3].map((order) => (
				<Pulse
					key={order}
					path={wire.path}
					t={(time * 0.5 + order / 4 + wire.order * 0.13) % 1}
					strength={flowing}
				/>
			))}
		</>
	);
}

function Pulse({ path, t, strength }: { path: Path; t: number; strength: number }) {
	if (strength === 0) return null;
	const { x, y } = along({ path, t: glide(t) });
	return (
		<circle cx={x} cy={y} r={2.6} className="fill-ink" opacity={strength * Math.sin(t * Math.PI)} />
	);
}

function Shared({
	channel,
	order,
	p,
}: {
	channel: (typeof CHANNELS)[number];
	order: number;
	p: number;
}) {
	const shown = ease(phase({ value: p, at: 0.56 + order * 0.04, length: 0.14 }));
	return (
		<Channel
			id={channel.id}
			style={{
				left: channel.x - 75,
				top: 368,
				opacity: shown,
				translate: `0 ${(1 - shown) * 12}px`,
				scale: 0.92 + 0.08 * shown,
			}}
		/>
	);
}
