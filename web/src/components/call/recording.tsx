"use client";

import { useIsRecording, useSessionContext } from "@livekit/components-react";
import { useTranslations } from "next-intl";

/**
 * That the call is being recorded, as a meeting shows it, in Linear's label chip (DESIGN.md §7): a
 * 24px pill on the panel's fill, edged 0.5px, a 9px red dot that slowly pulses and the word beside
 * it in 12px tertiary text, 6px apart. On a narrow window, where the dock leaves no room, the dot
 * alone, with the word for screen readers.
 *
 * It says what LiveKit says of the room, not what we mean to do: nothing until the recording has
 * started (agents/src/recording.ts), and nothing if it could not start.
 */
export function RecordingBadge() {
	const { room } = useSessionContext();
	const recording = useIsRecording(room);
	const t = useTranslations("call");
	if (!recording) return null;
	return (
		<p
			role="status"
			className="flex h-6 shrink-0 items-center gap-1.5 rounded-pill text-meta text-tertiary sm:border-[0.5px] sm:border-label-edge sm:bg-panel sm:px-2"
		>
			<span
				aria-hidden
				className="size-2.25 animate-pulse rounded-full bg-danger motion-reduce:animate-none"
			/>
			<span className="sr-only sm:not-sr-only">{t("recording")}</span>
		</p>
	);
}
