"use client";

import { useAgent, useTrackVolume } from "@livekit/components-react";
import { cx } from "class-variance-authority";
import { useTranslations } from "next-intl";

import { Skeleton } from "@/components/common/skeleton";
import { Mark } from "@/components/logo";

/** A ring around the agent's disc: its offset, its opacity while shown, and how much it swells. */
type RingStyle = { inset: string; opacity: string; swell: number };

/**
 * Two ink rings, shown while the agent speaks, that swell with its voice, the outer one more, so
 * loud syllables pull them apart. Their offsets are shares of the disc, so they fit either size:
 * 6.25% of a 128px disc is 8px. Example: at level 0.5 the outer ring is drawn at
 * 1 + 0.5 × 0.4 = 1.2× its size.
 */
const RINGS: RingStyle[] = [
	{ inset: "-inset-[6.25%]", opacity: "opacity-60", swell: 0.25 },
	{ inset: "-inset-[12.5%]", opacity: "opacity-30", swell: 0.4 },
];

/** The disc and its mark by size: large alone on the stage, small in the technical call's pane. */
const SIZES = {
	large: { disc: "size-32", mark: "h-9" },
	small: { disc: "size-10", mark: "h-3" },
};

/**
 * The agent: the mark on a disc, ringed while it speaks; a skeleton of the disc until it joins.
 * Its state holds through a whole reply and drops the moment it is interrupted, so the rings
 * never blink between words.
 */
export function Agent({ size }: { size: keyof typeof SIZES }) {
	const t = useTranslations("call");
	const agent = useAgent();
	const level = useTrackVolume(agent.microphoneTrack);
	const speaking = agent.state === "speaking";
	if (agent.microphoneTrack === undefined)
		return (
			<div role="status">
				<Skeleton className={cx(SIZES[size].disc, "rounded-full")} />
				<span className="sr-only">{t("connecting")}</span>
			</div>
		);
	return (
		<div role="img" aria-label={t("agent")} className="relative shrink-0">
			{RINGS.map((ring) => (
				<Ring key={ring.swell} ring={ring} level={level} shown={speaking} />
			))}
			<span
				className={cx(
					"relative grid place-items-center rounded-full border border-hairline bg-canvas-elevated shadow-float",
					SIZES[size].disc,
				)}
			>
				<Mark className={SIZES[size].mark} />
			</span>
		</div>
	);
}

/** One ring, fading in while shown and swelling with the voice's `level` (0 to 1). */
function Ring({ ring, level, shown }: { ring: RingStyle; level: number; shown: boolean }) {
	return (
		<span
			aria-hidden
			className={cx(
				"absolute rounded-full border border-ink transition-[scale,opacity] duration-150 ease-out motion-reduce:scale-none!",
				ring.inset,
				shown ? ring.opacity : "opacity-0",
			)}
			style={{ scale: 1 + level * ring.swell }}
		/>
	);
}
