"use client";

import { Briefcase, type LucideIcon, UsersRound, Wallet } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { useConversation } from "@/components/agent/context";
import { CursorField } from "@/components/agent/field";
import { Button } from "@/components/common/button";

/**
 * A new conversation before its first message, as Linear's agent greets: centred in the space
 * above the composer, the field of cursors, what to ask (15px, 600, ink) 16px under it, what the
 * agent does 8px under that, and 20px further down the ways to start, a row of pills that wraps.
 * A pill sends its message at once, so the conversation starts from it.
 */
export function Greeting() {
	const t = useTranslations("agent");
	return (
		<div className="flex flex-1 flex-col items-center justify-center py-6 text-center">
			<CursorField />
			<h3 className="mt-4 font-semibold text-body-lg text-ink">{t("heading")}</h3>
			<p className="mt-2 max-w-sm text-body text-body-md">{t("intro")}</p>
			<Suggestions />
		</div>
	);
}

/** A way to start: its copy's key under `agent.suggestions`, and its icon, as the sidebar's. */
type Suggestion = { id: "job" | "applicants" | "credit"; icon: LucideIcon };

/** The ways to start, each one thing the agent does: a job, its applicants, the credit. */
const SUGGESTIONS: Suggestion[] = [
	{ id: "job", icon: Briefcase },
	{ id: "applicants", icon: UsersRound },
	{ id: "credit", icon: Wallet },
];

/** The ways to start, as a list of pills, centred and wrapping, 8px apart. */
function Suggestions() {
	const t = useTranslations("agent.suggestions");
	return (
		<ul aria-label={t("label")} className="mt-5 flex flex-wrap justify-center gap-2">
			{SUGGESTIONS.map((suggestion) => (
				<SuggestionPill key={suggestion.id} suggestion={suggestion} />
			))}
		</ul>
	);
}

/**
 * A way to start, as the app's secondary pill: its icon and its label. A press sends its message
 * as the recruiter's first, and the pill spins while it goes. Should it not be sent, the
 * composer says so, and the pill can be pressed again.
 */
function SuggestionPill({ suggestion }: { suggestion: Suggestion }) {
	const t = useTranslations("agent.suggestions");
	const { session } = useConversation();
	const [sending, setSending] = useState(false);
	const { id, icon: Icon } = suggestion;

	/** Sends the pill's message, busy until the session has it. */
	async function start() {
		setSending(true);
		await session.send(t(`${id}.prompt`));
		setSending(false);
	}

	return (
		<li>
			<Button
				variant="secondary"
				track={`agent-suggestion-${id}`}
				busy={sending}
				onClick={() => void start()}
			>
				<Icon className="size-3.5 text-mute" aria-hidden />
				{t(`${id}.label`)}
			</Button>
		</li>
	);
}
