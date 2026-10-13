"use client";

import {
	BarVisualizer,
	RoomAudioRenderer,
	useAgent,
	useLocalParticipant,
	useSessionContext,
	useTrackToggle,
	VideoTrack,
} from "@livekit/components-react";
import { Track } from "livekit-client";
import { type LucideIcon, Mic, MicOff, PhoneOff, UserRound, Video, VideoOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useState } from "react";

import type { Ending } from "@/components/call/call";
import { Button } from "@/components/common/button";
import { Skeleton } from "@/components/common/skeleton";
import { Mark } from "@/components/logo";

/** The bars in the agent's voice visualizer. */
const BARS = 9;

/** The call itself: the agent and the user side by side, and the controls under them. */
export function Room({ title, end }: { title: string; end: (ending: Ending) => Promise<void> }) {
	const t = useTranslations("call");
	useEndOnDrop(end);
	return (
		<main className="flex flex-1 flex-col gap-4 p-4">
			<div className="grid flex-1 gap-4 md:grid-cols-2">
				<Tile name={t("agent")}>
					<AgentVoice />
				</Tile>
				<Tile name={t("you")}>
					<Camera />
				</Tile>
			</div>
			<Controls title={title} end={end} />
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
	const dropped =
		agent.state === "failed" ||
		(connected && !session.isConnected) ||
		(agentJoined && !agent.isConnected);
	useEffect(() => {
		if (dropped) void end("failed");
	}, [dropped, end]);
}

/** Whether `value` has been true at any point since mount. */
function useEver(value: boolean): boolean {
	const [ever, setEver] = useState(value);
	useEffect(() => {
		if (value) setEver(true);
	}, [value]);
	return ever;
}

/** A participant's tile, named at its bottom corner. */
function Tile({ name, children }: { name: string; children: ReactNode }) {
	return (
		<section className="relative flex min-h-48 items-center justify-center overflow-hidden rounded-lg border border-hairline bg-canvas-elevated">
			{children}
			<span className="absolute start-3 bottom-3 text-label-sm text-ink">{name}</span>
		</section>
	);
}

/** The agent as in our video: the mark on an ink disc, its voice under it. */
function AgentVoice() {
	return (
		<div className="flex flex-col items-center gap-3">
			<span className="flex size-24 items-center justify-center rounded-full bg-primary">
				<Mark inverted className="h-9" />
			</span>
			<Voice />
		</div>
	);
}

/** The agent's voice as blue bars: short stubs while quiet, rising and falling as it speaks. */
function Voice() {
	const agent = useAgent();
	if (agent.microphoneTrack === undefined) return <VoiceJoining />;
	return (
		<BarVisualizer
			track={agent.microphoneTrack}
			barCount={BARS}
			className="flex h-14 items-center gap-2"
		>
			<span className="w-2.5 rounded-full bg-link" />
		</BarVisualizer>
	);
}

/** The bars' shape while the agent joins. */
function VoiceJoining() {
	const t = useTranslations("call");
	const bars = Array.from({ length: BARS }, (_, index) => index);
	return (
		<div role="status" className="flex h-14 items-center gap-2">
			<span className="sr-only">{t("connecting")}</span>
			{bars.map((bar) => (
				<Skeleton key={bar} className="h-3 w-2.5 rounded-full" />
			))}
		</div>
	);
}

/** The user's camera, mirrored, or a placeholder while it is off. */
function Camera() {
	const { isCameraEnabled } = useLocalParticipant();
	const { cameraTrack } = useSessionContext().local;
	if (!isCameraEnabled || cameraTrack === undefined)
		return (
			<span className="flex size-20 items-center justify-center rounded-full bg-hairline-soft">
				<UserRound className="size-10 text-mute" aria-hidden />
			</span>
		);
	return (
		<VideoTrack
			trackRef={cameraTrack}
			className="absolute inset-0 size-full -scale-x-100 object-cover"
		/>
	);
}

/** The call's title, then its controls in the middle: microphone, camera, leave. */
function Controls({ title, end }: { title: string; end: (ending: Ending) => Promise<void> }) {
	const t = useTranslations("call");
	return (
		<footer className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
			<p className="hidden truncate text-label-sm text-body sm:block">{title}</p>
			<div className="col-start-2 flex items-center gap-3">
				<Toggle
					source={Track.Source.Microphone}
					icons={{ on: Mic, off: MicOff }}
					labels={{ on: t("micOff"), off: t("micOn") }}
					track="toggle-microphone"
				/>
				<Toggle
					source={Track.Source.Camera}
					icons={{ on: Video, off: VideoOff }}
					labels={{ on: t("cameraOff"), off: t("cameraOn") }}
					track="toggle-camera"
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

/** Turns the microphone or camera on and off; red while off. Labels name the action. */
function Toggle({
	source,
	icons,
	labels,
	track,
}: {
	source: Track.Source.Microphone | Track.Source.Camera;
	icons: { on: LucideIcon; off: LucideIcon };
	labels: { on: string; off: string };
	track: string;
}) {
	const { enabled, pending, toggle } = useTrackToggle({ source });
	const Icon = enabled ? icons.on : icons.off;
	const label = enabled ? labels.on : labels.off;
	const variant = enabled ? "secondary" : "danger";
	return (
		<Button
			variant={variant}
			size="icon-lg"
			track={track}
			aria-label={label}
			title={label}
			disabled={pending}
			onClick={() => toggle()}
		>
			<Icon className="size-5" aria-hidden />
		</Button>
	);
}
