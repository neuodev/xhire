"use client";

import type { InterviewProgress, VoiceSetup } from "@xhire/common";

import { Call } from "@/components/call/call";
import { useVoiceAgent } from "@/components/call/preparation";
import { Preparing, SLOW_PREPARING } from "@/components/call/preparing";
import { useLater } from "@/hooks/later";
import type { JoinAnswer } from "@/server/calls";

/**
 * The screening interview's call, once its assistant is ready: the page wakes the call's voice
 * agent as it opens (`prepare`: server/calls.ts, prepareVoiceAgent), saying so meanwhile, and once
 * that took a while, that it can take up to a minute; then the lobby, whose join opens the call
 * (`connect`: connectScreening). A wake that failed shows the lobby all the same, as the join
 * assigns the agent again and says why it cannot. Both come from the page, bound to the
 * application, so the call takes no server module of its own, and a story can hand it its own.
 *
 *   page opens → "Getting the assistant ready…" (10 to 60 s cold, about 1 s warm) → lobby → join
 */
export function ScreeningCall({
	prepare,
	connect,
	title,
	progress,
	back,
	userAgent,
}: {
	/** Wakes the call's voice agent: prepareVoiceAgent, bound to the application and "screening". */
	prepare: () => Promise<void>;
	/** Opens the call: connectScreening, bound to the application. */
	connect: (voice: VoiceSetup) => Promise<JoinAnswer>;
	title: string;
	progress: InterviewProgress | null;
	back: string;
	userAgent: string | null;
}) {
	const ready = useVoiceAgent(prepare);
	const slow = useLater(!ready, SLOW_PREPARING);
	if (!ready) return <Preparing step="assistant" slow={slow} />;
	return (
		<Call
			task="screening-interview"
			connect={connect}
			title={title}
			progress={progress}
			back={back}
			userAgent={userAgent}
			panel={null}
		/>
	);
}
