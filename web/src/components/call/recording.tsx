"use client";

import { useIsRecording, useSessionContext } from "@livekit/components-react";
import { useTranslations } from "next-intl";

/**
 * That the call is being recorded, as a meeting shows it, in DESIGN.md's label chip: a red dot that
 * slowly pulses, and the word beside it. On a phone, where the dock leaves no room, the dot alone,
 * with the word for screen readers.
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
			className="flex h-6 shrink-0 items-center gap-1.5 rounded-pill sm:border sm:border-hairline sm:bg-canvas-elevated sm:px-2 text-label-sm text-body"
		>
			<span
				aria-hidden
				className="size-2 animate-pulse rounded-full bg-error motion-reduce:animate-none"
			/>
			<span className="sr-only sm:not-sr-only">{t("recording")}</span>
		</p>
	);
}
