"use client";

import { useSessionContext } from "@livekit/components-react";
import {
	type ApplicationId,
	HIGHLIGHT_TOPIC,
	INTERVIEW_TOPIC,
	type InterviewId,
	type InterviewProgress,
	InterviewUpdateSchema,
	type RepositoryFile,
	type RepositoryHighlight,
	RepositoryHighlightSchema,
	safe,
} from "@xhire/common";
import { CodeXml, FileText, FolderTree, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useMemo, useState } from "react";

import { Autosave, type Drafts } from "@/components/call/autosave";
import { Call } from "@/components/call/call";
import { CodeEditor } from "@/components/call/code";
import { Pane } from "@/components/call/pane";
import { RepositoryCheck } from "@/components/call/repository/check";
import { useRepositoryDownload } from "@/components/call/repository/download";
import { RepositoryTabs } from "@/components/call/repository/tabs";
import { RepositoryTree } from "@/components/call/repository/tree";
import { RepositoryViewer } from "@/components/call/repository/viewer";
import { Button } from "@/components/common/button";
import { ResizeHandle } from "@/components/common/resize";
import { EndAssessmentReviewCommand, HighlightNextLinesCommand } from "@/components/dev/technical";
import { useData } from "@/hooks/data";
import type { Pane as Resizable } from "@/panes/config";
import { buildTree } from "@/repository/tree";
import {
	applyHighlight,
	buildWorkspace,
	closeTab,
	openFile,
	returnToHighlight,
	toggleFolder,
	type Workspace,
} from "@/repository/workspace";
import { connectTechnical } from "@/server/calls";
import { saveCode, snapshotCode } from "@/server/code";

/**
 * The technical interview's call, in two halves over one call: the assessment review, the candidate's
 * repository beside the call, then the coding question, as LeetCode lays out a problem: the question
 * (rendered by the page) at the start, their code beside it. The agent ends the review
 * (`assessment-review-ended`), and an interview with no repository starts at the question. The
 * repository, whether the review ended and their code are kept from here, above the call, so they
 * outlive a dropped call and a rejoin; `saved` is each language's code the server has, else its
 * template. `userAgent` is the request's.
 */
export function TechnicalCall({
	applicationId,
	interviewId,
	saved,
	question,
	title,
	progress,
	back,
	userAgent,
}: {
	applicationId: ApplicationId;
	interviewId: InterviewId;
	saved: Drafts;
	question: ReactNode;
	title: string;
	progress: InterviewProgress | null;
	back: string;
	userAgent: string | null;
}) {
	const autosave = useAutosave({ applicationId, interviewId, saved });
	const { download, retry } = useRepositoryDownload(applicationId);
	const [reviewEnded, setReviewEnded] = useState(false);
	const files = download.kind === "ready" ? download.files : null;
	return (
		<Call
			task="technical-interview"
			connect={(voice) => connectTechnical(applicationId, voice)}
			title={title}
			progress={progress}
			back={back}
			userAgent={userAgent}
			preparation={{
				ready: download.kind === "ready",
				check: <RepositoryCheck download={download} retry={retry} />,
			}}
			panel={(call) => {
				if (files === null || reviewEnded)
					return (
						<Panes
							side={{ label: "question", icon: FileText, content: question }}
							main={<CodeEditor autosave={autosave} />}
							call={call}
						/>
					);
				return (
					<AssessmentReview
						applicationId={applicationId}
						files={files}
						endReview={() => setReviewEnded(true)}
						call={call}
					/>
				);
			}}
		/>
	);
}

/**
 * The assessment review's panes: the repository's files at the start, the file on screen beside
 * them, with the lines the agent highlights (HIGHLIGHT_TOPIC, as in the coding question's code). They
 * browse freely, and the way back to the agent's highlight stays in the header once it made one.
 */
function AssessmentReview({
	applicationId,
	files,
	endReview,
	call,
}: {
	applicationId: ApplicationId;
	files: RepositoryFile[];
	endReview: () => void;
	call: ReactNode;
}) {
	const t = useTranslations("call.repository");
	const session = useSessionContext();
	const nodes = useMemo(() => buildTree(files), [files]);
	const byPath = useMemo(() => new Map(files.map((file) => [file.path, file])), [files]);
	const [workspace, setWorkspace] = useState<Workspace>(() =>
		buildWorkspace(files.map(({ path }) => path)),
	);

	/** Draws the agent's highlight, unless it names a file this repository does not have. */
	function highlight(lines: RepositoryHighlight) {
		if (byPath.has(lines.path)) setWorkspace((now) => applyHighlight(now, lines));
	}

	useData({
		room: session.room,
		topic: HIGHLIGHT_TOPIC,
		schema: RepositoryHighlightSchema,
		onMessage: highlight,
	});
	useData({
		room: session.room,
		topic: INTERVIEW_TOPIC,
		schema: InterviewUpdateSchema,
		onMessage: (update) => {
			if (update.kind === "assessment-review-ended") endReview();
		},
	});

	const open = (path: string) => setWorkspace((now) => openFile(now, path));
	const active = workspace.active === null ? null : (byPath.get(workspace.active) ?? null);
	return (
		<>
			<HighlightNextLinesCommand applicationId={applicationId} highlight={highlight} />
			<EndAssessmentReviewCommand end={endReview} />
			<Panes
				side={{
					label: "repository.files",
					icon: FolderTree,
					content: (
						<RepositoryTree
							nodes={nodes}
							workspace={workspace}
							open={open}
							toggle={(path) => setWorkspace((now) => toggleFolder(now, path))}
						/>
					),
				}}
				main={
					<Pane
						label={t("title")}
						icon={CodeXml}
						actions={
							<BackToHighlight
								show={workspace.highlight !== null}
								back={() => setWorkspace(returnToHighlight)}
							/>
						}
						className="min-h-0 flex-1"
					>
						<RepositoryTabs
							tabs={workspace.tabs}
							active={workspace.active}
							open={open}
							close={(path) => setWorkspace((now) => closeTab(now, path))}
						/>
						<RepositoryViewer file={active} highlight={workspace.highlight} />
					</Pane>
				}
				call={call}
			/>
		</>
	);
}

/** The way back to the agent's last highlight; nothing until it has made one. */
function BackToHighlight({ show, back }: { show: boolean; back: () => void }) {
	const t = useTranslations("call.repository");
	if (!show) return null;
	return (
		<Button variant="secondary" track="repository-back-to-highlight" onClick={back}>
			{t("back")}
		</Button>
	);
}

/**
 * A half's panes: the side's, as wide as the candidate drags its edge (--question-width,
 * panes/config.ts), then the main one over the call's, which takes the height they drag it to.
 */
function Panes({
	side,
	main,
	call,
}: {
	side: { label: "question" | "repository.files"; icon: LucideIcon; content: ReactNode };
	main: ReactNode;
	call: ReactNode;
}) {
	const t = useTranslations("call");
	return (
		<div className="flex min-w-0 flex-1">
			<Pane label={t(side.label)} icon={side.icon} className="w-(--question-width) shrink-0">
				{side.content}
			</Pane>
			<Gap pane="question" edge="end" />
			<div className="flex min-w-0 flex-1 flex-col">
				{main}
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
	applicationId: ApplicationId;
	interviewId: InterviewId;
	saved: Drafts;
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
