"use client";

import type { AgentTask } from "@xhire/common";
import type { Room } from "livekit-client";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef } from "react";

import { track } from "@/analytics/client";
import { platform } from "@/components/call/browser";
import { Preview } from "@/components/call/camera";
import { Checklist } from "@/components/call/checklist";
import { useVoice, type Voice } from "@/components/call/checks";
import { chime } from "@/components/call/chime";
import { type Tracks, usePreview, usePrompt } from "@/components/call/devices";
import { Pickers } from "@/components/call/pickers";
import type { Problem } from "@/components/call/problems";
import { Recorder } from "@/components/call/recorder";
import { Asking, Trouble } from "@/components/call/trouble";
import { Button } from "@/components/common/button";
import { Skeleton } from "@/components/common/skeleton";

type Props = {
	title: string;
	task: AgentTask;
	room: Room;
	userAgent: string | null;
	join: (tracks: Tracks) => void;
};

/** Before the call: the candidate checks their camera, mic and speaker, then joins with them. */
export function Lobby({ title, task, room, userAgent, join }: Props) {
	const { preview, retry, handOver } = usePreview(userAgent);
	useBlocked(task, preview.state === "failed" ? preview.problem : null);
	if (preview.state === "opening") return <Opening title={title} task={task} room={room} />;
	if (preview.state === "failed") return <Trouble problem={preview.problem} retry={retry} />;

	function enter(tracks: Tracks) {
		handOver();
		join(tracks);
	}

	return <Ready title={title} task={task} room={room} tracks={preview} join={enter} />;
}

/** Reports each new problem once, not every retry that meets it again. */
function useBlocked(task: AgentTask, problem: Problem | null): void {
	const reported = useRef<string | null>(null);
	useEffect(() => {
		if (problem === null) return;
		const { reason, device } = problem;
		const key = `${reason}:${device}`;
		if (reported.current === key) return;
		reported.current = key;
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
function Opening({ title, task, room }: { title: string; task: AgentTask; room: Room }) {
	if (!usePrompt()) return <Loading title={title} task={task} room={room} />;
	return <Asking />;
}

/** The lobby while the devices open: only the camera and pickers wait for them. */
function Loading({ title, task, room }: { title: string; task: AgentTask; room: Room }) {
	const t = useTranslations("call.lobby");
	return (
		<Shell>
			<div role="status" className="flex flex-col gap-3">
				<Skeleton className="aspect-video w-full rounded-lg" />
				<Skeleton className="h-9 w-full" />
				<span className="sr-only">{t("opening")}</span>
			</div>
			<Panel title={title} task={task} room={room} voice={null} />
		</Shell>
	);
}

/** Both devices live: the checks run, and Join opens once the mic hears the candidate. */
function Ready({ title, task, room, tracks, join }: Omit<Props, "userAgent"> & { tracks: Tracks }) {
	const voice = useVoice(tracks.microphone);
	useEffect(() => {
		if (voice.heard) track("lobby-ready", { task });
	}, [voice.heard, task]);

	return (
		<Shell>
			<div className="flex flex-col gap-3">
				<Preview camera={tracks.camera} />
				<Pickers tracks={tracks} room={room} />
			</div>
			<Panel title={title} task={task} room={room} voice={voice} join={() => join(tracks)} />
			<Recorder microphone={tracks.microphone.mediaStreamTrack} />
		</Shell>
	);
}

/**
 * What the lobby says of the recording, by the call's task: an interview's notice, or the
 * playground's test call's.
 *   "screening-interview" → "recorded";  "playground-call" → "recordedTest"
 */
function readRecordedNotice(task: AgentTask): "recorded" | "recordedTest" {
	if (task === "playground-call") return "recordedTest";
	return "recorded";
}

/**
 * The title, checks, recording notice (an interview's, or a test call's for the playground's
 * `task`) and Join; `voice` is null while the devices open.
 */
function Panel({
	title,
	task,
	room,
	voice,
	join,
}: {
	title: string;
	task: AgentTask;
	room: Room;
	voice: Voice | null;
	join?: () => void;
}) {
	const t = useTranslations("call");
	return (
		<div className="flex flex-col items-start gap-6">
			<h1 className="text-heading-md text-ink">{title}</h1>
			<Checklist voice={voice} play={() => void chime(room.getActiveDevice("audiooutput"))} />
			<p className="text-body-md text-body">{t(readRecordedNotice(task))}</p>
			<Button track="join-call" disabled={!voice?.heard} onClick={join}>
				{t("join")}
			</Button>
		</div>
	);
}
