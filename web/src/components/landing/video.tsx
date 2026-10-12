"use client";

import { DirectionProvider } from "@base-ui/react/direction-provider";
import { safePromise } from "@xhire/common";
import { cx } from "class-variance-authority";
import { Maximize, Pause, Play, Volume2, VolumeX } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type ComponentProps, useEffect, useRef, useState } from "react";

import { track } from "@/analytics/client";
import { Button } from "@/components/common/button";
import { type Scheme, VIDEO } from "@/components/landing/assets";
import { Mesh } from "@/components/landing/mesh";
import { Slider } from "@/components/landing/slider";
import { Logo } from "@/components/logo";
import { toLocale } from "@/i18n/config";
import { toTheme } from "@/theme/config";

/**
 * The video in a lifted card. Until the visitor presses play it is only a cover, so the page
 * fetches none of it. Every press counts as a request to play, the cover's or any link to
 * #video (the hero's "watch"), so pressing the link again plays the video again.
 */
export function Video() {
	const t = useTranslations("video");
	const [requests, setRequests] = useState(0);
	const request = () => setRequests((count) => count + 1);

	useEffect(() => {
		const watch = (event: MouseEvent) => {
			const link = event.target instanceof Element && event.target.closest('a[href="#video"]');
			if (link) setRequests((count) => count + 1);
		};
		document.addEventListener("click", watch);
		return () => document.removeEventListener("click", watch);
	}, []);

	return (
		<section id="video" aria-label={t("label")} className="scroll-mt-24 px-6 pb-32">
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

/**
 * What the card shows before play: the end card's logo and bloom, and a play button that
 * beckons.
 */
function Cover({ onStart }: { onStart(): void }) {
	const t = useTranslations("video");
	const locale = toLocale(useLocale());

	return (
		<button
			type="button"
			onClick={onStart}
			aria-label={t("play")}
			data-track="play-video"
			className="group relative isolate flex size-full flex-col items-center justify-center gap-6 sm:gap-8"
		>
			<Mesh className="inset-[18%]" />
			<Logo className="text-4xl sm:text-6xl" />
			<span className="relative grid size-16 place-items-center rounded-full bg-primary text-on-primary shadow-float transition-transform duration-300 group-hover:scale-105 before:absolute before:-inset-2.5 before:animate-beckon before:rounded-full before:border before:border-ink/20 sm:size-22">
				<Play className="ms-1 size-6 fill-current sm:size-7" aria-hidden />
			</span>
			<span className="absolute end-4 bottom-4 rounded-pill border border-hairline bg-canvas-elevated/90 px-3 py-1 font-mono text-body-sm text-body sm:end-5 sm:bottom-5">
				{VIDEO.length[locale]}
			</span>
		</button>
	);
}

/**
 * The video, under a pill of controls that steps aside only once it is actually playing and
 * returns on hover, focus or pause; if the browser refuses to play, or the file fails, they
 * stay to try again. Four details:
 *   - The render follows the page's language and, at play, its theme; it keeps playing if
 *     either changes.
 *   - The pill is opaque, since the captions are burned into the footage right under it.
 *   - The seek bar gets its own left-to-right provider: Base UI ignores `dir`, and on the
 *     Arabic page its thumb would sit a thumb's width past the fill.
 *   - Behind the footage is the page's canvas, the render's own, so a frame a pixel off 16:9,
 *     or full screen, shows no bars.
 */
function Player({ requests }: { requests: number }) {
	const t = useTranslations("video");
	const locale = toLocale(useLocale());
	const frame = useRef<HTMLDivElement>(null);
	const video = useRef<HTMLVideoElement>(null);
	const [src] = useState(() => VIDEO.src(locale, scheme()));
	const [playing, setPlaying] = useState(false);
	const [muted, setMuted] = useState(false);
	const [time, setTime] = useState({ at: 0, length: 0 });
	const report = useReport();

	// biome-ignore lint/correctness/useExhaustiveDependencies: each new request plays the video.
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
		<div ref={frame} className="group relative size-full bg-canvas">
			<Footage
				ref={video}
				src={src}
				onClick={toggle}
				onPlay={report.played}
				onPlaying={() => setPlaying(true)}
				onPause={() => setPlaying(false)}
				onEnded={report.ended}
				onError={() => setPlaying(false)}
				onTimeUpdate={(event) => {
					sync();
					report.progressed(event.currentTarget);
				}}
				onLoadedMetadata={sync}
			/>
			<div
				dir="ltr"
				className={cx(
					"absolute inset-x-4 bottom-4 flex h-12 items-center gap-3 rounded-pill border border-hairline bg-canvas-elevated px-2 shadow-float transition-opacity duration-300 group-hover:opacity-100 focus-within:opacity-100",
					playing ? "opacity-0" : "opacity-100",
				)}
			>
				<Button
					variant="ghost"
					size="icon"
					onClick={toggle}
					aria-label={t(playing ? "pause" : "play")}
					track="toggle-play"
				>
					<PlayIcon playing={playing} />
				</Button>
				<span className="min-w-24 font-mono text-body-md text-body">
					{clock(time.at)} / {clock(time.length)}
				</span>
				<DirectionProvider direction="ltr">
					<Slider
						label={t("seek")}
						value={time.at}
						min={0}
						max={time.length}
						step={0.1}
						look="scrubber"
						onChange={seek}
					/>
				</DirectionProvider>
				<Button
					variant="ghost"
					size="icon"
					onClick={mute}
					aria-label={t(muted ? "unmute" : "mute")}
					track="toggle-sound"
				>
					<SoundIcon muted={muted} />
				</Button>
				<Button
					variant="ghost"
					size="icon"
					onClick={() => void frame.current?.requestFullscreen()}
					aria-label={t("fullscreen")}
					track="fullscreen"
				>
					<Maximize className="size-4" aria-hidden />
				</Button>
			</div>
		</div>
	);
}

const MARKS = [25, 50, 75] as const;

/**
 * Reports each watch of the video: its start, every mark it passes (25, 50 and 75%), and its
 * end. Each counts once per watch through: resuming after a pause is not a new play, and
 * seeking back past a mark does not count it again, until the video ends.
 */
function useReport() {
	const started = useRef(false);
	const reached = useRef(new Set<number>());

	return {
		played() {
			if (started.current) return;
			started.current = true;
			track("video-played", { section: "video" });
		},
		progressed(element: HTMLVideoElement) {
			const percent = (element.currentTime / element.duration) * 100;
			for (const mark of MARKS.filter((mark) => percent >= mark && !reached.current.has(mark))) {
				reached.current.add(mark);
				track("video-progress", { section: "video", percent: mark });
			}
		},
		ended() {
			started.current = false;
			reached.current.clear();
			track("video-completed", { section: "video" });
		},
	};
}

/** The video itself. It has no caption track, since the captions are burned in. */
function Footage(props: ComponentProps<"video">) {
	return <video playsInline className="size-full" {...props} />;
}

/**
 * The page's theme as drawn: <html>'s data-theme, or the device's under "system". Client only,
 * since Player mounts after a press.
 */
function scheme(): Scheme {
	const theme = toTheme(document.documentElement.dataset.theme);
	if (theme !== "system") return theme;
	if (matchMedia("(prefers-color-scheme: dark)").matches) return "dark";
	return "light";
}

/**
 * Plays the video. A refusal (no sound allowed yet, or a missing file) is expected, not an
 * error: the video simply stays paused, and its pause state keeps the controls in view.
 */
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

/** Seconds as m:ss. */
function clock(seconds: number): string {
	const whole = Math.floor(seconds);
	return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}
