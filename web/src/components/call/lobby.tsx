"use client";

import type { CallTask } from "@xhire/common";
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

/** What the lobby waits for before Join, beyond the devices: its check in the list, and if it passed. */
export type Preparation = { check: ReactNode; ready: boolean };

type Props = {
	title: string;
	task: CallTask;
	room: Room;
	userAgent: string | null;
	preparation: Preparation | null;
	join: (tracks: Tracks) => void;
};

/** Before the call: the candidate checks their camera, mic and speaker, then joins with them. */
export function Lobby({ title, task, room, userAgent, preparation, join }: Props) {
	const { preview, retry, handOver } = usePreview(userAgent);
	useBlocked(task, preview.state === "failed" ? preview.problem : null);
	if (preview.state === "opening")
		return <Opening title={title} room={room} preparation={preparation} />;
	if (preview.state === "failed") return <Trouble problem={preview.problem} retry={retry} />;

	function enter(tracks: Tracks) {
		handOver();
		join(tracks);
	}

	return (
		<Ready
			title={title}
			task={task}
			room={room}
			preparation={preparation}
			tracks={preview}
			join={enter}
		/>
	);
}

/** Reports each new problem once, not every retry that meets it again. */
function useBlocked(task: CallTask, problem: Problem | null): void {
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
function Opening({
	title,
	room,
	preparation,
}: {
	title: string;
	room: Room;
	preparation: Preparation | null;
}) {
	if (!usePrompt()) return <Loading title={title} room={room} preparation={preparation} />;
	return <Asking />;
}

/** The lobby while the devices open: only the camera and pickers wait for them. */
function Loading({
	title,
	room,
	preparation,
}: {
	title: string;
	room: Room;
	preparation: Preparation | null;
}) {
	const t = useTranslations("call.lobby");
	return (
		<Shell>
			<div role="status" className="flex flex-col gap-3">
				<Skeleton className="aspect-video w-full rounded-lg" />
				<Skeleton className="h-9 w-full" />
				<span className="sr-only">{t("opening")}</span>
			</div>
			<Panel title={title} room={room} voice={null} preparation={preparation} />
		</Shell>
	);
}

/**
 * Both devices live: the checks run, and Join opens once the mic hears the candidate and what the
 * call needs (`preparation`) is here.
 */
function Ready({
	title,
	task,
	room,
	preparation,
	tracks,
	join,
}: Omit<Props, "userAgent"> & { tracks: Tracks }) {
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
			<Panel
				title={title}
				room={room}
				voice={voice}
				preparation={preparation}
				join={() => join(tracks)}
			/>
			<Recorder microphone={tracks.microphone.mediaStreamTrack} />
		</Shell>
	);
}

/** The title, checks, recording notice and Join; `voice` is null while the devices open. */
function Panel({
	title,
	room,
	voice,
	preparation,
	join,
}: {
	title: string;
	room: Room;
	voice: Voice | null;
	preparation: Preparation | null;
	join?: () => void;
}) {
	const t = useTranslations("call");
	const prepared = preparation === null || preparation.ready;
	return (
		<div className="flex flex-col items-start gap-6">
			<h1 className="text-heading-md text-ink">{title}</h1>
			<Checklist voice={voice} play={() => void chime(room.getActiveDevice("audiooutput"))}>
				{preparation?.check}
			</Checklist>
			<p className="text-body-md text-body">{t("recorded")}</p>
			<Button track="join-call" disabled={!voice?.heard || !prepared} onClick={join}>
				{t("join")}
			</Button>
		</div>
	);
}
