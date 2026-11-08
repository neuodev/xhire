"use client";

/**
 * The technical interview's page (TechnicalCall): getting ready, the lobby, then the call between
 * its panes, the assessment review's or the coding question's (buildTechnicalPanel).
 */

import { useRoomContext } from "@livekit/components-react";
import {
	type ApplicationId,
	EDITOR_TOPIC,
	HIGHLIGHT_TOPIC,
	INTERVIEW_TOPIC,
	type InterviewId,
	type InterviewProgress,
	InterviewUpdateSchema,
	type RepositoryFile,
	type RepositoryHighlight,
	RepositoryHighlightSchema,
	type RepositoryView,
	route,
	type VoiceSetup,
} from "@xhire/common";
import { cva, type VariantProps } from "class-variance-authority";
import { CodeXml, FileText, FolderTree, LocateFixed, type LucideIcon, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useCallback, useEffect, useState } from "react";

import { browserStorage } from "@/browser/storage";
import { Autosave, type Drafts, type Send } from "@/components/call/autosave";
import { Call } from "@/components/call/call";
import { Pane } from "@/components/call/pane";
import { type Editors, useEditors, useImages, useVoiceAgent } from "@/components/call/preparation";
import { SLOW_PREPARING, TechnicalPreparation } from "@/components/call/preparing";
import { useRepositoryDownload } from "@/components/call/repository/download";
import { RepositoryTabs } from "@/components/call/repository/tabs";
import { RepositoryTree } from "@/components/call/repository/tree";
import { useRepositoryWorkspace } from "@/components/call/repository/workspace";
import type { Panel } from "@/components/call/room";
import { Button } from "@/components/common/button";
import { ResizeHandle } from "@/components/common/resize";
import { Tooltip } from "@/components/common/tooltip";
import { EndAssessmentReviewCommand, HighlightNextLinesCommand } from "@/components/dev/technical";
import { useData } from "@/hooks/data";
import { useDirection } from "@/hooks/direction";
import { useLater } from "@/hooks/later";
import { useSendToAgent } from "@/hooks/send";
import type { Pane as Resizable } from "@/panes/config";
import { applyHighlight, closeTab, returnToHighlight, toggleFolder } from "@/repository/workspace";
import type { JoinAnswer } from "@/server/calls";

/**
 * The technical interview's call, in two halves over one call: the assessment review, the candidate's
 * repository beside the call, then the coding question, as LeetCode lays out a problem: the question
 * (rendered by the page) at the start, their code beside it. The agent ends the review
 * (`assessment-review-ended`), and an interview with no repository starts at the question. The
 * repository, whether the review ended and their code are kept from here, above the call, so they
 * outlive a dropped call and a rejoin; `saved` is each language's code the server has, else its
 * template. `userAgent` is the request's.
 *
 * Nothing of the call shows until it has all it needs, fetched as the page opens: the repository,
 * the question's `images`, then the editors with the colourings the repository's files and the
 * candidate's language use, and, beside them all, its assistant, woken (preparation.ts). Until then
 * the screen says which is still under way (TechnicalPreparation), or which failed, with the way to
 * try it again.
 *
 * What it asks the server comes from the page, bound to the application, so the call takes no
 * server module of its own, and a story can hand it its own: `prepare` wakes the assistant
 * (prepareVoiceAgent), `connect` opens the call (connectTechnical), `save` keeps the code (saveCode).
 */
export function TechnicalCall({
	applicationId,
	interviewId,
	prepare,
	connect,
	save,
	saved,
	question,
	images,
	title,
	progress,
	review,
	back,
	userAgent,
}: {
	applicationId: ApplicationId;
	interviewId: InterviewId;
	/** Wakes the call's voice agent: prepareVoiceAgent, bound to the application and "technical". */
	prepare: () => Promise<void>;
	/** Opens the call: connectTechnical, bound to the application. */
	connect: (voice: VoiceSetup) => Promise<JoinAnswer>;
	/** Keeps the candidate's code: saveCode, bound to the application. */
	save: Send;
	saved: Drafts;
	question: ReactNode;
	/** The question's images' links, fetched before it shows. */
	images: readonly string[];
	title: string;
	progress: InterviewProgress | null;
	/** Whether the assessment review is still to hold, as the agent decides it (isReviewPending). */
	review: boolean;
	back: string;
	userAgent: string | null;
}) {
	const autosave = useAutosave({ interviewId, save, saved });
	const { download, retry } = useRepositoryDownload({
		url: route("cTechnicalHead", { id: applicationId }),
		wanted: review,
	});
	const { load, reload } = useEditors({ download, language: saved.language });
	const pictured = useImages(images);
	const assistant = useVoiceAgent(prepare);
	const slow = useLater(!assistant, SLOW_PREPARING);
	const [reviewEnded, setReviewEnded] = useState(false);
	if (download.kind !== "ready" || !pictured || load.kind !== "ready" || !assistant)
		return (
			<TechnicalPreparation
				download={download}
				pictured={pictured}
				slow={slow}
				load={load}
				retry={retry}
				reload={reload}
				back={back}
			/>
		);

	const files = download.files;
	/** Whether the review is on screen: its topics are the review's, so they show only with it. */
	const reviewing = files !== null && !reviewEnded;
	return (
		<Call
			task="technical-interview"
			connect={connect}
			title={title}
			progress={progress}
			topics={reviewing}
			back={back}
			userAgent={userAgent}
			panel={buildTechnicalPanel({
				applicationId,
				files,
				editors: load.editors,
				autosave,
				question,
				reviewing,
				endReview: () => setReviewEnded(true),
			})}
		/>
	);
}

/**
 * The technical interview's panes around the call's own (Room's `panel`): the assessment review
 * while `reviewing` its repository's `files`, the coding question beside the candidate's code
 * otherwise (no repository, or the review ended, `endReview` saying so). Built from what the page
 * fetched, so a story can lay them out around a call of its own.
 */
export function buildTechnicalPanel({
	applicationId,
	files,
	editors,
	autosave,
	question,
	reviewing,
	endReview,
}: {
	applicationId: ApplicationId;
	files: RepositoryFile[] | null;
	editors: Editors;
	autosave: Autosave;
	question: ReactNode;
	reviewing: boolean;
	endReview: () => void;
}): Panel {
	return (call) => {
		if (files === null || !reviewing)
			return (
				<Panes
					side={{ pane: "question", icon: FileText, content: question }}
					main={<editors.CodeEditor autosave={autosave} />}
					call={call}
				/>
			);
		return (
			<AssessmentReview
				applicationId={applicationId}
				files={files}
				viewer={editors.RepositoryViewer}
				endReview={endReview}
				call={call}
			/>
		);
	};
}

/**
 * The assessment review's panes: the repository's files at the start, the file on screen beside
 * them, with the lines the agent highlights (HIGHLIGHT_TOPIC, as in the coding question's code). They
 * browse freely, and the way back to the agent's highlight stays in the header once it made one.
 */
function AssessmentReview({
	applicationId,
	files,
	viewer: Viewer,
	endReview,
	call,
}: {
	applicationId: ApplicationId;
	files: RepositoryFile[];
	/** The file viewer, from the editors' chunk. */
	viewer: Editors["RepositoryViewer"];
	endReview: () => void;
	call: ReactNode;
}) {
	const t = useTranslations("call.repository");
	const room = useRoomContext();
	const { nodes, byPath, workspace, setWorkspace, open, active } = useRepositoryWorkspace(files);

	/**
	 * Tells the agent what the candidate is looking at, when it can hear it (hooks/send.ts): one missed,
	 * or failed, needs no retry, as the next look says where they are.
	 */
	const send = useSendToAgent(EDITOR_TOPIC);
	const report = useCallback(
		(seen: RepositoryView) => {
			void send(JSON.stringify(seen));
		},
		[send],
	);

	/** Draws the agent's highlight, unless it names a file this repository does not have. */
	function highlight(lines: RepositoryHighlight) {
		if (byPath.has(lines.path)) setWorkspace((now) => applyHighlight(now, lines));
	}

	/** The agent's highlights, as it sends them on the room's HIGHLIGHT_TOPIC. */
	useData({
		room,
		topic: HIGHLIGHT_TOPIC,
		schema: RepositoryHighlightSchema,
		onMessage: highlight,
	});

	/** The review's end, as the agent tells it on INTERVIEW_TOPIC. */
	useData({
		room,
		topic: INTERVIEW_TOPIC,
		schema: InterviewUpdateSchema,
		onMessage: (update) => {
			if (update.kind === "assessment-review-ended") endReview();
		},
	});

	/** How many times the candidate asked to find in the file on screen, which the viewer follows. */
	const [finds, setFinds] = useState(0);
	return (
		<>
			<HighlightNextLinesCommand applicationId={applicationId} highlight={highlight} />
			<EndAssessmentReviewCommand end={endReview} />
			<Panes
				side={{
					pane: "files",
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
						tabs={
							<RepositoryTabs
								tabs={workspace.tabs}
								active={workspace.active}
								open={open}
								close={(path) => setWorkspace((now) => closeTab(now, path))}
							/>
						}
						actions={
							<>
								<BackToHighlight
									show={workspace.highlight !== null}
									back={() => setWorkspace(returnToHighlight)}
								/>
								<FindInFile show={active !== null} find={() => setFinds((asked) => asked + 1)} />
							</>
						}
						className="min-h-0 flex-1"
					>
						<Viewer file={active} highlight={workspace.highlight} finds={finds} report={report} />
					</Pane>
				}
				call={call}
			/>
		</>
	);
}

/** The way back to the agent's last highlight, an icon named by its tooltip; nothing until it has made one. */
function BackToHighlight({ show, back }: { show: boolean; back: () => void }) {
	const t = useTranslations("call.repository");
	if (!show) return null;
	return (
		<HeaderAction
			icon={LocateFixed}
			label={t("back")}
			track="repository-back-to-highlight"
			run={back}
		/>
	);
}

/** The way to find in the file on screen, as ⌘F does (find.tsx); nothing with no file open. */
function FindInFile({ show, find }: { show: boolean; find: () => void }) {
	const t = useTranslations("call.repository.find");
	if (!show) return null;
	return <HeaderAction icon={Search} label={t("label")} track="repository-find" run={find} />;
}

/** A pane header's button, an icon alone, named by its tooltip. */
function HeaderAction({
	icon: Icon,
	label,
	track,
	run,
}: {
	icon: LucideIcon;
	label: string;
	track: string;
	run: () => void;
}) {
	return (
		<Tooltip content={label}>
			<Button variant="ghost" size="icon-sm" track={track} aria-label={label} onClick={run}>
				<Icon className="size-4" aria-hidden />
			</Button>
		</Tooltip>
	);
}

/** A side pane, each as wide as its own variable (panes/config.ts). */
const sidePane = cva("shrink-0", {
	variants: { pane: { question: "w-(--question-width)", files: "w-(--files-width)" } },
});

/** A side pane's name. */
type Side = NonNullable<VariantProps<typeof sidePane>["pane"]>;

/** The label each side pane shows. */
const SIDE_LABELS: Record<Side, "question" | "repository.files"> = {
	question: "question",
	files: "repository.files",
};

/**
 * A half's panes: the side's, as wide as the candidate drags its edge (its own size, sidePane), then
 * the main one over the call's, which takes the height they drag it to. The side's is on the left
 * in Arabic too, as in every code editor, the code itself reading left to right; only each pane's
 * own content follows the page's direction.
 */
function Panes({
	side,
	main,
	call,
}: {
	side: { pane: Side; icon: LucideIcon; content: ReactNode };
	main: ReactNode;
	call: ReactNode;
}) {
	const t = useTranslations("call");
	const edge = useSideEdge();
	return (
		<div className="flex min-w-0 flex-1 rtl:flex-row-reverse">
			<Pane
				label={t(SIDE_LABELS[side.pane])}
				icon={side.icon}
				className={sidePane({ pane: side.pane })}
			>
				{side.content}
			</Pane>
			<Gap pane={side.pane} edge={edge} />
			<div className="flex min-w-0 flex-1 flex-col">
				{main}
				<Gap pane="call" edge="top" />
				{call}
			</div>
		</div>
	);
}

/**
 * The side pane's edge its handle sits on, in the page's direction (resize.tsx): its right, the
 * side pane being on the left in both languages (Panes):
 *   English (right = end)   → end
 *   Arabic  (right = start) → start
 */
function useSideEdge(): "start" | "end" {
	if (useDirection() === "rtl") return "start";
	return "end";
}

/** A gap's margins by the edge its handle resizes: across between columns, down between rows. */
const gap = cva("relative shrink-0", {
	variants: { edge: { start: "mx-1", end: "mx-1", top: "my-1" } },
});

/**
 * The 8px gap between two panes, the handle resizing `pane` in its middle: a line of no size, 4px
 * from either side (8 / 2 = 4px), whose edge the handle straddles.
 */
function Gap({ pane, edge }: { pane: Resizable; edge: "start" | "end" | "top" }) {
	return (
		<div className={gap({ edge })}>
			<ResizeHandle pane={pane} edge={edge} />
		</div>
	);
}

/**
 * The interview's code, kept as it is typed (autosave.ts), until the page is left: in the browser's
 * storage under the interview, and through `save` (server/code.ts, saveCode).
 */
function useAutosave({
	interviewId,
	save,
	saved,
}: {
	interviewId: InterviewId;
	save: Send;
	saved: Drafts;
}): Autosave {
	const [autosave] = useState(
		() => new Autosave({ save, stored: browserStorage.code(interviewId), saved }),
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
