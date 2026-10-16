"use client";

import {
	useIsSpeaking,
	useLocalParticipant,
	useSessionContext,
	VideoTrack,
} from "@livekit/components-react";
import { cx } from "class-variance-authority";
import { UserRound } from "lucide-react";
import { useTranslations } from "next-intl";

import { Voice } from "@/components/call/voice";

/**
 * The user's camera in a floating tile, at the top end on a phone and the bottom start from md.
 * Outlined while they speak, through the pauses LiveKit's server smooths; muting clears it at once.
 */
export function Camera() {
	const t = useTranslations("call");
	const { localParticipant, isMicrophoneEnabled } = useLocalParticipant();
	const speaking = useIsSpeaking(localParticipant) && isMicrophoneEnabled;
	return (
		<section
			className={cx(
				"absolute end-4 top-4 isolate grid aspect-video w-36 place-items-center overflow-hidden rounded-lg border border-hairline bg-canvas-elevated shadow-float outline-2 outline-offset-2 transition-[outline-color] duration-200 md:start-4 md:end-auto md:top-auto md:bottom-4 md:w-60",
				speaking ? "outline-ink" : "outline-transparent",
			)}
		>
			<Feed />
			<Voice speaking={speaking} muted={!isMicrophoneEnabled} />
			<span className="absolute start-2 bottom-2 rounded-pill bg-canvas/80 px-2 py-0.5 text-body-sm text-ink">
				{t("you")}
			</span>
		</section>
	);
}

/**
 * The user's mirrored video, or an avatar while it is off. The video rounds its own corners, since
 * mirroring puts it on a layer the tile's clip can miss.
 */
function Feed() {
	const { isCameraEnabled } = useLocalParticipant();
	const { cameraTrack } = useSessionContext().local;
	if (!isCameraEnabled || cameraTrack === undefined)
		return (
			<span className="grid size-10 place-items-center rounded-full bg-hairline-soft md:size-14">
				<UserRound className="size-5 text-mute md:size-6" aria-hidden />
			</span>
		);
	return (
		<VideoTrack
			trackRef={cameraTrack}
			className="absolute inset-0 size-full -scale-x-100 rounded-[inherit] object-cover"
		/>
	);
}
