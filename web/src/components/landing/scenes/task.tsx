"use client";

import { cx } from "class-variance-authority";
import { Check, X } from "lucide-react";
import { useTranslations } from "next-intl";

import { clamp, ease, phase, seeded } from "@/components/landing/motion";
import { START } from "@/components/landing/prices";
import { Avatar } from "@/components/landing/scenes/avatar";
import { type SceneProps, useFlow } from "@/components/landing/scenes/scene";

/** The task, a token at a time: [style, text], one row a line. */
const CODE = [
	[["comment", "// limit each API key to LIMIT calls a minute"]],
	[
		["keyword", "export async function "],
		["", "rateLimit(req: Request) {"],
	],
	[
		["keyword", "  const "],
		["", "key = req.headers.get("],
		["string", '"x-api-key"'],
		["", ");"],
	],
	[
		["keyword", "  const "],
		["", "hits = "],
		["keyword", "await "],
		["", "store.incr(key, 60);"],
	],
	[
		["keyword", "  return "],
		["", "hits <= LIMIT;"],
	],
	[["", "}"]],
] as const;

const TOKEN_STYLE = { comment: "text-mute", keyword: "text-violet", string: "text-link", "": "" };
const LENGTH = CODE.flat().reduce((total, [, text]) => total + text.length, 0);

/**
 * The submissions run through the review line on a loop; those who don't reach the interview
 * are the weak ones.
 */
const SUBMISSION = { width: 132, gap: 150, count: 7, speed: 70, top: 274 };
const GATE = 280;
const CAUGHT_RATE = 1 - START.interview / START.task;
const ORDERS = Array.from({ length: SUBMISSION.count }, (_, order) => order);

/**
 * Step 5: the task types itself out, then every submission crosses the review line: the strong
 * ones carry on blue, the weak ones (handed in without understanding, AI or not) are stamped and
 * drop out.
 */
export function Task({ p, time }: SceneProps) {
	const t = useTranslations("journey");
	const shown = Math.round(LENGTH * clamp(p / 0.36));

	return (
		<>
			<div className="absolute top-3 left-10 h-[196px] w-[480px] overflow-hidden rounded-md border border-hairline bg-canvas-elevated shadow-whisper">
				<div
					dir="ltr"
					className="flex h-[38px] items-center justify-between border-b border-hairline px-4 font-mono text-body-sm text-mute"
				>
					<span>{t("task")}</span>
					<span>rate-limit.ts</span>
				</div>
				<Code shown={shown} />
			</div>
			<span className="absolute top-[244px] left-[279px] h-[120px] w-0.5 bg-[repeating-linear-gradient(to_bottom,var(--ink)_0_6px,transparent_6px_12px)]" />
			<span className="absolute top-[232px] left-[280px] -translate-x-1/2 rounded-pill bg-primary px-2.5 py-0.5 text-[11px] text-on-primary">
				{t("review")}
			</span>
			<div className="absolute inset-0 [mask-image:linear-gradient(90deg,transparent,#000_12%,#000_88%,transparent)]">
				{ORDERS.map((order) => (
					<Submission key={order} order={order} p={p} time={time} />
				))}
			</div>
		</>
	);
}

type Token = { id: string; style: keyof typeof TOKEN_STYLE; text: string };

/** The code typed up to `shown` characters. */
function Code({ shown }: { shown: number }) {
	let left = shown;
	const lines = CODE.map((line, row) => ({
		id: `line-${row}`,
		tokens: line.map(([style, text], column): Token => {
			const visible = text.slice(0, Math.max(0, left));
			left -= text.length;
			return { id: `token-${column}`, style, text: visible };
		}),
	}));

	return (
		<pre
			dir="ltr"
			className="overflow-hidden px-4 py-3.5 font-mono text-[12.5px] leading-[22px] text-ink"
		>
			{lines.map((line) => (
				<Line key={line.id} tokens={line.tokens} />
			))}
		</pre>
	);
}

function Line({ tokens }: { tokens: Token[] }) {
	return (
		<span className="block h-[22px]">
			{tokens.map((token) => (
				<Piece key={token.id} token={token} />
			))}
		</span>
	);
}

function Piece({ token }: { token: Token }) {
	return <span className={TOKEN_STYLE[token.style]}>{token.text}</span>;
}

function Submission({ order, p, time }: { order: number; p: number; time: number }) {
	const t = useTranslations("journey");
	const { dir, mirror } = useFlow();
	const run = time * SUBMISSION.speed + order * SUBMISSION.gap;
	const lap = Math.floor(run / (SUBMISSION.count * SUBMISSION.gap));
	const x = 600 - (run % (SUBMISSION.count * SUBMISSION.gap));
	const centre = x + SUBMISSION.width / 2;
	const caught = seeded(order * 31 + lap * 5) < CAUGHT_RATE;
	const done = centre < GATE;
	const stamped = clamp((GATE - centre) / 30);
	const drop = caught ? phase({ value: GATE - 44 - centre, at: 0, length: 110 }) : 0;
	const flagged = done && caught && stamped > 0.3;

	return (
		<div
			dir={dir}
			className={cx(
				"absolute flex h-[60px] items-center gap-2 rounded-md border px-2.5 text-body-sm text-body",
				outline({ flagged, passed: done && !caught }),
			)}
			style={{
				left: mirror({ x, width: SUBMISSION.width }),
				top: SUBMISSION.top + ease(drop) * 70,
				width: SUBMISSION.width,
				opacity: (1 - drop) * phase({ value: p, at: 0.2, length: 0.15 }),
				scale: flagged ? 1 + 0.06 * Math.sin(stamped * Math.PI) : 1,
			}}
		>
			<Avatar className="size-8" chosen={done && !caught} />
			{t("submitted")}
			<Stamp done={done} caught={caught} shown={stamped} />
		</div>
	);
}

/**
 * Red once caught, blue once through, plain until reviewed. Always opaque, so the review line
 * passes behind a card, never through it.
 */
function outline({ flagged, passed }: { flagged: boolean; passed: boolean }): string {
	if (flagged) return "border-error bg-canvas-elevated ring-1 ring-error";
	if (passed) return "border-link bg-canvas-elevated ring-1 ring-link";
	return "border-hairline bg-canvas-elevated shadow-whisper";
}

/** What the review decided, pinned to the card's corner: solid, so it reads over the card's edge. */
function Stamp({ done, caught, shown }: { done: boolean; caught: boolean; shown: number }) {
	const t = useTranslations("journey");
	if (!done) return null;
	const style = { opacity: shown, scale: 0.6 + 0.4 * ease(shown) };

	if (caught) {
		return (
			<span
				className="absolute -top-3 -left-2 flex h-6 items-center gap-1 rounded-pill bg-error px-2 text-body-sm font-medium text-on-primary shadow-float"
				style={style}
			>
				<X className="size-3" strokeWidth={3} aria-hidden />
				{t("flagged")}
			</span>
		);
	}

	return (
		<span
			className="absolute -top-3 -left-2 grid size-6 place-items-center rounded-full bg-link text-on-primary"
			style={style}
		>
			<Check className="size-3.5" strokeWidth={3} aria-hidden />
		</span>
	);
}
