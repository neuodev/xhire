"use client";

/**
 * The candidate's own camera: in the call, a tile of their video, or their photo while it is off,
 * read from the call (live.tsx); in the lobby, its preview.
 */
import { useLocalParticipant } from "@livekit/components-react";
import { cva } from "class-variance-authority";
import type { LocalVideoTrack } from "livekit-client";
import { useTranslations } from "next-intl";
import { type ComponentProps, useEffect, useState } from "react";

import { track } from "@/analytics/client";
import { Avatar } from "@/components/applicants/avatar";
import { useLive } from "@/components/call/live";
import { Voice } from "@/components/call/voice";
import { useDrag } from "@/hooks/drag";
import { PHOTO_ATTRIBUTE } from "@/users/photo";

/**
 * The user's camera in a tile they move by drag or arrow keys, starting at the top end on a phone
 * and the bottom start from md. Focus is a ring, so it never hides the speaking outline.
 */
export function Camera() {
	const t = useTranslations("call");
	const { moved, style, handlers } = useDrag();
	/** Counts the tile moved, once the first drag or arrow key moves it. */
	useEffect(() => {
		if (moved) track("call-camera-moved", {});
	}, [moved]);
	return (
		<div className="pointer-events-none absolute inset-4">
			<CameraTile
				tabIndex={0}
				aria-label={t("camera")}
				style={style}
				{...handlers}
				className="pointer-events-auto absolute end-0 top-0 w-36 cursor-grab touch-none select-none focus-visible:ring-2 focus-visible:ring-link active:cursor-grabbing md:start-0 md:end-auto md:top-auto md:bottom-0 md:w-60"
			/>
		</div>
	);
}

/** The camera's tile, its outline in ink while the user speaks and clear while they do not. */
const tile = cva(
	"isolate grid aspect-video place-items-center overflow-hidden rounded-lg border border-hairline bg-canvas-elevated shadow-float outline-2 outline-offset-2 transition-[outline-color] duration-200",
	{ variants: { speaking: { true: "outline-ink", false: "outline-transparent" } } },
);

/**
 * The user's camera tile: their video, their voice and "You" in its corners. Outlined while they
 * speak, through the pauses LiveKit's server smooths; muting clears it at once.
 */
export function CameraTile({ className, ...props }: ComponentProps<"section">) {
	const t = useTranslations("call");
	const candidate = useLive("candidate");
	/** Whether to outline the tile: speaking with the mic on, so muting clears it at once. */
	const speaking = candidate.speaking && candidate.microphone.on;
	return (
		<section {...props} className={tile({ speaking, className })}>
			<Feed />
			<Voice speaking={speaking} muted={!candidate.microphone.on} />
			<span className="absolute start-2 bottom-2 rounded-pill bg-canvas/80 px-2 py-0.5 text-body-sm text-ink">
				{t("you")}
			</span>
		</section>
	);
}

/**
 * A mirrored video filling its tile. It rounds its own corners: mirroring puts it on a layer the
 * tile's clip can miss, which squares them at times.
 */
const MIRRORED = "absolute inset-0 size-full -scale-x-100 rounded-[inherit] object-cover";

/** How wide the user's photo is while their camera is off, in px. */
const PHOTO_PX = 56;

/** The user's mirrored video, or their profile photo while it is off or not in the call yet. */
function Feed() {
	const camera = useLive("candidate").camera;
	if (!camera.on) return <Photo />;
	return <camera.Video className={MIRRORED} fallback={<Photo />} />;
}

/**
 * The user's photo, as their join token carried it (PHOTO_ATTRIBUTE), read from the room's own
 * participant, which a call and a story both provide (live.tsx); the empty profile when they have
 * none.
 */
function Photo() {
	const { localParticipant } = useLocalParticipant();
	/** The photo's address: "/photos/3f9a…/8c2e….jpg"; undefined for none. */
	const photo = localParticipant.attributes[PHOTO_ATTRIBUTE];
	if (photo === undefined) return <Avatar person={null} size={PHOTO_PX} />;
	return <Avatar person={{ name: null, email: null, imageUrl: photo }} size={PHOTO_PX} />;
}

/**
 * The lobby's camera, mirrored as a mirror shows a face. It shows no voice badge: before the call
 * there is only the browser's raw mic level, which room noise sets off, and in the call LiveKit's
 * server says who speaks.
 */
export function Preview({
	camera,
}: {
	/** The browser's camera track, before the call. */
	camera: LocalVideoTrack;
}) {
	/** The video element, once mounted, that the camera plays in. */
	const [video, setVideo] = useState<HTMLVideoElement | null>(null);
	useAttached(camera, video);
	return (
		<div className="relative aspect-video w-full overflow-hidden rounded-lg border border-hairline bg-canvas-elevated">
			<video ref={setVideo} muted playsInline className={MIRRORED} />
		</div>
	);
}

/** Plays `camera` in `video` while both are there. */
function useAttached(camera: LocalVideoTrack, video: HTMLVideoElement | null): void {
	useEffect(() => {
		if (video === null) return;
		camera.attach(video);
		return () => void camera.detach(video);
	}, [camera, video]);
}
