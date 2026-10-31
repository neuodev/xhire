"use client";

import { safe } from "@xhire/common";
import type { Code } from "@xhire/db/schemas";
import { FileText } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useState } from "react";

import { Autosave } from "@/components/call/autosave";
import { Call } from "@/components/call/call";
import { CodeEditor } from "@/components/call/code";
import { Pane } from "@/components/call/pane";
import { ResizeHandle } from "@/components/common/resize";
import type { Pane as Resizable } from "@/panes/config";
import { connectTechnical } from "@/server/calls";
import { saveCode, snapshotCode } from "@/server/code";

/**
 * The technical interview's call, as LeetCode lays out a problem: the question (rendered by the
 * page) at the start, the candidate's code beside it, over the call. The code is kept from here,
 * above the call, so it outlives a dropped call and a rejoin; `saved` is what the server has, or
 * the job's language with no code yet. `userAgent` is the request's.
 */
export function TechnicalCall({
	applicationId,
	interviewId,
	saved,
	question,
	title,
	back,
	userAgent,
}: {
	applicationId: string;
	interviewId: string;
	saved: Code;
	question: ReactNode;
	title: string;
	back: string;
	userAgent: string | null;
}) {
	const autosave = useAutosave({ applicationId, interviewId, saved });
	return (
		<Call
			task="technical-interview"
			connect={(voice) => connectTechnical(applicationId, voice)}
			title={title}
			progress={null}
			back={back}
			userAgent={userAgent}
			panel={(call) => (
				<Panes question={question} code={<CodeEditor autosave={autosave} />} call={call} />
			)}
		/>
	);
}

/**
 * The question's pane, as wide as the candidate drags its edge (--question-width,
 * panes/config.ts), then the code's pane over the call's, which takes the height they drag it to.
 */
function Panes({
	question,
	code,
	call,
}: {
	question: ReactNode;
	code: ReactNode;
	call: ReactNode;
}) {
	const t = useTranslations("call");
	return (
		<div className="flex min-w-0 flex-1">
			<Pane label={t("question")} icon={FileText} className="w-(--question-width) shrink-0">
				{question}
			</Pane>
			<Gap pane="question" edge="end" />
			<div className="flex min-w-0 flex-1 flex-col">
				{code}
				<Gap pane="call" edge="top" />
				{call}
			</div>
		</div>
	);
}

/** Each gap's margins: across between columns, down between rows. */
const GAPS = { end: "mx-1", top: "my-1" };

/**
 * The 8px gap between two panes, the handle resizing `pane` in its middle: a line of no size, 4px
 * from either side (8 / 2 = 4px), whose edge the handle straddles.
 */
function Gap({ pane, edge }: { pane: Resizable; edge: keyof typeof GAPS }) {
	return (
		<div className={`relative shrink-0 ${GAPS[edge]}`}>
			<ResizeHandle pane={pane} edge={edge} />
		</div>
	);
}

/**
 * The interview's code, kept as it is typed (autosave.ts), until the page is left: in the browser's
 * storage under the interview, and through server/code.ts.
 */
function useAutosave({
	applicationId,
	interviewId,
	saved,
}: {
	applicationId: string;
	interviewId: string;
	saved: Code;
}): Autosave {
	const [autosave] = useState(
		() =>
			new Autosave({
				save: (code) => saveCode(applicationId, code),
				snapshot: (code) => snapshotCode(applicationId, code),
				store: browserStore(),
				key: `interview-code:${interviewId}`,
				saved,
			}),
	);
	useEffect(() => {
		const stop = autosave.start();
		const leave = () => autosave.leave();
		window.addEventListener("pagehide", leave);
		return () => {
			window.removeEventListener("pagehide", leave);
			stop();
		};
	}, [autosave]);
	return autosave;
}

/** The browser's localStorage; null on the server, or where the browser blocks it (it throws). */
function browserStore(): Storage | null {
	const store = safe(() => localStorage);
	return store.succeeded() ? store.unwrap() : null;
}
