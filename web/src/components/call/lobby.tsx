"use client";

import { useMediaDeviceSelect } from "@livekit/components-react";
import type { CallTask } from "@xhire/common";
import type { LocalAudioTrack, LocalVideoTrack, Room } from "livekit-client";
import { type LucideIcon, Mic, Video, Volume2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { track } from "@/analytics/client";
import { platform } from "@/components/call/browser";
import { MIRRORED } from "@/components/call/camera";
import { Checklist } from "@/components/call/checklist";
import { useVoice, type Voice as VoiceCheck } from "@/components/call/checks";
import { chime } from "@/components/call/chime";
import { type Tracks, usePreview, usePrompt } from "@/components/call/devices";
import { Access, Drawing } from "@/components/call/drawing";
import { Remedy, Title } from "@/components/call/help";
import { type Problem, type Reason, refused } from "@/components/call/problems";
import { Voice } from "@/components/call/voice";
import { Button } from "@/components/common/button";
import { Select } from "@/components/common/select";
import { Skeleton } from "@/components/common/skeleton";
import { useCopy } from "@/hooks/copy";

type Props = {
	title: string;
	task: CallTask;
	room: Room;
	userAgent: string | null;
	join: (tracks: Tracks) => void;
};

/** Before the call: the candidate checks their camera, mic and speaker, then joins with them. */
export function Lobby(props: Props) {
	const { preview, retry, handOver } = usePreview(props.userAgent);
	useBlocked(props.task, preview.state === "failed" ? preview.problem : null);
	if (preview.state === "opening") return <Opening title={props.title} room={props.room} />;
	if (preview.state === "failed") return <Trouble problem={preview.problem} retry={retry} />;

	function join(tracks: Tracks) {
		handOver();
		props.join(tracks);
	}

	return <Ready {...props} tracks={preview} join={join} />;
}

/** Reports each new problem once, not every retry that meets it again. */
function useBlocked(task: CallTask, problem: Problem | null): void {
	const reported = useRef<string | null>(null);
	useEffect(() => {
		if (problem === null) return;
		const { reason, device } = problem;
		if (reported.current === `${reason}:${device}`) return;
		reported.current = `${reason}:${device}`;
		track("lobby-blocked", { task, reason, device, browser: platform().browser });
	}, [task, problem]);
}

/** The camera and pickers on the start side, the title, checks and Join on the end side. */
function Shell({ children }: { children: ReactNode }) {
	return (
		<main className="mx-auto grid w-full max-w-5xl flex-1 content-center items-center gap-8 overflow-y-auto p-6 md:grid-cols-[3fr_2fr] md:gap-12">
			{children}
		</main>
	);
}

/** While the devices open: the browser's prompt pointed out, or the lobby when it asks nothing. */
function Opening({ title, room }: { title: string; room: Room }) {
	if (!usePrompt()) return <Loading title={title} room={room} />;
	return <Asking />;
}

/** The lobby while the devices open: only the camera and pickers wait for them. */
function Loading({ title, room }: { title: string; room: Room }) {
	const t = useTranslations("call.lobby");
	return (
		<Shell>
			<div role="status" className="flex flex-col gap-3">
				<Skeleton className="aspect-video w-full rounded-lg" />
				<Skeleton className="h-9 w-full" />
				<span className="sr-only">{t("opening")}</span>
			</div>
			<Panel title={title} room={room} voice={null} />
		</Shell>
	);
}

/** Points to the browser's prompt, a little above the middle at any height. */
function Asking() {
	const t = useTranslations("call.lobby");
	return (
		<main className="grid flex-1 grid-rows-[2fr_auto_3fr] p-6">
			<div className="row-start-2 flex flex-col items-center gap-3 text-center">
				<Access />
				<h1 className="max-w-md text-balance text-heading-lg text-ink">{t("ask")}</h1>
			</div>
		</main>
	);
}

/** A problem's drawing, then what happened and what to do. */
function Trouble({ problem, retry }: { problem: Problem; retry: () => void }) {
	return (
		<Scene drawing={<Drawing problem={problem} />}>
			<h1 className="text-heading-md text-ink">
				<Title problem={problem} />
			</h1>
			<Remedy problem={problem} />
			<Continues problem={problem} />
			<Fix problem={problem} retry={retry} />
		</Scene>
	);
}

/**
 * The drawing at its own 320px beside the text, the pair centred. A drawing is 16:9 with its subject
 * in the middle third, so stretched across the camera's column its empty sides would push the text
 * far from it.
 */
function Scene({ drawing, children }: { drawing: ReactNode; children: ReactNode }) {
	return (
		<main className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center gap-6 overflow-y-auto p-6 md:flex-row md:gap-0">
			<div className="w-full max-w-80 shrink-0">{drawing}</div>
			<div aria-live="polite" className="flex max-w-sm flex-col items-start gap-4">
				{children}
			</div>
		</main>
	);
}

/** Allowing the devices in the browser's settings is watched, so the lobby goes on by itself. */
function Continues({ problem }: { problem: Problem }) {
	const t = useTranslations("call.lobby");
	if (!refused(problem)) return null;
	return <p className="text-body-md text-body">{t("continues")}</p>;
}

/**
 * Allow brings a closed prompt back, Copy link moves the interview to a computer or another browser,
 * and Try again covers what no event tells us has cleared. A block has no button: only the
 * browser's settings lift it.
 */
function Fix({ problem, retry }: { problem: Problem; retry: () => void }) {
	const t = useTranslations("call");
	if (problem.reason === "blocked") return null;
	if (problem.reason === "dismissed")
		return (
			<Button size="lg" track="allow-devices" onClick={retry}>
				{t("lobby.allow")}
			</Button>
		);
	if (ELSEWHERE.includes(problem.reason)) return <CopyLink />;
	return (
		<Button size="lg" variant="secondary" track="retry-devices" onClick={retry}>
			{t("retry")}
		</Button>
	);
}

/** Problems no retry fixes on this device: the interview moves to a computer or another browser. */
const ELSEWHERE: Reason[] = ["mobile", "unsupported", "missing"];

/** Copies this page's link, to open the interview elsewhere. */
function CopyLink() {
	const t = useTranslations("call.lobby");
	const { copied, copy } = useCopy();
	const label = copied ? t("copied") : t("copyLink");
	return (
		<Button
			size="lg"
			variant="secondary"
			track="copy-call-link"
			onClick={() => void copy(window.location.href)}
		>
			{label}
		</Button>
	);
}

/** Both devices live: the checks run, and Join opens once the mic hears the candidate. */
function Ready({ title, task, room, join, tracks }: Props & { tracks: Tracks }) {
	const voice = useVoice(tracks.microphone);
	useEffect(() => {
		if (voice.heard) track("lobby-ready", { task });
	}, [voice.heard, task]);

	return (
		<Shell>
			<div className="flex flex-col gap-3">
				<Tile camera={tracks.camera} speaking={voice.speaking} />
				<Pickers tracks={tracks} room={room} />
			</div>
			<Panel title={title} room={room} voice={voice} join={() => join(tracks)} />
		</Shell>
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

/** The title, checks, recording notice and Join; `voice` is null while the devices open. */
function Panel({
	title,
	room,
	voice,
	join,
}: {
	title: string;
	room: Room;
	voice: VoiceCheck | null;
	join?: () => void;
}) {
	const t = useTranslations("call");
	return (
		<div className="flex flex-col items-start gap-6">
			<h1 className="text-heading-md text-ink">{title}</h1>
			<Checklist voice={voice} play={() => void chime(room.getActiveDevice("audiooutput"))} />
			<p className="text-body-md text-body">{t("recorded")}</p>
			<Button size="lg" track="join-call" disabled={!voice?.heard} onClick={join}>
				{t("join")}
			</Button>
		</div>
	);
}

/** The candidate's camera, mirrored as a mirror shows a face, with their voice in the corner. */
function Tile({ camera, speaking }: { camera: LocalVideoTrack; speaking: boolean }) {
	const [video, setVideo] = useState<HTMLVideoElement | null>(null);
	useAttached(camera, video);
	return (
		<div className="relative aspect-video w-full overflow-hidden rounded-lg border border-hairline bg-canvas-elevated">
			<video ref={setVideo} muted playsInline className={MIRRORED} />
			<Voice speaking={speaking} />
		</div>
	);
}

/** The camera and mic pickers switch the preview's tracks; the speaker's sets the room's output. */
function Pickers({ tracks, room }: { tracks: Tracks; room: Room }) {
	const t = useTranslations("call.lobby");
	return (
		<div className="grid gap-2 sm:grid-cols-3">
			<Picker
				kind="videoinput"
				track={tracks.camera}
				icon={Video}
				label={t("camera")}
				id="pick-camera"
			/>
			<Picker
				kind="audioinput"
				track={tracks.microphone}
				icon={Mic}
				label={t("microphone")}
				id="pick-microphone"
			/>
			<Picker
				kind="audiooutput"
				room={room}
				icon={Volume2}
				label={t("speaker")}
				id="pick-speaker"
			/>
		</div>
	);
}

/** The devices of one kind; hidden when the browser lists none. */
function Picker({
	kind,
	track,
	room,
	icon,
	label,
	id,
}: {
	kind: MediaDeviceKind;
	track?: LocalAudioTrack | LocalVideoTrack;
	room?: Room;
	icon: LucideIcon;
	label: string;
	id: string;
}) {
	const { devices, activeDeviceId, setActiveMediaDevice } = useMediaDeviceSelect({
		kind,
		track,
		room,
	});
	if (devices.length === 0) return null;
	const options = devices.map((device) => ({ value: device.deviceId, label: device.label, icon }));
	return (
		<Select
			value={inUse(activeDeviceId, track, devices)}
			options={options}
			aria-label={label}
			track={id}
			fit
			onChange={(picked) => {
				if (picked !== null) void setActiveMediaDevice(picked);
			}}
		/>
	);
}

/**
 * The listed device in use. LiveKit says "default" until a pick, which names no camera and, in
 * Firefox, no speaker; the first listed is then the system's default.
 */
function inUse(
	active: string,
	track: LocalAudioTrack | LocalVideoTrack | undefined,
	devices: MediaDeviceInfo[],
): string | null {
	const device = track?.mediaStreamTrack.getSettings().deviceId ?? active;
	if (devices.some(({ deviceId }) => deviceId === device)) return device;
	return devices.at(0)?.deviceId ?? null;
}
