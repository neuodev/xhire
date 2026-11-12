"use client";

import { cx } from "class-variance-authority";
import { Check } from "lucide-react";
import { useTranslations } from "next-intl";

import { ease, glide, phase } from "@/components/landing/motion";
import { START } from "@/components/landing/prices";
import { Avatar } from "@/components/landing/scenes/avatar";
import { type SceneProps, useFlow } from "@/components/landing/scenes/scene";

const PEOPLE = [
	{ id: "mazen", score: 94 },
	{ id: "galal", score: 91 },
	{ id: "youssef", score: 88 },
	{ id: "nader", score: 85 },
	{ id: "karim", score: 83 },
] as const;

type Person = (typeof PEOPLE)[number];

/** The offer is pressed and sent over this stretch of the step. */
const PRESS = { from: 0.62, to: 0.66 };

/** Step 6: the five, ranked with their reasons, then a pointer sends the first one the offer. */
export function Shortlist({ p }: SceneProps) {
	const t = useTranslations("journey");
	const { dir } = useFlow();

	return (
		<>
			<div
				dir={dir}
				className="absolute top-1 left-[50px] h-[400px] w-[460px] rounded-md border border-hairline bg-canvas-elevated px-4.5 pt-4.5 shadow-whisper"
			>
				<header className="mb-2.5 flex items-baseline justify-between">
					<b className="text-[17px] font-semibold text-ink">{t("shortlist")}</b>
					<span dir="ltr" className="font-mono text-body-md text-mute">
						{START.interview} / {START.applied}
					</span>
				</header>
				{PEOPLE.map((person, rank) => (
					<Row key={person.id} person={person} rank={rank} p={p} />
				))}
			</div>
			<Offer p={p} />
			<Pointer p={p} />
		</>
	);
}

function Row({ person, rank, p }: { person: Person; rank: number; p: number }) {
	const t = useTranslations("journey");
	const shown = ease(phase({ value: p, at: rank * 0.05, length: 0.22 }));
	const first = rank === 0;

	return (
		<div
			className={cx(
				"mb-1.5 flex h-[62px] items-center gap-3 rounded-md px-3",
				first ? "bg-link-soft/30 ring-[1.5px] ring-link" : "",
			)}
			style={{ opacity: shown, translate: `0 ${(1 - shown) * 16}px` }}
		>
			<span className="w-3.5 font-mono text-body-md text-mute">{rank + 1}</span>
			<Avatar className="size-9" chosen={first} />
			<span className="min-w-0 flex-1">
				<span className="flex items-center gap-2 text-label-sm font-semibold text-ink">
					{t(`people.${person.id}.name`)}
					<Best first={first} />
				</span>
				<span className="block truncate text-body-sm text-mute">
					{t(`people.${person.id}.reason`)}
				</span>
			</span>
			<span dir="ltr" className="flex items-center gap-2">
				<span className="h-1 w-16 overflow-hidden rounded-full bg-hairline-soft">
					<span
						className={cx("block h-full rounded-full", first ? "bg-link" : "bg-ink")}
						style={{ width: `${shown * person.score}%` }}
					/>
				</span>
				<span className="w-5.5 font-mono text-body-md text-ink">{person.score}</span>
			</span>
		</div>
	);
}

function Best({ first }: { first: boolean }) {
	const t = useTranslations("journey");
	if (!first) return null;
	return (
		<span className="rounded-pill bg-link-soft px-2 py-px text-body-sm font-medium text-link">
			{t("best")}
		</span>
	);
}

/** The offer button, ink until pressed, then blue with what it did. */
function Offer({ p }: { p: number }) {
	const t = useTranslations("journey");
	const { dir } = useFlow();
	const shown = ease(phase({ value: p, at: 0.36, length: 0.14 }));
	const pressed = p > PRESS.from && p < PRESS.to;
	const sent = p >= (PRESS.from + PRESS.to) / 2;

	return (
		<span
			dir={dir}
			className={cx(
				"absolute top-[420px] left-[140px] flex h-11.5 w-[280px] items-center justify-center gap-2 rounded-pill text-button-lg text-on-primary transition-colors",
				sent ? "bg-link" : "bg-primary",
			)}
			style={{ opacity: shown, translate: `0 ${(1 - shown) * 12}px`, scale: pressed ? 0.96 : 1 }}
		>
			<SentIcon sent={sent} />
			{t(sent ? "sent" : "offer")}
		</span>
	);
}

function SentIcon({ sent }: { sent: boolean }) {
	if (!sent) return null;
	return <Check className="size-4" strokeWidth={3} aria-hidden />;
}

/** The visitor's stand-in: a pointer gliding in from the start side to press the offer. */
function Pointer({ p }: { p: number }) {
	const { dir } = useFlow();
	const moved = glide(phase({ value: p, at: 0.44, length: 0.18 }));
	const fromX = dir === "rtl" ? 480 : 60;
	const pressed = p > PRESS.from && p < PRESS.to;
	const opacity =
		phase({ value: p, at: 0.42, length: 0.04 }) * (1 - phase({ value: p, at: 0.75, length: 0.05 }));

	return (
		<svg
			aria-hidden
			viewBox="0 0 24 24"
			className="absolute size-5.5"
			style={{
				left: fromX + (280 - fromX) * moved,
				top: 470 - 34 * moved,
				opacity,
				scale: pressed ? 0.85 : 1,
			}}
		>
			<path
				d="M4 2l16 10-7 1.5L9.5 21z"
				strokeWidth={1.5}
				strokeLinejoin="round"
				className="fill-ink stroke-canvas-elevated"
			/>
		</svg>
	);
}
