"use client";

import { type UseSessionReturn, useAgent, useSessionMessages } from "@livekit/components-react";
import { ArrowUp, Sparkles, X } from "lucide-react";
import { useTranslations } from "next-intl";
import {
	createContext,
	type KeyboardEvent,
	type MouseEvent,
	type ReactNode,
	type SubmitEvent,
	use,
	useEffect,
	useRef,
	useState,
} from "react";

import { useDockedAgent } from "@/components/agent/dock";
import { Button } from "@/components/common/button";
import { textDirection } from "@/components/common/input";
import { Skeleton } from "@/components/common/skeleton";
import { useGrow } from "@/hooks/grow";

/**
 * A conversation with our agent, embeddable anywhere: give it a LiveKit session (whose
 * dispatch decides what the agent does) and a title, and the actions its header ends with (the
 * floating card's close). The user and the agent chat by text, laid out as a quiet column: a
 * header, the agent's replies as plain text and the user's in soft grey blocks, then the box to
 * write in. It fills the box it is put in.
 */
export function Assistant({
	session,
	title,
	actions,
}: {
	session: UseSessionReturn;
	title: string;
	actions?: ReactNode;
}) {
	const agent = useAgent(session);

	return (
		<AssistantContext value={{ session, agent }}>
			<div className="flex h-full min-h-0 flex-col">
				<Header title={title} actions={actions} />
				<Messages />
				<Connecting />
				<Failed />
				<Composer />
			</div>
		</AssistantContext>
	);
}

/**
 * Our agent as Linear floats its own: a card over the page's bottom corner, rounded and lifted,
 * opened and closed from the "Agent" button in the bar under the page (agent/dock.tsx). Open with
 * the page. Closing only hides the card, so the session and its messages carry on under it.
 */
export function FloatingAssistant({
	session,
	title,
}: {
	session: UseSessionReturn;
	title: string;
}) {
	const t = useTranslations("assistant");
	const { open, close } = useDockedAgent();
	return (
		<aside
			aria-label={title}
			hidden={!open}
			className="fixed end-6 bottom-14 z-40 h-[min(40rem,calc(100dvh-5rem))] w-[min(26rem,calc(100vw-3rem))] overflow-hidden rounded-lg border border-hairline bg-canvas-elevated shadow-float"
		>
			<Assistant
				session={session}
				title={title}
				actions={
					<Button
						variant="ghost"
						size="icon"
						track="close-assistant"
						aria-label={t("close")}
						title={t("close")}
						onClick={close}
					>
						<X className="size-4" aria-hidden />
					</Button>
				}
			/>
		</aside>
	);
}

type Context = { session: UseSessionReturn; agent: ReturnType<typeof useAgent> };

const AssistantContext = createContext<Context | null>(null);

function useAssistant(): Context {
	const context = use(AssistantContext);
	if (context === null) throw new Error("useAssistant must be used inside <Assistant>");
	return context;
}

/** Ready for the user's turn: the agent has joined and is listening, thinking or speaking. */
function useReady(): boolean {
	const { agent } = useAssistant();
	return agent.state === "listening" || agent.state === "thinking" || agent.state === "speaking";
}

/** The sparkle and the title, then the actions at the end. */
function Header({ title, actions }: { title: string; actions: ReactNode }) {
	return (
		<header className="flex h-12 shrink-0 items-center gap-2 border-b border-hairline ps-4 pe-2">
			<Sparkles className="size-4 shrink-0 text-ink" aria-hidden />
			<h2 className="min-w-0 truncate text-label-sm text-ink">{title}</h2>
			<div className="ms-auto flex shrink-0 items-center gap-1">{actions}</div>
		</header>
	);
}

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
		<ol className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
			{messages.map((message) => (
				<Message key={message.id} text={message.message} isLocal={message.from?.isLocal} />
			))}
			<Thinking />
			<li ref={bottom} aria-hidden />
		</ol>
	);
}

/**
 * One message, by who it is from: the user's on a soft grey block at the end of the line; the
 * agent's as plain text across the column. dir="auto": each lays out by its own language.
 */
function Message({ text, isLocal }: { text: string; isLocal: boolean | undefined }) {
	if (isLocal === true)
		return (
			<li
				dir="auto"
				className="max-w-[85%] self-end whitespace-pre-wrap rounded-md bg-hairline-soft px-3 py-2 text-body-md text-ink"
			>
				{text}
			</li>
		);
	return (
		<li dir="auto" className="whitespace-pre-wrap text-body-md text-ink">
			{text}
		</li>
	);
}

/** The agent's reply on its way: a few lines in its shape. */
function Thinking() {
	const t = useTranslations("assistant");
	const { agent } = useAssistant();
	if (agent.state !== "thinking") return null;
	return (
		<li role="status" className="flex flex-col gap-2">
			<span className="sr-only">{t("thinking")}</span>
			<Skeleton className="h-4 w-3/4" />
			<Skeleton className="h-4 w-1/2" />
		</li>
	);
}

/**
 * The conversation's shape while the agent joins: the agent's lines, then a block of the user's,
 * standing in for the messages to come.
 */
function Connecting() {
	const t = useTranslations("assistant");
	const { agent } = useAssistant();
	if (agent.state !== "connecting") return null;
	return (
		<div role="status" className="flex flex-1 flex-col gap-3 p-4">
			<span className="sr-only">{t("connecting")}</span>
			<Skeleton className="h-4 w-3/4" />
			<Skeleton className="h-4 w-1/2" />
			<Skeleton className="h-10 w-2/3 self-end rounded-md" />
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

/**
 * The box to write in: one soft box with a hairline edge, the text area borderless inside it and
 * the send button in its bottom corner. The text area grows with its lines up to max-h-48 (about
 * eight), then scrolls. Enter sends, Shift+Enter starts a new line; a press anywhere in the box
 * writes in it. Held until the agent has joined.
 */
function Composer() {
	const t = useTranslations("assistant");
	const { session } = useAssistant();
	const { send, isSending } = useSessionMessages(session);
	const ready = useReady();
	const [text, setText] = useState("");
	const input = useRef<HTMLTextAreaElement>(null);
	useGrow(input, text);
	const empty = text.trim() === "";

	async function submit() {
		if (empty || !ready || isSending) return;
		const message = text.trim();
		setText("");
		await send(message);
	}

	function onSubmit(event: SubmitEvent<HTMLFormElement>) {
		event.preventDefault();
		void submit();
	}

	// Enter sends; Shift+Enter, or Enter while an input method composes a word, writes on.
	function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
		if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
		event.preventDefault();
		void submit();
	}

	// A press in the box but on the text area or the button writes in it, as if the whole box were
	// the text area; pressing in the text area itself is left to the browser, to place the caret.
	function focusInput(event: MouseEvent<HTMLFormElement>) {
		if (!(event.target instanceof Element)) return;
		if (event.target.closest("textarea, button")) return;
		event.preventDefault();
		input.current?.focus();
	}

	return (
		<form
			onSubmit={onSubmit}
			onMouseDown={focusInput}
			className="m-3 flex cursor-text flex-col gap-2 rounded-lg border border-hairline bg-hairline-soft p-3"
		>
			<textarea
				ref={input}
				rows={2}
				value={text}
				onChange={(event) => setText(event.target.value)}
				onKeyDown={onKeyDown}
				placeholder={t("placeholder")}
				aria-label={t("placeholder")}
				dir={textDirection(text)}
				disabled={!ready}
				className="max-h-48 min-w-0 resize-none overflow-y-auto bg-transparent text-body-md text-ink outline-none placeholder:text-faint disabled:opacity-50"
			/>
			<div className="flex justify-end">
				<SendButton disabled={!ready || isSending || empty} label={t("send")} />
			</div>
		</form>
	);
}

/** The round arrow that sends: ink when there is something to send, a faint ring otherwise. */
function SendButton({ disabled, label }: { disabled: boolean; label: string }) {
	const variant = disabled ? "secondary" : "primary";
	return (
		<Button
			type="submit"
			size="icon"
			variant={variant}
			track="send-message"
			disabled={disabled}
			aria-label={label}
			title={label}
		>
			<ArrowUp className="size-4" aria-hidden />
		</Button>
	);
}
