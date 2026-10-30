"use client";

import { MAX_MESSAGE_LENGTH } from "@xhire/workflows";
import { cx } from "class-variance-authority";
import { ArrowUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { type KeyboardEvent, type MouseEvent, type SubmitEvent, useRef, useState } from "react";

import { type ConversationLook, useConversation } from "@/components/agent/context";
import { Button } from "@/components/common/button";
import { textDirection } from "@/components/common/input";
import { Skeleton } from "@/components/common/skeleton";
import { useGrow } from "@/hooks/grow";

/**
 * The box to write to the agent in, pinned under the conversation, as Linear's reply box: a card
 * with 10px corners, a step off the panel and edged by a 0.5px ring (bg-card, shadow-card), the
 * text area borderless inside it and the send button in its bottom corner (SIZES). The text
 * area grows with its lines up to max-h-48 (about eight), then scrolls. Enter sends, Shift+Enter
 * starts a new line; a press anywhere in the box writes in it. The recruiter can write while the
 * agent works: the session takes the message after the turn, and a message sent while a call
 * waits for their decision declines it.
 */
export function Composer() {
	const t = useTranslations("agent");
	const { session, look } = useConversation();
	const [text, setText] = useState("");
	const [sending, setSending] = useState(false);
	const input = useRef<HTMLTextAreaElement>(null);
	useGrow(input, text);
	const empty = text.trim() === "";
	const size = SIZES[look];

	/** Sends the text, emptying the box; it comes back should the message not be sent. */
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

	/** The send button sends, in place of the form's submitting the page. */
	function onSubmit(event: SubmitEvent<HTMLFormElement>) {
		event.preventDefault();
		void submit();
	}

	/** Enter sends; Shift+Enter, or Enter while an input method composes a word, writes on. */
	function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
		if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
		event.preventDefault();
		void submit();
	}

	/**
	 * A press in the box but on the text area or the button writes in it, as if the whole box were
	 * the text area; pressing in the text area itself is left to the browser, to place the caret.
	 */
	function focusInput(event: MouseEvent<HTMLFormElement>) {
		if (!(event.target instanceof Element)) return;
		if (event.target.closest("textarea, button")) return;
		event.preventDefault();
		input.current?.focus();
	}

	return (
		<div className={cx("sticky bottom-0 bg-canvas-elevated", size.place)}>
			<Failure />
			<form
				onSubmit={onSubmit}
				onMouseDown={focusInput}
				className={cx("flex cursor-text flex-col rounded-[10px] bg-card shadow-card", size.box)}
			>
				<textarea
					ref={input}
					rows={size.rows}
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
					<SendButton disabled={sending || empty} label={t("send")} look={look} />
				</span>
			</form>
		</div>
	);
}

/**
 * The box's size in each look (ConversationLook): how many lines its text area starts at (it
 * grows as it is written in), its padding and the gap over the send button, and where it sits.
 * In the panel it is Linear's agent reply box: 10px in, a 24px send button (DESIGN.md §7, Send),
 * and 8px from the panel's sides and bottom, pulled out of the conversation's 16px inset by 8px.
 *   page  → 2 lines, 12px in, 8px gap, 28px button, 16px under: 12 + 2 × 20 + 8 + 28 + 12 = 100px
 *   panel → 1 line, 10px in, 10px gap, 24px button, 8px under: 10 + 20 + 10 + 24 + 10 = 74px
 */
const SIZES: Record<ConversationLook, { rows: number; box: string; place: string }> = {
	page: { rows: 2, box: "gap-2 p-3", place: "pb-4" },
	panel: { rows: 1, box: "gap-2.5 p-2.5", place: "-mx-2 pb-2" },
};

/**
 * The box on the agent's page while the page loads, as the page draws it (SIZES.page): the card,
 * its two lines' room with the placeholder's line in it, and the send button in its corner,
 * pinned under the page's content.
 */
export function ComposerSkeleton() {
	return (
		<div aria-hidden className={cx("sticky bottom-0 bg-canvas-elevated", SIZES.page.place)}>
			<div className={cx("flex flex-col rounded-[10px] bg-card shadow-card", SIZES.page.box)}>
				<div className="h-10">
					<Skeleton className="h-4 w-1/3" />
				</div>
				<Skeleton className="size-7 self-end rounded-full" />
			</div>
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

/**
 * The send button in each look: 28px with a 16px arrow on the page; Linear's 24px with a 14px
 * arrow in the panel (DESIGN.md §7, Send).
 */
const SEND_SIZES: Record<ConversationLook, { button: "icon" | "icon-sm"; arrow: string }> = {
	page: { button: "icon", arrow: "size-4" },
	panel: { button: "icon-sm", arrow: "size-3.5" },
};

/** The round arrow that sends: ink when there is something to send, a faint ring otherwise. */
function SendButton({
	disabled,
	label,
	look,
}: {
	disabled: boolean;
	label: string;
	look: ConversationLook;
}) {
	const variant = disabled ? "secondary" : "primary";
	const size = SEND_SIZES[look];
	return (
		<Button
			type="submit"
			size={size.button}
			variant={variant}
			track="send-agent-message"
			disabled={disabled}
			aria-label={label}
			title={label}
		>
			<ArrowUp className={size.arrow} aria-hidden />
		</Button>
	);
}
