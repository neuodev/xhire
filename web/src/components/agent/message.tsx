"use client";

import type { AgentError } from "@xhire/db/schemas";
import { ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";

import { Markdown } from "@/components/common/markdown";

/** The conversation's words: the recruiter's messages, the agent's replies and thoughts, errors. */

/**
 * A message of the recruiter's, on a soft grey block at the end of the line, as Linear's agent
 * shows them (DESIGN.md §11, User message): 8px corners, 8px by 12px inside; faded until D1 has
 * it. dir="auto": it lays out by its own language.
 */
export function UserMessage({ text, pending }: { text: string; pending: boolean }) {
	return (
		<li
			dir="auto"
			data-pending={pending}
			className="max-w-[85%] self-end whitespace-pre-wrap rounded-[8px] bg-hairline-soft px-3 py-2 text-body-md text-ink data-[pending=true]:opacity-60"
		>
			{text}
		</li>
	);
}

/** The agent's reply, in Markdown, across the column; it fills in while it is written. */
export function Reply({ text }: { text: string }) {
	return (
		<li>
			<Markdown value={text} />
		</li>
	);
}

/**
 * The agent's thinking, folded under one line ("Thinking" while it thinks, "Thought" after) that
 * opens it: quiet grey text, there for the recruiter who wants to know why.
 */
export function Thought({ text, writing }: { text: string; writing: boolean }) {
	const t = useTranslations("agent");
	return (
		<li>
			<details className="group">
				<summary className="flex w-fit cursor-pointer list-none items-center gap-1 text-body-sm text-mute hover:text-body">
					<ChevronRight
						className="size-3.5 transition-transform group-open:rotate-90 rtl:-scale-x-100 rtl:group-open:-rotate-90"
						aria-hidden
					/>
					<ThoughtLabel writing={writing} label={t(writing ? "thinking" : "thought")} />
				</summary>
				<p
					dir="auto"
					className="mt-2 whitespace-pre-wrap border-s border-hairline ps-3 text-body-sm text-mute"
				>
					{text}
				</p>
			</details>
		</li>
	);
}

/** "Thinking", pulsing while it goes on; "Thought" once done. */
function ThoughtLabel({ writing, label }: { writing: boolean; label: string }) {
	if (writing) return <span className="animate-pulse">{label}</span>;
	return <span>{label}</span>;
}

/** Why the agent could not go on, worded here, and what to do about it. */
export function ErrorNote({ reason }: { reason: AgentError }) {
	const t = useTranslations("agent.errors");
	return (
		<li role="alert" className="text-body-sm text-error">
			{t(reason)}
		</li>
	);
}
