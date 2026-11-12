"use client";

import { type PlaygroundCallId, route, safe, type VoiceSetup } from "@xhire/common";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";

import { Call } from "@/components/call/call";
import { Preparing, SLOW_PREPARING } from "@/components/call/preparing";
import { PlaygroundForm, type PlaygroundSetup } from "@/components/playground/setup";
import { useLater } from "@/hooks/later";
import type { JoinAnswer } from "@/server/calls";

/**
 * Where the playground's test call is: its form (`failed` once a start failed), its assistant
 * waking, or the call itself, by its id.
 */
type Stage =
	| { kind: "form"; failed: boolean }
	| { kind: "waking" }
	| { kind: "call"; id: PlaygroundCallId };

/**
 * The voice agent's playground (/admin/playground/call): the form, then, once started, the call over
 * the whole screen as a candidate has it: its assistant waking (`start`: server/playground.ts,
 * startPlaygroundCall, which wakes its container), the lobby, and the call, whose join opens it on
 * the setup picked (`connect`: connectPlaygroundCall). Once it ends, or the tester leaves, the page
 * follows the call's steps to its video (?call=<id>). Both actions come from the page, so a story
 * can hand it its own.
 *
 *   form → "Getting the assistant ready…" → lobby → call → ?call=5d1c… (its steps, then its video)
 */
export function PlaygroundCall({
	start,
	connect,
	userAgent,
}: {
	/** Makes the test call and wakes its assistant: startPlaygroundCall. */
	start: (setup: PlaygroundSetup) => Promise<PlaygroundCallId>;
	/** Opens it: connectPlaygroundCall. */
	connect: (id: PlaygroundCallId, voice: VoiceSetup) => Promise<JoinAnswer>;
	userAgent: string | null;
}) {
	const [stage, setStage] = useState<Stage>({ kind: "form", failed: false });

	/** Starts the call on `setup`, back to the form, saying so, when its assistant cannot wake. */
	async function startCall(setup: PlaygroundSetup) {
		setStage({ kind: "waking" });
		const started = await safe(start(setup));
		if (started.errored()) return setStage({ kind: "form", failed: true });
		setStage({ kind: "call", id: started.unwrap() });
	}

	if (stage.kind === "form") return <PlaygroundForm failed={stage.failed} start={startCall} />;
	if (stage.kind === "waking") return <Waking />;
	return <TestCall id={stage.id} connect={connect} userAgent={userAgent} />;
}

/**
 * The screen while the test call's assistant wakes, over the page as the call is, saying so once
 * it takes long (a container starting cold: 10 to 60 s).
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
 * The test call, over the whole page, as a candidate has theirs; it leads to its own steps
 * (?call=<id>) once it ends or the tester leaves.
 */
function TestCall({
	id,
	connect,
	userAgent,
}: {
	id: PlaygroundCallId;
	connect: (id: PlaygroundCallId, voice: VoiceSetup) => Promise<JoinAnswer>;
	userAgent: string | null;
}) {
	const t = useTranslations("admin.playground.call");
	/** The call's steps, where it goes once it ends however it ended, or the tester leaves it. */
	const steps = route("adminPlaygroundCall", {}, { query: { call: id } });
	return (
		<FullScreen>
			<Call
				task="playground-call"
				connect={(voice) => connect(id, voice)}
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
