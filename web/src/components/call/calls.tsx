"use client";

import { type PlaygroundCallId, route, safe, type VoiceSetup } from "@xhire/common";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";

import { Call } from "@/components/call/call";
import { Preparing, SLOW_PREPARING } from "@/components/call/preparing";
import { PlaygroundForm, type PlaygroundSetup } from "@/components/playground/setup";
import { useLater } from "@/hooks/later";
import type { JoinAnswer } from "@/server/calls";

/**
 * The voice agent's test call, each part its own page, so the browser's back goes from one to the
 * one before:
 *
 *   /admin/playground/call            the form (PlaygroundStart), whose start wakes the assistant
 *   /admin/playground/call/5d1c…      the call's lobby and call (PlaygroundRoom)
 *   /admin/playground/call/5d1c…/steps its steps to its video, in the room's place once it ends
 */

/** Where the form is: being filled (`failed` once a start failed), or its assistant waking. */
type Stage = { kind: "form"; failed: boolean } | { kind: "waking" };

/**
 * The form, whose start makes the test call and wakes its assistant (`start`:
 * server/playground.ts, startPlaygroundCall), saying so over the page meanwhile, then opens the
 * call's own page. A start that fails comes back to the form, saying so. `start` comes from the
 * page, so a story can hand it its own.
 *
 *   form → "Getting the assistant ready…" (about 1 s warm, 10 to 60 s cold) → /admin/playground/call/5d1c…
 */
export function PlaygroundStart({
	start,
}: {
	start: (setup: PlaygroundSetup) => Promise<PlaygroundCallId>;
}) {
	const [stage, setStage] = useState<Stage>({ kind: "form", failed: false });
	const router = useRouter();

	/** Starts the call on `setup`, then goes to its page; back to the form when it cannot wake. */
	async function startCall(setup: PlaygroundSetup) {
		setStage({ kind: "waking" });
		const started = await safe(start(setup));
		if (started.errored()) return setStage({ kind: "form", failed: true });
		router.push(route("adminPlaygroundRoom", { id: started.unwrap() }));
	}

	if (stage.kind === "form") return <PlaygroundForm failed={stage.failed} start={startCall} />;
	return <Waking />;
}

/**
 * The screen while the test call's assistant wakes, over the page as the call is, saying so once
 * it takes long (a container starting cold).
 */
function Waking() {
	const slow = useLater(true, SLOW_PREPARING);
	return (
		<FullScreen>
			<Preparing step="assistant" slow={slow} />
		</FullScreen>
	);
}

/**
 * The test call's own page: its lobby and call over the whole page, as a candidate has theirs,
 * joining on the setup it was made with (`connect`: connectPlaygroundCall, bound to the call). Once
 * it ends, however it ended, or the tester leaves it, its steps take its place (afterCall).
 */
export function PlaygroundRoom({
	id,
	connect,
	userAgent,
}: {
	id: PlaygroundCallId;
	connect: (voice: VoiceSetup) => Promise<JoinAnswer>;
	userAgent: string | null;
}) {
	const t = useTranslations("admin.playground.call");
	/** The call's steps, where it goes once it ends, or the tester leaves it. */
	const steps = route("adminPlaygroundSteps", { id });
	return (
		<FullScreen>
			<Call
				task="playground-call"
				connect={connect}
				title={t("title")}
				progress={null}
				back={steps}
				afterCall={steps}
				userAgent={userAgent}
				panel={null}
			/>
		</FullScreen>
	);
}

/** Covers the admin's shell, as the call fills the screen wherever it is. */
function FullScreen({ children }: { children: ReactNode }) {
	return <div className="fixed inset-0 z-50 flex flex-col bg-canvas">{children}</div>;
}
