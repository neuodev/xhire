"use client";

import { safePromise } from "@xhire/common";
import { cx } from "class-variance-authority";
import { Maximize, Pause, Play, Volume2, VolumeX } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ComponentProps, useEffect, useRef, useState } from "react";

import { Button } from "@/components/common/button";
import { FILM } from "@/components/landing/assets";
import { Mesh } from "@/components/landing/mesh";
import { Slider } from "@/components/landing/slider";
import { Logo } from "@/components/logo";

// The film in a lifted card. Until the visitor presses play it is only a cover, so the page
// fetches none of it. Every press counts as a request to play, the cover's or any link to
// #film (the hero's "watch"), so pressing the link again plays the film again.
export function Film() {
	const t = useTranslations("film");
	const [requests, setRequests] = useState(0);
	const request = () => setRequests((count) => count + 1);

	useEffect(() => {
		const watch = (event: MouseEvent) => {
			const link = event.target instanceof Element && event.target.closest('a[href="#film"]');
			if (link) setRequests((count) => count + 1);
		};
		document.addEventListener("click", watch);
		return () => document.removeEventListener("click", watch);
	}, []);

	return (
		<section id="film" aria-label={t("label")} className="scroll-mt-24 px-6 pb-32">
			<div className="relative isolate mx-auto max-w-5xl">
				<div
					aria-hidden
					className="absolute inset-x-[6%] top-[8%] -bottom-[6%] -z-10 rounded-[40px] bg-[radial-gradient(40%_60%_at_25%_50%,var(--cyan),transparent),radial-gradient(40%_60%_at_50%_40%,var(--develop),transparent),radial-gradient(40%_60%_at_75%_55%,var(--violet),transparent)] opacity-30 blur-[70px]"
				/>
				<div className="aspect-video overflow-hidden rounded-lg border border-hairline bg-canvas-elevated shadow-float">
					<Screen requests={requests} onStart={request} />
				</div>
			</div>
		</section>
	);
}

function Screen({ requests, onStart }: { requests: number; onStart(): void }) {
	if (requests === 0) return <Cover onStart={onStart} />;
	return <Player requests={requests} />;
}

// What the card shows before play: the end card's logo and bloom, and a play button that
// beckons.
function Cover({ onStart }: { onStart(): void }) {
	const t = useTranslations("film");

	return (
		<button
			type="button"
			onClick={onStart}
			aria-label={t("play")}
			className="group relative isolate flex size-full flex-col items-center justify-center gap-6 sm:gap-8"
		>
			<Mesh className="inset-[18%]" />
			<Logo className="text-4xl sm:text-6xl" />
			<span className="relative grid size-16 place-items-center rounded-full bg-primary text-on-primary shadow-float transition-transform duration-300 group-hover:scale-105 before:absolute before:-inset-2.5 before:animate-beckon before:rounded-full before:border before:border-ink/20 sm:size-22">
				<Play className="ms-1 size-6 fill-current sm:size-7" aria-hidden />
			</span>
			<span className="absolute end-4 bottom-4 flex gap-2 text-body-sm text-body sm:end-5 sm:bottom-5">
				<span className="rounded-pill border border-hairline bg-canvas-elevated/90 px-3 py-1">
					{t("dialect")}
				</span>
				<span className="rounded-pill border border-hairline bg-canvas-elevated/90 px-3 py-1 font-mono">
					{FILM.length}
				</span>
			</span>
		</button>
	);
}

// The film, under a pill of controls that steps aside only once it is actually playing and
// returns on hover, focus or pause. If the browser refuses to play, or the file fails, the
// controls stay in view to try again.
function Player({ requests }: { requests: number }) {
	const t = useTranslations("film");
	const frame = useRef<HTMLDivElement>(null);
	const video = useRef<HTMLVideoElement>(null);
	const [playing, setPlaying] = useState(false);
	const [muted, setMuted] = useState(false);
	const [time, setTime] = useState({ at: 0, length: 0 });

	// biome-ignore lint/correctness/useExhaustiveDependencies: each new request plays the film.
	useEffect(() => {
		void play(video.current);
	}, [requests]);

	function sync() {
		const element = video.current;
		if (!element) return;
		const length = Number.isFinite(element.duration) ? element.duration : 0;
		setTime({ at: element.currentTime, length });
	}

	function toggle() {
		const element = video.current;
		if (!element) return;
		if (element.paused) void play(element);
		else element.pause();
	}

	function mute() {
		const element = video.current;
		if (!element) return;
		element.muted = !element.muted;
		setMuted(element.muted);
	}

	function seek(at: number) {
		const element = video.current;
		if (element) element.currentTime = at;
	}

	return (
		<div ref={frame} className="group relative size-full bg-black">
			<Footage
				ref={video}
				onClick={toggle}
				onPlaying={() => setPlaying(true)}
				onPause={() => setPlaying(false)}
				onError={() => setPlaying(false)}
				onTimeUpdate={sync}
				onLoadedMetadata={sync}
			/>
			<div
				dir="ltr"
				className={cx(
					"absolute inset-x-4 bottom-4 flex h-12 items-center gap-3 rounded-pill border border-hairline bg-canvas-elevated/85 px-2 shadow-float backdrop-blur-md transition-opacity duration-300 group-hover:opacity-100 focus-within:opacity-100",
					playing ? "opacity-0" : "opacity-100",
				)}
			>
				<Button
					variant="ghost"
					size="icon"
					onClick={toggle}
					aria-label={t(playing ? "pause" : "play")}
				>
					<PlayIcon playing={playing} />
				</Button>
				<span className="min-w-24 font-mono text-body-md text-body">
					{clock(time.at)} / {clock(time.length)}
				</span>
				<Slider
					label={t("seek")}
					value={time.at}
					min={0}
					max={time.length}
					scale={time.length}
					step={0.1}
					onChange={seek}
				/>
				<Button
					variant="ghost"
					size="icon"
					onClick={mute}
					aria-label={t(muted ? "unmute" : "mute")}
				>
					<SoundIcon muted={muted} />
				</Button>
				<Button
					variant="ghost"
					size="icon"
					onClick={() => void frame.current?.requestFullscreen()}
					aria-label={t("fullscreen")}
				>
					<Maximize className="size-4" aria-hidden />
				</Button>
			</div>
		</div>
	);
}

// The video itself. It has no caption track, since the captions are burned into the film.
function Footage(props: ComponentProps<"video">) {
	return <video src={FILM.src} playsInline className="size-full" {...props} />;
}

// Plays the film. A refusal (no sound allowed yet, or a missing file) is expected, not an
// error: the video simply stays paused, and its pause state keeps the controls in view.
async function play(element: HTMLVideoElement | null) {
	if (element) await safePromise(element.play());
}

function PlayIcon({ playing }: { playing: boolean }) {
	if (playing) return <Pause className="size-4 fill-current" aria-hidden />;
	return <Play className="size-4 fill-current" aria-hidden />;
}

function SoundIcon({ muted }: { muted: boolean }) {
	if (muted) return <VolumeX className="size-4" aria-hidden />;
	return <Volume2 className="size-4" aria-hidden />;
}

// Seconds as m:ss.
function clock(seconds: number): string {
	const whole = Math.floor(seconds);
	return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}
