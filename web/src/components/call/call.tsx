"use client";

import { SessionProvider, type UseSessionReturn, useSession } from "@livekit/components-react";
import { type CallTask, safePromise } from "@xhire/common";
import { MediaDeviceFailure, TokenSource } from "livekit-client";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";

import { track } from "@/analytics/client";
import { Room } from "@/components/call/room";
import { Button } from "@/components/common/button";
import type { Connection } from "@/server/livekit";

/** How a call ends: the user left, or the agent or the connection dropped. */
export type Ending = "left" | "failed";

/** Where the call is: before joining, in it, or out of it, and why. */
type Stage = "lobby" | "in-call" | "denied" | Ending;

/** Milliseconds in a second. */
const MS_PER_SECOND = 1000;

/** Whole seconds since `start`, a Date.now() timestamp. */
function secondsSince(start: number): number {
	return Math.round((Date.now() - start) / MS_PER_SECOND);
}

/**
 * A voice call with our agent, laid out like a meeting. The task decides what the agent does;
 * the call only passes it to `connect` and to analytics.
 */
export function Call({
	task,
	connect,
	title,
}: {
	task: CallTask;
	connect: (task: CallTask) => Promise<Connection>;
	title: string;
}) {
	const tokenSource = useMemo(() => TokenSource.literal(() => connect(task)), [connect, task]);
	const session = useSession(tokenSource);
	const [stage, setStage] = useState<Stage>("lobby");
	const joinedAt = useRef(0);

	// Leaving the page by a link or the back button ends the call too; LiveKit itself handles a
	// reload or a closed tab.
	const { end: endSession } = session;
	useEffect(() => () => void endSession(), [endSession]);

	// Shows the call at once: start() resolves only when the agent is ready.
	async function join() {
		setStage("in-call");
		joinedAt.current = Date.now();
		const joined = await safePromise(
			session.start({ tracks: { microphone: { enabled: true }, camera: { enabled: true } } }),
		);
		const error = joined.error();
		if (error === undefined) return track("call-joined", { task });
		await session.end();
		const denied = MediaDeviceFailure.getFailure(error) !== undefined;
		track("call-failed", { task, reason: denied ? "denied" : "unreachable" });
		setStage(denied ? "denied" : "failed");
	}

	// Leaves the room screen first, so closing the connection does not read as a drop.
	async function end(ending: Ending) {
		setStage(ending);
		if (ending === "failed") track("call-failed", { task, reason: "dropped" });
		else track("call-left", { task, seconds: secondsSince(joinedAt.current) });
		await session.end();
	}

	return (
		<div className="flex h-dvh flex-col bg-canvas text-ink scheme-dark">
			<Screen stage={stage} session={session} title={title} join={join} end={end} />
		</div>
	);
}

/** The screen for the call's stage. */
function Screen({
	stage,
	session,
	title,
	join,
	end,
}: {
	stage: Stage;
	session: UseSessionReturn;
	title: string;
	join: () => Promise<void>;
	end: (ending: Ending) => Promise<void>;
}) {
	const t = useTranslations("call");
	if (stage === "in-call")
		return (
			<SessionProvider session={session}>
				<Room title={title} end={end} />
			</SessionProvider>
		);
	if (stage === "left") return <Notice message={t("left")} action={t("rejoin")} onAction={join} />;
	if (stage === "denied")
		return <Notice message={t("denied")} action={t("retry")} onAction={join} />;
	if (stage === "failed")
		return <Notice message={t("failed")} action={t("retry")} onAction={join} />;
	return <Lobby title={title} join={join} />;
}

/** The call's title and the button that joins it. */
function Lobby({ title, join }: { title: string; join: () => void }) {
	const t = useTranslations("call");
	return (
		<Centered>
			<h1 className="text-heading-md text-ink">{title}</h1>
			<Button size="lg" track="join-call" onClick={join}>
				{t("join")}
			</Button>
		</Centered>
	);
}

/** Why the user is out of the call, and the button that joins again. */
function Notice({
	message,
	action,
	onAction,
}: {
	message: string;
	action: string;
	onAction: () => void;
}) {
	return (
		<Centered>
			<p role="status" className="max-w-sm text-body-lg text-body">
				{message}
			</p>
			<Button size="lg" variant="secondary" track="rejoin-call" onClick={onAction}>
				{action}
			</Button>
		</Centered>
	);
}

/** A screen's content, centred. */
function Centered({ children }: { children: ReactNode }) {
	return (
		<main className="flex flex-1 flex-col items-center justify-center gap-6 px-6 text-center">
			{children}
		</main>
	);
}
