"use client";

import {
	RoomAudioRenderer,
	useAgent,
	useLocalParticipant,
	useSessionContext,
	useTrackToggle,
	VideoTrack,
} from "@livekit/components-react";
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
import { useEffect, useState } from "react";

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

/** The user's camera in a small named tile: at the top end on a phone, the bottom start from md. */
function SelfView() {
	const t = useTranslations("call");
	return (
		<section className="absolute end-0 top-0 grid aspect-video w-32 place-items-center overflow-hidden rounded-md border border-hairline bg-canvas-elevated md:start-0 md:end-auto md:top-auto md:bottom-0 md:w-56">
			<Camera />
			<span className="absolute start-2 bottom-1.5 text-body-sm text-ink">{t("you")}</span>
		</section>
	);
}

/** The user's camera, mirrored, or a placeholder while it is off. */
function Camera() {
	const { isCameraEnabled } = useLocalParticipant();
	const { cameraTrack } = useSessionContext().local;
	if (!isCameraEnabled || cameraTrack === undefined)
		return <UserRound className="size-6 text-mute" aria-hidden />;
	return (
		<VideoTrack
			trackRef={cameraTrack}
			className="absolute inset-0 size-full -scale-x-100 object-cover"
		/>
	);
}

/** The call's title, then its controls in the middle: microphone, camera, captions, leave. */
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
			<div className="col-start-2 flex items-center gap-3">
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
