"use client";

import { cx } from "class-variance-authority";
import { Check, FileText, X } from "lucide-react";

import { GitHub, LinkedIn } from "@/components/landing/brands";
import { clamp, phase, seeded } from "@/components/landing/motion";
import { START } from "@/components/landing/prices";
import { Avatar } from "@/components/landing/scenes/avatar";
import { type SceneProps, useFlow } from "@/components/landing/scenes/scene";
import { Mark } from "@/components/logo";

/** The CVs run past the lens on a loop: their size, spacing and speed, and the lens's span. */
const CV = { width: 116, gap: 150, count: 8, speed: 72, top: 112 };
const LENS = { from: 340, to: 220 };
const SOURCES = ["cv", "github", "linkedin"] as const;
const PASS_RATE = START.task / START.applied;
const ORDERS = Array.from({ length: CV.count }, (_, order) => order);

/**
 * Where a CV is, by its centre: it enters on the right and leaves on the left (mirrored in
 * English). Each lap it comes back as a new applicant, who passes or not.
 */
function place({ order, time }: { order: number; time: number }) {
	const run = time * CV.speed + order * CV.gap;
	const lap = Math.floor(run / (CV.count * CV.gap));
	const centre = 620 - (run % (CV.count * CV.gap)) + CV.width / 2;
	return { centre, lap, passes: seeded(order * 13 + lap * 7) < PASS_RATE };
}

/**
 * Step 3: every CV passes under the lens, which reads it and checks its GitHub and LinkedIn;
 * the ones that fit come out blue with their match, the rest fade.
 */
export function Screen({ p, time }: SceneProps) {
	const reading = ORDERS.map((order) => place({ order, time })).find(
		({ centre }) => centre < LENS.from && centre > LENS.to,
	);
	const source = reading ? Math.min(2, Math.floor(((LENS.from - reading.centre) / 120) * 3)) : -1;
	const scan = (Math.sin(time * 2.2) * 0.5 + 0.5) * 208;

	return (
		<>
			<div className="absolute inset-0 [mask-image:linear-gradient(90deg,transparent,#000_12%,#000_88%,transparent)]">
				{ORDERS.map((order) => (
					<Resume key={order} order={order} p={p} time={time} />
				))}
			</div>
			<div className="absolute top-[92px] left-[198px] h-[212px] w-[164px] overflow-hidden rounded-[18px] ring-2 ring-ink shadow-float">
				<span
					className="absolute inset-x-0 h-0.5 bg-linear-to-r from-transparent via-link to-transparent"
					style={{ top: scan }}
				/>
			</div>
			<span className="absolute top-[70px] left-[258px] grid size-11 place-items-center rounded-full bg-primary shadow-float">
				<Mark inverted className="h-5" />
			</span>
			<div dir="ltr" className="absolute inset-x-0 top-[350px] flex justify-center gap-2">
				{SOURCES.map((id, order) => (
					<Source key={id} id={id} lit={order === source} />
				))}
			</div>
		</>
	);
}

function Resume({ order, p, time }: { order: number; p: number; time: number }) {
	const { mirror } = useFlow();
	const { centre, lap, passes } = place({ order, time });
	const done = centre < LENS.to;
	const settled = clamp((LENS.to - centre) / 30);
	const faded = done && !passes;
	const chosen = done && passes;
	const left = mirror({ x: centre - CV.width / 2, width: CV.width });

	return (
		<div
			className={cx(
				"absolute flex h-[168px] flex-col items-center rounded-md border bg-canvas-elevated px-3 py-3.5",
				chosen ? "border-link ring-1 ring-link" : "border-hairline shadow-whisper",
			)}
			style={{
				left,
				top: CV.top + (faded ? settled * 16 : 0),
				width: CV.width,
				opacity: phase({ value: p, at: 0, length: 0.12 }) * (faded ? 1 - 0.72 * settled : 1),
				scale: chosen ? 1 + 0.04 * settled : 1,
			}}
		>
			<Avatar className="mb-3 size-10" chosen={chosen} />
			<Bar width="70%" />
			<Bar width="50%" />
			<Bar width="80%" gap />
			<Bar width="64%" />
			<span className="mt-3.5 flex gap-1.5">
				{SOURCES.map((id, index) => (
					<Checked key={id} on={centre < LENS.from - index * 40 && !faded} />
				))}
			</span>
			<Verdict done={done} passes={passes} shown={settled} />
			<Match
				chosen={chosen}
				shown={settled}
				score={82 + Math.floor(seeded(order + lap * 3) * 16)}
			/>
		</div>
	);
}

function Bar({ width, gap = false }: { width: string; gap?: boolean }) {
	return (
		<i
			className={cx("block h-1.5 rounded-full bg-hairline-soft", gap ? "mt-3.5" : "mt-1.5")}
			style={{ width }}
		/>
	);
}

function Checked({ on }: { on: boolean }) {
	return (
		<u
			className={cx("size-4 rounded-full transition-colors", on ? "bg-ink" : "bg-hairline-soft")}
		/>
	);
}

function Verdict({ done, passes, shown }: { done: boolean; passes: boolean; shown: number }) {
	if (!done) return null;
	return (
		<span
			className={cx(
				"absolute -top-2.5 -right-2.5 grid size-6.5 place-items-center rounded-full",
				passes ? "bg-link text-on-primary" : "bg-hairline-soft text-mute",
			)}
			style={{ opacity: shown }}
		>
			<VerdictIcon passes={passes} />
		</span>
	);
}

function VerdictIcon({ passes }: { passes: boolean }) {
	if (passes) return <Check className="size-3.5" strokeWidth={3} aria-hidden />;
	return <X className="size-3" strokeWidth={3} aria-hidden />;
}

function Match({ chosen, shown, score }: { chosen: boolean; shown: number; score: number }) {
	if (!chosen) return null;
	return (
		<span
			className="absolute -bottom-2.5 rounded-pill bg-link px-2 font-mono text-[11px] text-on-primary"
			style={{ opacity: shown }}
		>
			{score}%
		</span>
	);
}

function Source({ id, lit }: { id: (typeof SOURCES)[number]; lit: boolean }) {
	return (
		<span
			className={cx(
				"flex h-6 items-center gap-1 rounded-pill px-2.5 text-body-sm font-medium transition-colors",
				lit ? "bg-primary text-on-primary" : "bg-hairline-soft text-body",
			)}
		>
			<SourceIcon id={id} />
			<SourceName id={id} />
		</span>
	);
}

function SourceIcon({ id }: { id: (typeof SOURCES)[number] }) {
	if (id === "github") return <GitHub className="size-3.5" />;
	if (id === "linkedin") return <LinkedIn className="size-3.5" />;
	return <FileText className="size-3.5" aria-hidden />;
}

function SourceName({ id }: { id: (typeof SOURCES)[number] }) {
	if (id === "github") return "GitHub";
	if (id === "linkedin") return "LinkedIn";
	return "CV";
}
