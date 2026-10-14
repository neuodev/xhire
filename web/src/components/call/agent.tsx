"use client";

import { useAgent, useTrackVolume } from "@livekit/components-react";
import { cx } from "class-variance-authority";
import { useTranslations } from "next-intl";

import { Skeleton } from "@/components/common/skeleton";
import { Mark } from "@/components/logo";

/** A ring around the agent's disc: its offset and opacity, and how much it swells. */
type Ring = { className: string; swell: number };

/**
 * Two ink rings that swell with the agent's voice, the outer one more, so loud syllables pull
 * them apart. Example: at level 0.5 the outer ring is drawn at 1 + 0.5 × 0.4 = 1.2× its size.
 */
const RINGS: Ring[] = [
	{ className: "-inset-2 opacity-30", swell: 0.25 },
	{ className: "-inset-4 opacity-15", swell: 0.4 },
];

/** The agent: the mark on a disc, ringed by its voice; a skeleton of the disc until it joins. */
export function Agent() {
	const t = useTranslations("call");
	const agent = useAgent();
	const level = useTrackVolume(agent.microphoneTrack);
	if (agent.microphoneTrack === undefined)
		return (
			<div role="status">
				<Skeleton className="size-32 rounded-full" />
				<span className="sr-only">{t("connecting")}</span>
			</div>
		);
	return (
		<div role="img" aria-label={t("agent")} className="relative shrink-0">
			{RINGS.map((ring) => (
				<span
					key={ring.swell}
					aria-hidden
					className={cx(
						"absolute rounded-full border border-ink transition-[scale] duration-100 ease-out motion-reduce:scale-none!",
						ring.className,
					)}
					style={{ scale: 1 + level * ring.swell }}
				/>
			))}
			<span className="relative grid size-32 place-items-center rounded-full border border-hairline bg-canvas-elevated shadow-float">
				<Mark className="h-9" />
			</span>
		</div>
	);
}
