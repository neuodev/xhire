"use client";

/**
 * Our video player, as Linear's (DESIGN.md §9): the landing page's video (landing/video.tsx) and a
 * test call's (call/details.tsx) play in it.
 *
 *   ┌─ 0.5px media edge, 6px corners, the low shadow ─────────────────────────┐
 *   │                       the video, contained                               │
 *   │  ( ▶  🔊  00:12 ━━━━━━━━╋─────────────── 03:59  1× ⌄  ⤓  ⧉  ⛶ )          │
 *   └──────────────────────────────────────────────────────────────────────────┘
 *
 * The controls are a 36px pill of glass, 12px in from the sides and the foot: play/pause (k), mute
 * (m, its volume in a glass popover over it on hover), the time, the seek bar, the length, the
 * speed (0.25× to 2×, > and <), download, picture in picture (p) and full window (f). Paused, they
 * always show; playing, they fade out (0.25s, ease-out-quad) once the pointer leaves, and back on
 * hover or focus. Their glass and white marks are the same in both themes, as they sit on the video.
 * Clicked, the player takes the focus, and then its keys work: space plays or pauses, ← and → go
 * back and on 5 s, ↑ and ↓ turn the sound up and down.
 */

import { safe } from "@xhire/common";
import { cva } from "class-variance-authority";
import {
	Download,
	Maximize,
	Minimize,
	Pause,
	PictureInPicture2,
	Play,
	Volume2,
	VolumeX,
} from "lucide-react";
import { useTranslations } from "next-intl";
import {
	type ComponentProps,
	type KeyboardEvent,
	type PointerEvent,
	type ReactNode,
	useEffect,
	useRef,
	useState,
} from "react";

import { Key } from "@/components/common/kbd";
import { Tooltip } from "@/components/common/tooltip";

/** Seconds in a minute, for the clock. */
const SECONDS_PER_MINUTE = 60;

/** The speeds the player offers, as Linear's: a quarter to twice as fast. */
const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;

/** How far an arrow key moves the seek bar, in seconds, as most players do. */
const SEEK_STEP_SECONDS = 5;

/** The steps the volume moves in from silent to full, by the arrow keys: tenths. */
const VOLUME_STEPS = 10;

/** How far an arrow key moves the volume, 0 to 1: 1 / 10 → 0.1. */
const VOLUME_STEP = 1 / VOLUME_STEPS;

/** What the player tells its page as it plays, each optional. */
export type PlayerEvents = {
	/** It started playing, or resumed. */
	onPlay?(): void;
	/** It played to its end. */
	onEnded?(): void;
	/** It moved on, the video as it stands: for a page that counts how far it is watched. */
	onProgress?(video: HTMLVideoElement): void;
};

/**
 * The player's frame: Linear's (0.5px media edge, 6px corners, the low shadow) on the raised
 * surface; or, `bare`, none of its own, for a page that frames it itself (the landing page's card).
 */
const frameLook = cva("group/player relative size-full overflow-hidden bg-raised outline-none", {
	variants: {
		bare: {
			false: "rounded-[6px] border-[0.5px] border-media-edge shadow-low",
			true: "",
		},
	},
});

/**
 * The control pill, by whether the video plays: always in view while paused; while playing, out of
 * view until the pointer is over the player or a control has the focus.
 */
const controls = cva(
	"absolute inset-x-3 bottom-3 isolate flex h-9 items-center gap-0.5 rounded-pill p-1 transition-opacity duration-[250ms] ease-out-quad before:absolute before:inset-0 before:-z-10 before:rounded-pill before:bg-black/55 before:backdrop-blur-[30px] before:backdrop-saturate-[1.8] after:pointer-events-none after:absolute after:inset-0 after:-z-10 after:rounded-pill after:bg-white/14 focus-within:opacity-100 group-hover/player:opacity-100",
	{ variants: { playing: { true: "opacity-0", false: "opacity-100" } } },
);

/** A control's button: 28px round, its 16px icon white at 75%, lit at 8% on hover. */
const controlButton =
	"grid size-7 shrink-0 cursor-pointer place-items-center rounded-pill text-white/75 transition-colors duration-100 hover:bg-white/8 focus-visible:outline-2 focus-visible:outline-white/55";

/**
 * The video at `src`, filling its frame, under its controls; `download` names the file it saves
 * as. Each new `requests` asks it to play (the landing page's "watch" links); with none it waits
 * for a press. `bare` drops its own frame, for a page that draws one around it.
 */
export function VideoPlayer({
	src,
	download,
	requests = 0,
	bare = false,
	onPlay,
	onEnded,
	onProgress,
}: { src: string; download: string; requests?: number; bare?: boolean } & PlayerEvents) {
	const t = useTranslations("video");
	const frame = useRef<HTMLElement>(null);
	const video = useRef<HTMLVideoElement>(null);
	const [playing, setPlaying] = useState(false);
	const [sound, setSound] = useState({ muted: false, volume: 1 });
	const [time, setTime] = useState({ at: 0, length: 0, buffered: 0 });
	const [speed, setSpeed] = useState(1);
	const [full, setFull] = useState(false);

	/** Plays the video at each new request; none before the first. */
	useEffect(() => {
		if (requests > 0) void play(video.current);
	}, [requests]);

	/**
	 * Whether the player fills the screen, from the browser, which also leaves it on Escape: the
	 * full screen button shows "leave" while it does.
	 */
	useEffect(() => {
		const follow = () => setFull(document.fullscreenElement === frame.current);
		document.addEventListener("fullscreenchange", follow);
		return () => document.removeEventListener("fullscreenchange", follow);
	}, []);

	/**
	 * The time shown, from the video: where it is, how long it is once known, and how far it has
	 * loaded from where it plays.
	 */
	function sync() {
		const element = video.current;
		if (!element) return;
		setTime({
			at: element.currentTime,
			length: Number.isFinite(element.duration) ? element.duration : 0,
			buffered: readBuffered(element),
		});
	}

	/** Plays a paused video, and pauses a playing one. */
	function toggle() {
		const element = video.current;
		if (!element) return;
		if (element.paused) void play(element);
		else element.pause();
	}

	/** Mutes the video, or gives it its sound back. */
	function mute() {
		const element = video.current;
		if (!element) return;
		element.muted = !element.muted;
		setSound({ muted: element.muted, volume: element.volume });
	}

	/** Sets the volume, 0 to 1, unmuting the video for any above 0. */
	function changeVolume(volume: number) {
		const element = video.current;
		if (!element) return;
		element.volume = volume;
		element.muted = volume === 0;
		setSound({ muted: element.muted, volume });
	}

	/**
	 * Turns the sound a tenth up (`by` 1) or down (-1) from what the slider shows, so a muted video
	 * turned up starts from silent: muted at 0.8, up → 0.1; at 0.8, down → 0.7.
	 */
	function turnVolume(by: 1 | -1) {
		changeVolume(stepVolume(readShownVolume(sound.muted, sound.volume), by));
	}

	/** Moves the video to `at` seconds. */
	function seek(at: number) {
		const element = video.current;
		if (!element) return;
		element.currentTime = at;
		sync();
	}

	/** Plays the video at `rate`, one of SPEEDS. */
	function changeSpeed(rate: number) {
		const element = video.current;
		if (!element) return;
		element.playbackRate = rate;
		setSpeed(rate);
	}

	/** Puts the video in its own window over the screen, or back. */
	async function togglePictureInPicture() {
		const element = video.current;
		if (!element) return;
		if (document.pictureInPictureElement === element) await safe(document.exitPictureInPicture());
		else await safe(element.requestPictureInPicture());
	}

	/** Fills the screen with the player, or leaves it. */
	async function toggleFullWindow() {
		if (document.fullscreenElement === frame.current) await safe(document.exitFullscreen());
		else await safe(Promise.resolve(frame.current?.requestFullscreen()));
	}

	/**
	 * The player's keys, while it or one of its controls has the focus (a click on the video gives it
	 * the focus): space and k play or pause, ← and → go back and on 5 s, ↑ and ↓ turn the sound up
	 * and down a tenth, m mutes, p and f open picture in picture and full window, > and < step the
	 * speed up and down. A key a focused control answers itself is left to it (isOwnedByControl).
	 */
	function onKeyDown(event: KeyboardEvent<HTMLElement>) {
		if (event.metaKey || event.ctrlKey || event.altKey) return;
		const owned = isOwnedByControl(event.target, event.key);
		if (owned) return;
		const action = readKeyAction(event.key);
		if (action === null) return;
		event.preventDefault();
		if (action === "toggle") toggle();
		if (action === "back") seek(Math.max(time.at - SEEK_STEP_SECONDS, 0));
		if (action === "on") seek(Math.min(time.at + SEEK_STEP_SECONDS, time.length));
		if (action === "louder") turnVolume(1);
		if (action === "quieter") turnVolume(-1);
		if (action === "mute") mute();
		if (action === "pip") void togglePictureInPicture();
		if (action === "full") void toggleFullWindow();
		if (action === "faster") changeSpeed(stepSpeed(speed, 1));
		if (action === "slower") changeSpeed(stepSpeed(speed, -1));
	}

	return (
		<section
			ref={frame}
			aria-label={t("player")}
			tabIndex={-1}
			onKeyDown={onKeyDown}
			className={frameLook({ bare })}
		>
			<Footage
				ref={video}
				src={src}
				onClick={toggle}
				onPlay={onPlay}
				onPlaying={() => setPlaying(true)}
				onPause={() => setPlaying(false)}
				onEnded={onEnded}
				onError={() => setPlaying(false)}
				onTimeUpdate={(event) => {
					sync();
					onProgress?.(event.currentTarget);
				}}
				onProgress={sync}
				onLoadedMetadata={sync}
			/>
			<div dir="ltr" className={controls({ playing })}>
				<ControlButton
					label={t(playing ? "pause" : "play")}
					keys={["K"]}
					track="toggle-play"
					onClick={toggle}
				>
					<PlayIcon playing={playing} />
				</ControlButton>
				<Volume muted={sound.muted} volume={sound.volume} onMute={mute} onChange={changeVolume} />
				<Clock seconds={time.at} />
				<Seek
					at={time.at}
					length={time.length}
					buffered={time.buffered}
					label={t("seek")}
					onSeek={seek}
				/>
				<Clock seconds={time.length} />
				<Speed value={speed} label={t("speed")} onChange={changeSpeed} />
				<Tooltip content={<ControlHint label={t("download")} />}>
					<a
						href={src}
						download={download}
						aria-label={t("download")}
						data-track="download-video"
						className={controlButton}
					>
						<Download className="size-4" aria-hidden />
					</a>
				</Tooltip>
				<ControlButton
					label={t("pip")}
					keys={["P"]}
					track="toggle-pip"
					onClick={() => void togglePictureInPicture()}
				>
					<PictureInPicture2 className="size-4" aria-hidden />
				</ControlButton>
				<ControlButton
					label={t(full ? "exitFullscreen" : "fullscreen")}
					keys={["F"]}
					track="fullscreen"
					onClick={() => void toggleFullWindow()}
				>
					<FullIcon full={full} />
				</ControlButton>
			</div>
		</section>
	);
}

/** What a key does in the player; null for a key it leaves alone. */
type KeyAction =
	| "toggle"
	| "back"
	| "on"
	| "louder"
	| "quieter"
	| "mute"
	| "pip"
	| "full"
	| "faster"
	| "slower";

/**
 * The player's action for `key`. The arrows follow the video's time, which runs left to right in
 * either language, so → always goes on:
 *   " " / "k" → toggle;  "ArrowLeft" → back;  "ArrowRight" → on;  "ArrowUp" → louder;
 *   "ArrowDown" → quieter;  "m" → mute;  "p" → pip;  "f" → full;  ">" → faster;  "<" → slower;
 *   "x" → null
 */
function readKeyAction(key: string): KeyAction | null {
	const lower = key.toLowerCase();
	if (key === " " || lower === "k") return "toggle";
	if (key === "ArrowLeft") return "back";
	if (key === "ArrowRight") return "on";
	if (key === "ArrowUp") return "louder";
	if (key === "ArrowDown") return "quieter";
	if (lower === "m") return "mute";
	if (lower === "p") return "pip";
	if (lower === "f") return "full";
	if (key === ">") return "faster";
	if (key === "<") return "slower";
	return null;
}

/**
 * Whether the focused control answers `key` itself, so the player leaves it alone: the speed's
 * select every key (its arrows pick a speed); a button or the download link space and Enter (they
 * press it). The sliders answer their arrows themselves and stop them there; space still plays.
 *   (select, "ArrowUp") → true;  (mute button, " ") → true;  (mute button, "ArrowUp") → false;
 *   (seek slider, " ") → false
 */
function isOwnedByControl(target: EventTarget, key: string): boolean {
	if (target instanceof HTMLSelectElement || target instanceof HTMLInputElement) return true;
	const pressable = target instanceof HTMLButtonElement || target instanceof HTMLAnchorElement;
	return pressable && (key === " " || key === "Enter");
}

/**
 * The volume a tenth up (`by` 1) or down (-1) from `volume`, held within 0 and 1, and rounded to
 * the tenth so steps never drift:
 *   (0.5, 1) → 0.6;  (0.95, 1) → 1;  (0, -1) → 0;  (0.7, -1) → 0.6 (not 0.6000000000000001)
 */
function stepVolume(volume: number, by: 1 | -1): number {
	const tenths = Math.round(volume * VOLUME_STEPS) + by;
	return clampRatio(tenths / VOLUME_STEPS);
}

/**
 * The speed one step up (`by` 1) or down (-1) from `speed` in SPEEDS, held at its ends:
 *   (1, 1) → 1.25;  (1, -1) → 0.75;  (2, 1) → 2;  (0.25, -1) → 0.25
 */
function stepSpeed(speed: number, by: 1 | -1): number {
	const index = SPEEDS.findIndex((each) => each === speed);
	const next = SPEEDS.at(Math.min(Math.max(index + by, 0), SPEEDS.length - 1));
	if (next === undefined) return speed;
	return next;
}

/**
 * How far the video has loaded, in seconds, from where it plays: the end of the loaded range it
 * plays in; none loaded there, where it plays.
 *   playing at 12 s, loaded 0–40 s → 40
 */
function readBuffered(element: HTMLVideoElement): number {
	const ranges = Array.from({ length: element.buffered.length }, (_, index) => ({
		start: element.buffered.start(index),
		end: element.buffered.end(index),
	}));
	const playing = ranges.find(
		(range) => range.start <= element.currentTime && element.currentTime <= range.end,
	);
	if (playing === undefined) return element.currentTime;
	return playing.end;
}

/**
 * One of the pill's buttons, named for screen readers by `label`, and in its tooltip with its key
 * (`keys`), as Linear's: "Pause [K]".
 */
function ControlButton({
	label,
	keys,
	track,
	onClick,
	children,
}: {
	label: string;
	keys?: readonly string[];
	track: string;
	onClick(): void;
	children: ReactNode;
}) {
	return (
		<Tooltip content={<ControlHint label={label} keys={keys} />}>
			<button
				type="button"
				aria-label={label}
				data-track={track}
				onClick={onClick}
				className={controlButton}
			>
				{children}
			</button>
		</Tooltip>
	);
}

/**
 * What a control's tooltip says: its name, then its keys, each in its box, "or" between them; its
 * name alone for one with none.
 *   ("Playback speed", ["<", ">"]) → Playback speed [<] or [>]
 */
function ControlHint({ label, keys = [] }: { label: string; keys?: readonly string[] }) {
	return (
		<span className="flex items-center gap-2">
			{label}
			<span className="flex items-center gap-1" dir="ltr">
				{keys.map((key, index) => (
					<HintKey key={key} name={key} first={index === 0} />
				))}
			</span>
		</span>
	);
}

/** One key of a control's hint, after "or" when it is not the first. */
function HintKey({ name, first }: { name: string; first: boolean }) {
	return (
		<>
			<Or hidden={first} />
			<Key>{name}</Key>
		</>
	);
}

/** The "or" between two keys; nothing before the first. */
function Or({ hidden }: { hidden: boolean }) {
	const t = useTranslations("video");
	if (hidden) return null;
	return <span className="text-mute">{t("or")}</span>;
}

/**
 * Mute, and over it, while hovered or focused, the volume in a popover of the same glass: 32×80px,
 * 6px corners, its 4×56px track and an 8px white knob, louder upward.
 */
function Volume({
	muted,
	volume,
	onMute,
	onChange,
}: {
	muted: boolean;
	volume: number;
	onMute(): void;
	onChange(volume: number): void;
}) {
	const t = useTranslations("video");
	const shown = readShownVolume(muted, volume);
	return (
		<div className="group/volume relative">
			<ControlButton
				label={t(muted ? "unmute" : "mute")}
				keys={["M"]}
				track="toggle-sound"
				onClick={onMute}
			>
				<SoundIcon muted={muted} />
			</ControlButton>
			<div className="pointer-events-none absolute bottom-full left-1/2 isolate mb-2 flex h-20 w-8 -translate-x-1/2 items-center justify-center opacity-0 transition-opacity duration-[250ms] ease-out-quad before:absolute before:inset-0 before:-z-10 before:rounded-[6px] before:bg-black/55 before:backdrop-blur-[30px] before:backdrop-saturate-[1.8] after:pointer-events-none after:absolute after:inset-0 after:-z-10 after:rounded-[6px] after:bg-white/14 group-focus-within/volume:pointer-events-auto group-focus-within/volume:opacity-100 group-hover/volume:pointer-events-auto group-hover/volume:opacity-100">
				<Track
					orientation="vertical"
					value={shown}
					max={1}
					label={t("volume")}
					step={VOLUME_STEP}
					onChange={onChange}
					valueText={`${Math.round(shown * 100)}%`}
				/>
			</div>
		</div>
	);
}

/** The volume the slider shows: none while muted, the video's otherwise. */
function readShownVolume(muted: boolean, volume: number): number {
	if (muted) return 0;
	return volume;
}

/**
 * The seek bar, as Linear's: a 4px round track in white at 16%, what has loaded at 25%, what has
 * played at 75%, its playhead a 2×12px mark; over it, where the pointer is, a 2px ghost tick at
 * 70% inside the track, fading in. Dragged or clicked anywhere on it, the video moves there; the arrow keys move it
 * 5 s.
 */
function Seek({
	at,
	length,
	buffered,
	label,
	onSeek,
}: {
	at: number;
	length: number;
	buffered: number;
	label: string;
	onSeek(at: number): void;
}) {
	return (
		<Track
			orientation="horizontal"
			value={at}
			max={length}
			buffered={buffered}
			label={label}
			step={SEEK_STEP_SECONDS}
			onChange={onSeek}
			valueText={`${clock(at)} / ${clock(length)}`}
		/>
	);
}

/** Where the pointer is along a track, from its start, 0 to 1. */
type Ratio = number;

/**
 * A track a pointer drags along, seek bar or volume: its round 4px track, its fill to `value` of
 * `max`, `buffered` (horizontal) under the fill, and its head; a slider to screen readers, moved by
 * the arrow keys `step` at a time. Horizontal it runs left to right whatever the page's direction,
 * as a video's time does; vertical it runs up from its foot.
 */
function Track({
	orientation,
	value,
	max,
	buffered = 0,
	label,
	step,
	valueText,
	onChange,
}: {
	orientation: "horizontal" | "vertical";
	value: number;
	max: number;
	buffered?: number;
	label: string;
	step: number;
	valueText: string;
	onChange(value: number): void;
}) {
	const area = useRef<HTMLDivElement>(null);
	const dragging = useRef(false);
	const [hover, setHover] = useState<Ratio | null>(null);
	const played = toRatio(value, max);

	/**
	 * Where the pointer is along the track, 0 to 1: across from its left, or up from its foot.
	 *   horizontal, 100px wide, the pointer 25px in → 0.25;  vertical, 56px, 14px from the foot → 0.25
	 */
	function readRatio(event: PointerEvent<HTMLDivElement>): Ratio {
		const box = area.current?.getBoundingClientRect();
		if (!box) return 0;
		if (orientation === "horizontal") return clampRatio((event.clientX - box.left) / box.width);
		return clampRatio((box.bottom - event.clientY) / box.height);
	}

	/** Takes the pointer and moves the value to it. */
	function onPointerDown(event: PointerEvent<HTMLDivElement>) {
		if (event.button !== 0 || max === 0) return;
		event.currentTarget.setPointerCapture(event.pointerId);
		dragging.current = true;
		onChange(readRatio(event) * max);
	}

	/** Follows the pointer: the ghost head where it is, and the value with it while dragged. */
	function onPointerMove(event: PointerEvent<HTMLDivElement>) {
		const ratio = readRatio(event);
		setHover(ratio);
		if (dragging.current) onChange(ratio * max);
	}

	/** Moves the value with the arrow keys, Home and End. */
	function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
		const next = readKeyValue({ key: event.key, value, max, step });
		if (next === null) return;
		event.preventDefault();
		event.stopPropagation();
		onChange(next);
	}

	return (
		<div
			ref={area}
			role="slider"
			tabIndex={0}
			aria-label={label}
			aria-orientation={orientation}
			aria-valuemin={0}
			aria-valuemax={max}
			aria-valuenow={value}
			aria-valuetext={valueText}
			onPointerDown={onPointerDown}
			onPointerMove={onPointerMove}
			onPointerUp={() => {
				dragging.current = false;
			}}
			onPointerLeave={() => setHover(null)}
			onKeyDown={onKeyDown}
			className={trackArea({ orientation })}
		>
			<div className={trackRail({ orientation })}>
				<Fill orientation={orientation} ratio={toRatio(buffered, max)} shade="buffered" />
				<Fill orientation={orientation} ratio={played} shade="played" />
				<Head orientation={orientation} ratio={played} />
				<Ghost orientation={orientation} ratio={hover} />
			</div>
		</div>
	);
}

/** Where a track takes the pointer: the seek bar the pill's width left, 28px tall; the volume 56px. */
const trackArea = cva(
	"relative flex cursor-pointer touch-none items-center justify-center rounded-pill outline-none focus-visible:outline-2 focus-visible:outline-white/55",
	{
		variants: {
			orientation: { horizontal: "h-7 min-w-16 flex-1 px-1", vertical: "h-14 w-4" },
		},
	},
);

/** The 4px round track itself, in white at 16%. */
const trackRail = cva("relative rounded-pill bg-white/16", {
	variants: { orientation: { horizontal: "h-1 w-full", vertical: "h-full w-1" } },
});

/** What a track fills: loaded at 25%, played (or the volume) at 75%, from its start. */
const fill = cva("absolute rounded-pill", {
	variants: {
		orientation: { horizontal: "inset-y-0 left-0", vertical: "inset-x-0 bottom-0" },
		shade: { buffered: "bg-white/25", played: "bg-white/75" },
	},
});

/** A track's fill to `ratio` of it. */
function Fill({
	orientation,
	ratio,
	shade,
}: {
	orientation: "horizontal" | "vertical";
	ratio: Ratio;
	shade: "buffered" | "played";
}) {
	const size = `${ratio * 100}%`;
	const style = orientation === "horizontal" ? { width: size } : { height: size };
	return <div className={fill({ orientation, shade })} style={style} />;
}

/**
 * A track's head at `ratio` of it: the seek bar's playhead, a 2×12px mark in Linear's near-white
 * lch(100 5 286.91); the volume's 8px white knob.
 */
const head = cva("pointer-events-none absolute", {
	variants: {
		orientation: {
			horizontal:
				"top-1/2 h-3 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-pill bg-[lch(100%_5_286.91)]",
			vertical: "left-1/2 size-2 -translate-x-1/2 translate-y-1/2 rounded-full bg-white",
		},
	},
});

/** The head at `ratio` of the track. */
function Head({ orientation, ratio }: { orientation: "horizontal" | "vertical"; ratio: Ratio }) {
	const place = `${ratio * 100}%`;
	const style = orientation === "horizontal" ? { left: place } : { bottom: place };
	return <div className={head({ orientation })} style={style} />;
}

/**
 * The seek bar's ghost head where the pointer is, as Linear's: a 2px tick inside the 4px track, in
 * white at 70%, fading in; none on the volume, or with no pointer over it.
 */
function Ghost({
	orientation,
	ratio,
}: {
	orientation: "horizontal" | "vertical";
	ratio: Ratio | null;
}) {
	if (orientation === "vertical" || ratio === null) return null;
	return (
		<div
			className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 animate-appear rounded-pill bg-white/70"
			style={{ left: `${ratio * 100}%` }}
		/>
	);
}

/**
 * The value a key moves a track to; null for a key it leaves alone:
 *   ArrowRight / ArrowUp → value + step;  ArrowLeft / ArrowDown → value − step;  Home → 0;  End → max
 */
function readKeyValue({
	key,
	value,
	max,
	step,
}: {
	key: string;
	value: number;
	max: number;
	step: number;
}): number | null {
	if (key === "ArrowRight" || key === "ArrowUp") return Math.min(value + step, max);
	if (key === "ArrowLeft" || key === "ArrowDown") return Math.max(value - step, 0);
	if (key === "Home") return 0;
	if (key === "End") return max;
	return null;
}

/**
 * `value` as a share of `max`, 0 to 1; none of a track with no length yet:
 *   (12, 48) → 0.25;  (5, 0) → 0
 */
function toRatio(value: number, max: number): Ratio {
	if (max <= 0) return 0;
	return clampRatio(value / max);
}

/** A ratio held within 0 and 1. */
function clampRatio(ratio: number): Ratio {
	return Math.min(Math.max(ratio, 0), 1);
}

/** A time on the pill: 12/500, Western digits in a fixed width, white at 55%. */
function Clock({ seconds }: { seconds: number }) {
	return (
		<span className="shrink-0 px-1 text-meta font-medium text-white/55 tabular-nums">
			{clock(seconds)}
		</span>
	);
}

/**
 * The speed, as a select of SPEEDS on the pill, 12/500, its value centred in a 48px pill, as wide
 * as its longest ("0.25×"), so the pill keeps its width as the speed changes: "1×" until changed.
 * As Linear's, hovered or focused it fills with glass (white at 16%, blurred 8px) rather than a
 * ring, which Chrome would otherwise draw around a select the moment it is clicked. Its tooltip
 * names it with its keys: "Playback speed [<] or [>]".
 */
function Speed({
	value,
	label,
	onChange,
}: {
	value: number;
	label: string;
	onChange(rate: number): void;
}) {
	return (
		<Tooltip content={<ControlHint label={label} keys={["<", ">"]} />}>
			<select
				aria-label={label}
				data-track="player-speed"
				value={value}
				onChange={(event) => onChange(Number(event.target.value))}
				className="h-7 w-12 shrink-0 cursor-pointer appearance-none rounded-pill bg-transparent text-center text-meta font-medium text-white transition-colors duration-100 outline-none [text-align-last:center] hover:bg-white/16 hover:backdrop-blur-[8px] focus:bg-white/16 focus:backdrop-blur-[8px]"
			>
				{SPEEDS.map((speed) => (
					<SpeedOption key={speed} speed={speed} />
				))}
			</select>
		</Tooltip>
	);
}

/** One speed in the select: 1.25 → "1.25×". */
function SpeedOption({ speed }: { speed: number }) {
	return <option value={speed}>{speed}×</option>;
}

/** The video itself, contained in the frame; it has no caption track (ours burn them in). */
function Footage(props: ComponentProps<"video">) {
	return <video playsInline preload="metadata" className="size-full object-contain" {...props} />;
}

/**
 * Plays the video. A refusal (no sound allowed yet, or a missing file) is expected, not an
 * error: the video simply stays paused, and its pause state keeps the controls in view.
 */
async function play(element: HTMLVideoElement | null) {
	if (element) await safe(element.play());
}

/** The play button's icon: pause while playing, play otherwise. */
function PlayIcon({ playing }: { playing: boolean }) {
	if (playing) return <Pause className="size-4 fill-current" aria-hidden />;
	return <Play className="size-4 fill-current" aria-hidden />;
}

/** The full screen button's icon: corners pointing in while the player fills the screen, out otherwise. */
function FullIcon({ full }: { full: boolean }) {
	if (full) return <Minimize className="size-4" aria-hidden />;
	return <Maximize className="size-4" aria-hidden />;
}

/** The sound button's icon: crossed out while muted. */
function SoundIcon({ muted }: { muted: boolean }) {
	if (muted) return <VolumeX className="size-4" aria-hidden />;
	return <Volume2 className="size-4" aria-hidden />;
}

/**
 * Seconds as mm:ss, as Linear's pill shows them:
 *   72.4 → "01:12";  5 → "00:05";  239 → "03:59"
 */
function clock(seconds: number): string {
	const whole = Math.floor(seconds);
	const minutes = String(Math.floor(whole / SECONDS_PER_MINUTE)).padStart(2, "0");
	const rest = String(whole % SECONDS_PER_MINUTE).padStart(2, "0");
	return `${minutes}:${rest}`;
}
