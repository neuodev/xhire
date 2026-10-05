"use client";

import {
	RoomAudioRenderer,
	type UseSessionReturn,
	useAgent,
	useSessionMessages,
} from "@livekit/components-react";
import { cva, cx } from "class-variance-authority";
import { Mic, MicOff, SendHorizontal, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { createContext, type FormEvent, use, useEffect, useRef, useState } from "react";

import { Button } from "@/components/common/button";
import { textDirection } from "@/components/common/input";
import { Skeleton } from "@/components/common/skeleton";

// A conversation with our agent, embeddable anywhere: give it a LiveKit session (whose
// dispatch decides what the agent does) and a title. The user types, or turns the microphone
// on and talks; spoken turns appear as transcripts too, and the agent's voice plays through
// the room's audio.
export function Assistant({ session, title }: { session: UseSessionReturn; title: string }) {
	const agent = useAgent(session);

	return (
		<AssistantContext value={{ session, agent }}>
			<aside className="flex h-full min-h-0 flex-col bg-canvas-elevated">
				<Header title={title} />
				<Messages />
				<Connecting />
				<Failed />
				<Composer />
				<RoomAudioRenderer room={session.room} />
			</aside>
		</AssistantContext>
	);
}

type Context = { session: UseSessionReturn; agent: ReturnType<typeof useAgent> };

const AssistantContext = createContext<Context | null>(null);

function useAssistant(): Context {
	const context = use(AssistantContext);
	if (context === null) throw new Error("useAssistant must be used inside <Assistant>");
	return context;
}

// Ready for the user's turn: the agent has joined and is listening, thinking or speaking.
function useReady(): boolean {
	const { agent } = useAssistant();
	return agent.state === "listening" || agent.state === "thinking" || agent.state === "speaking";
}

function Header({ title }: { title: string }) {
	return (
		<header className="flex items-center gap-2 border-b border-hairline px-4 py-3">
			<Sparkles className="size-4 text-mute" aria-hidden />
			<h2 className="text-label-sm text-ink">{title}</h2>
		</header>
	);
}

// The user's messages sit at the end of the line, in ink; the agent's at the start.
const bubble = cva("max-w-[85%] whitespace-pre-wrap rounded-md px-3 py-2 text-body-md", {
	variants: {
		from: {
			user: "self-end bg-primary text-on-primary",
			agent: "self-start bg-hairline-soft text-ink",
		},
	},
});

function Messages() {
	const { session, agent } = useAssistant();
	const { messages } = useSessionMessages(session);
	const bottom = useRef<HTMLLIElement>(null);

	// Keep the latest message, or the agent thinking about its reply, in view.
	const count = messages.length;
	const thinking = agent.state === "thinking";
	useEffect(() => {
		if (count > 0 || thinking) bottom.current?.scrollIntoView({ block: "end" });
	}, [count, thinking]);

	// Connecting draws the conversation's skeleton in its place.
	if (agent.state === "connecting") return null;
	return (
		<ol className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 py-4">
			{messages.map((message) => (
				<Message key={message.id} text={message.message} isLocal={message.from?.isLocal} />
			))}
			<Thinking />
			<li ref={bottom} aria-hidden />
		</ol>
	);
}

// The agent's reply on its way: a bubble of pulsing dots where its message will appear.
function Thinking() {
	const t = useTranslations("assistant");
	const { agent } = useAssistant();
	if (agent.state !== "thinking") return null;
	return (
		<li
			role="status"
			className={bubble({ from: "agent", className: "flex h-10 items-center gap-1" })}
		>
			<span className="sr-only">{t("thinking")}</span>
			<Dot delay="[animation-delay:0ms]" />
			<Dot delay="[animation-delay:200ms]" />
			<Dot delay="[animation-delay:400ms]" />
		</li>
	);
}

function Dot({ delay }: { delay: string }) {
	return <span aria-hidden className={cx("size-1.5 animate-pulse rounded-full bg-mute", delay)} />;
}

// dir="auto": each message lays out by its own language.
function Message({ text, isLocal }: { text: string; isLocal: boolean | undefined }) {
	return (
		<li dir="auto" className={bubble({ from: sender(isLocal) })}>
			{text}
		</li>
	);
}

function sender(isLocal: boolean | undefined): "user" | "agent" {
	if (isLocal === true) return "user";
	return "agent";
}

// The conversation's shape while the agent joins: bubbles from both sides, standing in for
// the messages to come.
function Connecting() {
	const t = useTranslations("assistant");
	const { agent } = useAssistant();
	if (agent.state !== "connecting") return null;
	return (
		<div role="status" className="flex flex-1 flex-col gap-3 px-4 py-4">
			<span className="sr-only">{t("connecting")}</span>
			<Skeleton className="h-14 w-3/4 self-start rounded-md" />
			<Skeleton className="h-9 w-1/2 self-end rounded-md" />
			<Skeleton className="h-20 w-2/3 self-start rounded-md" />
		</div>
	);
}

function Failed() {
	const t = useTranslations("assistant");
	const { agent } = useAssistant();
	if (agent.state !== "failed") return null;
	return (
		<p role="alert" className="px-4 pb-2 text-body-sm text-error">
			{t("failed")}
		</p>
	);
}

// Where the user writes to the agent. The send arrow points the way the text runs.
function Composer() {
	const t = useTranslations("assistant");
	const { session } = useAssistant();
	const { send, isSending } = useSessionMessages(session);
	const ready = useReady();
	const [text, setText] = useState("");

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const message = text.trim();
		if (message === "" || !ready) return;
		setText("");
		await send(message);
	}

	return (
		<form onSubmit={submit} className="flex items-center gap-1 border-t border-hairline p-2">
			<Microphone />
			<input
				value={text}
				onChange={(event) => setText(event.target.value)}
				placeholder={t("placeholder")}
				aria-label={t("placeholder")}
				dir={textDirection(text)}
				disabled={!ready}
				className="h-8 min-w-0 flex-1 rounded-sm bg-transparent px-2 text-body-md text-ink placeholder:text-faint focus-visible:outline-2 focus-visible:outline-link disabled:opacity-50"
			/>
			<Button
				type="submit"
				size="icon"
				disabled={!ready || isSending || text.trim() === ""}
				aria-label={t("send")}
				title={t("send")}
			>
				<SendHorizontal className="size-4 rtl:-scale-x-100" aria-hidden />
			</Button>
		</form>
	);
}

// Off at first; the browser asks for permission the first time it turns on.
function Microphone() {
	const t = useTranslations("assistant");
	const { session } = useAssistant();
	const ready = useReady();
	const [on, setOn] = useState(false);

	async function toggle() {
		await session.room.localParticipant.setMicrophoneEnabled(!on);
		setOn(!on);
	}

	const label = microphoneLabel(on, t("talk"), t("stopTalking"));
	return (
		<Button
			variant="ghost"
			size="icon"
			disabled={!ready}
			aria-pressed={on}
			aria-label={label}
			title={label}
			onClick={toggle}
		>
			<MicrophoneIcon on={on} />
		</Button>
	);
}

function microphoneLabel(on: boolean, talk: string, stop: string): string {
	if (on) return stop;
	return talk;
}

function MicrophoneIcon({ on }: { on: boolean }) {
	if (on) return <MicOff className="size-4" aria-hidden />;
	return <Mic className="size-4" aria-hidden />;
}
