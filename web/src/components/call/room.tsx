"use client";

import {
	RoomAudioRenderer,
	useAgent,
	useIsSpeaking,
	useLocalParticipant,
	useSessionContext,
	useTrackToggle,
	VideoTrack,
} from "@livekit/components-react";
import { cx } from "class-variance-authority";
import { Track } from "livekit-client";
import {
	Captions as CaptionsIcon,
	CaptionsOff,
	type LucideIcon,
	Mic,
	MicOff,
	PhoneOff,
	UserRound,
	Video,
	VideoOff,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useState } from "react";

import { Agent } from "@/components/call/agent";
import type { Ending } from "@/components/call/call";
import { Transcript } from "@/components/call/transcript";
import { Button } from "@/components/common/button";

/** The call: the agent beside its transcript, the user's camera in a corner, the controls below. */
export function Room({ title, end }: { title: string; end: (ending: Ending) => Promise<void> }) {
	const [captions, setCaptions] = useState(true);
	useEndOnDrop(end);
	return (
		<main className="flex flex-1 flex-col gap-4 p-4">
			<div className="relative flex flex-1 flex-col items-center justify-center gap-12 px-2 md:flex-row md:gap-20">
				<Agent />
				<Transcript shown={captions} />
				<SelfView />
			</div>
			<Controls
				title={title}
				end={end}
				captions={captions}
				toggleCaptions={() => setCaptions((shown) => !shown)}
			/>
			<RoomAudioRenderer />
		</main>
	);
}

/** Ends the call when the agent never joins or leaves, or the connection drops. */
function useEndOnDrop(end: (ending: Ending) => Promise<void>): void {
	const session = useSessionContext();
	const agent = useAgent();
	const connected = useEver(session.isConnected);
	const agentJoined = useEver(agent.isConnected);
	const unavailable = agent.state === "failed";
	const dropped = (connected && !session.isConnected) || (agentJoined && !agent.isConnected);
	useEffect(() => {
		if (unavailable) void end("unavailable");
		else if (dropped) void end("failed");
	}, [unavailable, dropped, end]);
}

/** Whether `value` has been true at any point since mount. */
function useEver(value: boolean): boolean {
	const [ever, setEver] = useState(value);
	useEffect(() => {
		if (value) setEver(true);
	}, [value]);
	return ever;
}

/**
 * The user's camera in a floating tile, outlined while they speak: at the top end on a phone, the
 * bottom start from md. LiveKit's server decides who speaks and smooths the pauses between words,
 * so the outline holds through a sentence. Muting turns it off at once, before the server notices.
 */
function SelfView() {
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
			<Camera />
			<Voice speaking={speaking} muted={!isMicrophoneEnabled} />
			<span className="absolute start-2 bottom-2 rounded-pill bg-canvas/80 px-2 py-0.5 text-body-sm text-ink">
				{t("you")}
			</span>
		</section>
	);
}

/** Where each voice bar starts its bounce, in seconds, so the three rise out of step. */
const BAR_DELAYS = [-0.2, -0.6, 0];

/** The user's voice on their tile: dots at rest, bars while they speak, a red mic while muted. */
function Voice({ speaking, muted }: { speaking: boolean; muted: boolean }) {
	if (muted)
		return (
			<Badge className="bg-canvas/80">
				<MicOff className="size-3.5 text-error" />
			</Badge>
		);
	return (
		<Badge className={speaking ? "bg-primary text-on-primary" : "bg-canvas/80 text-mute"}>
			{BAR_DELAYS.map((delay) => (
				<Bar key={delay} delay={delay} bouncing={speaking} />
			))}
		</Badge>
	);
}

/** A small circle in the tile's top end corner; hidden from screen readers, who hear the call. */
function Badge({ className, children }: { className: string; children: ReactNode }) {
	return (
		<span
			aria-hidden
			className={cx(
				"absolute end-2 top-2 flex size-7 items-center justify-center gap-0.5 rounded-full transition-colors duration-200",
				className,
			)}
		>
			{children}
		</span>
	);
}

/** One voice bar: a dot that bounces while `bouncing`, unless the user prefers reduced motion. */
function Bar({ delay, bouncing }: { delay: number; bouncing: boolean }) {
	return (
		<span
			className={cx(
				"h-1 w-1 rounded-full bg-current motion-reduce:animate-none",
				bouncing ? "animate-speak" : "",
			)}
			style={{ animationDelay: `${delay}s` }}
		/>
	);
}

/**
 * The user's camera, mirrored, or an avatar while it is off. The video takes the tile's radius
 * itself: mirroring moves it to its own layer, which the tile's clip can miss at the corners.
 */
function Camera() {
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

/** The call's title, then a floating dock of its controls: microphone, camera, captions, leave. */
function Controls({
	title,
	end,
	captions,
	toggleCaptions,
}: {
	title: string;
	end: (ending: Ending) => Promise<void>;
	captions: boolean;
	toggleCaptions: () => void;
}) {
	const t = useTranslations("call");
	return (
		<footer className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
			<p className="hidden truncate text-label-sm text-body sm:block">{title}</p>
			<div className="col-start-2 flex items-center gap-3 rounded-pill border border-hairline bg-canvas-elevated p-2 shadow-float">
				<DeviceToggle
					source={Track.Source.Microphone}
					icons={{ on: Mic, off: MicOff }}
					labels={{ on: t("micOff"), off: t("micOn") }}
					track="toggle-microphone"
				/>
				<DeviceToggle
					source={Track.Source.Camera}
					icons={{ on: Video, off: VideoOff }}
					labels={{ on: t("cameraOff"), off: t("cameraOn") }}
					track="toggle-camera"
				/>
				<Toggle
					on={captions}
					onToggle={toggleCaptions}
					icons={{ on: CaptionsIcon, off: CaptionsOff }}
					labels={{ on: t("captionsOff"), off: t("captionsOn") }}
					track="toggle-captions"
				/>
				<Button
					variant="danger"
					size="icon-lg"
					track="leave-call"
					aria-label={t("leave")}
					title={t("leave")}
					onClick={() => end("left")}
				>
					<PhoneOff className="size-5" aria-hidden />
				</Button>
			</div>
		</footer>
	);
}

/** A control's on and off look. Labels name the action: an "on" label turns it off. */
type ToggleProps = {
	icons: { on: LucideIcon; off: LucideIcon };
	labels: { on: string; off: string };
	track: string;
};

/** Turns the microphone or camera on and off; red while off. */
function DeviceToggle({
	source,
	...props
}: ToggleProps & { source: Track.Source.Microphone | Track.Source.Camera }) {
	const { enabled, pending, toggle } = useTrackToggle({ source });
	return <Toggle {...props} on={enabled} pending={pending} alarm onToggle={() => toggle()} />;
}

/** A round on/off button. `alarm` turns it red while off, for a device the call needs. */
function Toggle({
	on,
	onToggle,
	pending = false,
	alarm = false,
	icons,
	labels,
	track,
}: ToggleProps & { on: boolean; onToggle: () => void; pending?: boolean; alarm?: boolean }) {
	const Icon = on ? icons.on : icons.off;
	const label = on ? labels.on : labels.off;
	const variant = !on && alarm ? "danger" : "secondary";
	return (
		<Button
			variant={variant}
			size="icon-lg"
			track={track}
			aria-label={label}
			title={label}
			disabled={pending}
			onClick={onToggle}
		>
			<Icon className="size-5" aria-hidden />
		</Button>
	);
}
