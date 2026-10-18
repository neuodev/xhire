"use client";

import { MAX_MESSAGE_LENGTH } from "@xhire/workflows";
import { ArrowUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { type KeyboardEvent, type MouseEvent, type SubmitEvent, useRef, useState } from "react";

import { useConversation } from "@/components/agent/context";
import { Button } from "@/components/common/button";
import { textDirection } from "@/components/common/input";
import { useGrow } from "@/hooks/grow";

/**
 * The box to write to the agent in, pinned under the conversation: one soft box with a hairline
 * edge, the text area borderless inside it and the send button in its bottom corner. The text
 * area grows with its lines up to max-h-48 (about eight), then scrolls. Enter sends, Shift+Enter
 * starts a new line; a press anywhere in the box writes in it. The recruiter can write while the
 * agent works: the session takes the message after the turn, and a message sent while a call
 * waits for their decision declines it.
 */
export function Composer() {
	const t = useTranslations("agent");
	const { session } = useConversation();
	const [text, setText] = useState("");
	const [sending, setSending] = useState(false);
	const input = useRef<HTMLTextAreaElement>(null);
	useGrow(input, text);
	const empty = text.trim() === "";

	async function submit() {
		if (empty || sending) return;
		const message = text.trim();
		setText("");
		setSending(true);
		const sent = await session.send(message);
		setSending(false);
		// Not sent: the text comes back, for the recruiter to send again.
		if (!sent) setText(message);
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
		<div className="sticky bottom-0 bg-canvas-elevated pb-4">
			<Failure />
			<form
				onSubmit={onSubmit}
				onMouseDown={focusInput}
				className="flex cursor-text flex-col gap-2 rounded-lg border border-hairline bg-hairline-soft p-3"
			>
				<textarea
					ref={input}
					rows={2}
					value={text}
					maxLength={MAX_MESSAGE_LENGTH}
					onChange={(event) => setText(event.target.value)}
					onKeyDown={onKeyDown}
					placeholder={t("placeholder")}
					aria-label={t("placeholder")}
					dir={textDirection(text)}
					className="max-h-48 min-w-0 resize-none overflow-y-auto bg-transparent text-body-md text-ink outline-none placeholder:text-faint"
				/>
				<span className="flex justify-end">
					<SendButton disabled={sending || empty} label={t("send")} />
				</span>
			</form>
		</div>
	);
}

/** What the page could not do: send the message, or the decision. */
function Failure() {
	const t = useTranslations("agent.failures");
	const { session } = useConversation();
	if (session.failure === null) return null;
	return (
		<p role="alert" className="pb-2 text-body-sm text-error">
			{t(session.failure)}
		</p>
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
			track="send-agent-message"
			disabled={disabled}
			aria-label={label}
			title={label}
		>
			<ArrowUp className="size-4" aria-hidden />
		</Button>
	);
}
