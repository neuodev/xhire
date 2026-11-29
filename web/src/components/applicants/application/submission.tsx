"use client";

import type { RepositoryFile } from "@xhire/common";
import { cva, type VariantProps } from "class-variance-authority";
import { CodeXml, FolderTree } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Pane } from "@/components/call/pane";
import { type Editors, useEditors } from "@/components/call/preparation";
import { useRepositoryDownload } from "@/components/call/repository/download";
import { RepositoryTabs } from "@/components/call/repository/tabs";
import { RepositoryTree } from "@/components/call/repository/tree";
import { useRepositoryWorkspace } from "@/components/call/repository/workspace";
import { Button } from "@/components/common/button";
import { Skeleton, varied } from "@/components/common/skeleton";
import { closeTab, toggleFolder } from "@/repository/workspace";

/**
 * The submitted repository, read-only, in the technical interview's panes: its files, then the open
 * file, then `rail`. Files and code keep to the left in Arabic too, as in every code editor.
 *
 *   ┌ Files ┐ ┌ store.ts ──────┐  Checks
 *   │ src   │ │ import …       │  How it's built
 *   └───────┘ └────────────────┘  Repository
 */
export function SubmissionCode({
	url,
	rail,
	missing,
}: {
	url: string;
	rail: ReactNode;
	/** What shows when no repository is kept yet. */
	missing: ReactNode;
}) {
	const t = useTranslations("applicants.application.assessment");
	const { download, retry } = useRepositoryDownload({ url, wanted: true });
	const { load, reload } = useEditors({ download, language: null });
	if (download.kind === "failed") return <Failed text={t("failed")} retry={retry} rail={rail} />;
	if (load.kind === "failed") return <Failed text={t("failed")} retry={reload} rail={rail} />;
	if (download.kind === "downloading") return <SubmissionCodeSkeleton rail={rail} />;
	if (download.kind === "missing" || download.files === null) return missing;
	if (load.kind !== "ready") return <SubmissionCodeSkeleton rail={rail} />;
	return <Code files={download.files} viewer={load.editors.RepositoryViewer} rail={rail} />;
}

/** The panes once the repository and the viewer are here: its README open, if it has one. */
function Code({
	files,
	viewer: Viewer,
	rail,
}: {
	files: RepositoryFile[];
	viewer: Editors["RepositoryViewer"];
	rail: ReactNode;
}) {
	const { nodes, workspace, setWorkspace, open, active } = useRepositoryWorkspace(files);
	return (
		<Panes
			rail={rail}
			files={
				<RepositoryTree
					nodes={nodes}
					workspace={workspace}
					open={open}
					toggle={(path) => setWorkspace((now) => toggleFolder(now, path))}
				/>
			}
			tabs={
				<RepositoryTabs
					tabs={workspace.tabs}
					active={workspace.active}
					open={open}
					close={(path) => setWorkspace((now) => closeTab(now, path))}
				/>
			}
		>
			<Viewer file={active} highlight={null} finds={0} />
		</Panes>
	);
}

/**
 * The page's panes, filling it under its tabs. The files take 240px, a window's worth of names, and
 * the rail stays the 352px of a document's, so it doesn't move between the tab's views.
 */
function Panes({
	files,
	tabs,
	rail,
	children,
}: {
	files: ReactNode;
	tabs?: ReactNode;
	rail: ReactNode;
	children: ReactNode;
}) {
	const t = useTranslations("call.repository");
	return (
		<div className="flex min-h-0 flex-1">
			<div className="flex min-w-0 flex-1 gap-2 py-4 ps-4 rtl:flex-row-reverse">
				<Pane label={t("files")} icon={FolderTree} className="w-60 shrink-0">
					{files}
				</Pane>
				<Pane label={t("title")} icon={CodeXml} tabs={tabs} className="min-w-0 flex-1">
					{children}
				</Pane>
			</div>
			<div className="w-88 shrink-0 overflow-y-auto">{rail}</div>
		</div>
	);
}

/** What failed, with the way to try it again, in the code's place. */
function Failed({ text, retry, rail }: { text: string; retry: () => void; rail: ReactNode }) {
	const t = useTranslations("call");
	return (
		<Panes files={null} rail={rail}>
			<div className="m-auto flex flex-col items-center gap-4 p-6">
				<p role="alert" className="text-body-md text-body">
					{text}
				</p>
				<Button variant="secondary" track="application-code-retry" onClick={retry}>
					{t("retry")}
				</Button>
			</div>
		</Panes>
	);
}

/** Keys for the lines drawn while the code loads, a short file's. */
const LINES = ["one", "two", "three", "four", "five", "six", "seven", "eight"];

/** The panes while the repository and the viewer are on their way. */
export function SubmissionCodeSkeleton({ rail }: { rail: ReactNode }) {
	const t = useTranslations("loading");
	return (
		<Panes rail={rail} files={<LinesSkeleton pane="files" />}>
			<span role="status" className="sr-only">
				{t("page")}
			</span>
			<LinesSkeleton pane="code" />
		</Panes>
	);
}

/** The lines, set in as their pane's real content is. */
const lines = cva("flex flex-col gap-2.5", {
	variants: { pane: { files: "p-2", code: "p-4" } },
});

/** Lines of names or code, each as wide as its place gives (varied). */
function LinesSkeleton({ pane }: VariantProps<typeof lines>) {
	return (
		<div aria-hidden className={lines({ pane })}>
			{LINES.map((line, index) => (
				<Skeleton
					key={line}
					className="h-3"
					width={varied(index, { min: 4, max: 11, unit: "rem" })}
				/>
			))}
		</div>
	);
}
