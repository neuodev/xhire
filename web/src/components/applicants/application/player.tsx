"use client";

/**
 * Pauses the video as its ref lets go of it. Its tab stays mounted while hidden (open.tsx), and
 * hiding it lets go, so its sound does not play on.
 */
function pauseWhenHidden(video: HTMLVideoElement) {
	return () => video.pause();
}

/** An interview's video, which has no captions to give the player. */
export function Player({ src }: { src: string }) {
	return (
		<video
			ref={pauseWhenHidden}
			controls
			preload="metadata"
			src={src}
			className="aspect-video w-full rounded-lg border border-hairline bg-canvas-elevated"
		>
			<track kind="captions" />
		</video>
	);
}
