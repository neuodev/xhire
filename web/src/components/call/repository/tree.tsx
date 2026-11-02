"use client";

import { cx } from "class-variance-authority";
import { ChevronRight, File, Folder } from "lucide-react";

import type { TreeNode } from "@/repository/tree";
import type { Workspace } from "@/repository/workspace";

/** How far each level of the tree steps in, in rem. */
const LEVEL_REM = 0.75;

/** What a row of the tree reads and does. */
type TreeActions = {
	workspace: Workspace;
	open: (path: string) => void;
	toggle: (path: string) => void;
};

/**
 * The repository's files, folders first, as VS Code lists them. Paths read left to right, in Arabic
 * too. A folder opens as the candidate clicks it, or as the agent shows a file in it.
 */
export function RepositoryTree({ nodes, ...actions }: { nodes: TreeNode[] } & TreeActions) {
	return (
		<ul dir="ltr" className="min-h-0 flex-1 overflow-y-auto p-1">
			{nodes.map((node) => (
				<Row key={node.path} node={node} level={0} {...actions} />
			))}
		</ul>
	);
}

/** One file or folder, and a folder's children once it is open. */
function Row({ node, level, ...actions }: { node: TreeNode; level: number } & TreeActions) {
	if (node.kind === "file") return <FileRow node={node} level={level} {...actions} />;
	return <FolderRow node={node} level={level} {...actions} />;
}

/** A file: opening it shows it, and the one on screen is marked. */
function FileRow({
	node,
	level,
	workspace,
	open,
}: { node: Extract<TreeNode, { kind: "file" }>; level: number } & TreeActions) {
	const active = workspace.active === node.path;
	return (
		<li>
			<button
				type="button"
				data-track="repository-file"
				aria-current={active ? "true" : undefined}
				onClick={() => open(node.path)}
				style={{ paddingLeft: `${level * LEVEL_REM + 0.25}rem` }}
				className={cx(
					"flex w-full items-center gap-1.5 rounded-sm py-0.5 pe-1 text-start text-body-sm",
					active ? "bg-ghost-hover text-ink" : "text-body hover:bg-ghost-hover",
				)}
			>
				<File className="size-3.5 shrink-0 text-mute" aria-hidden />
				<span className="truncate">{node.name}</span>
			</button>
		</li>
	);
}

/** A folder: clicking it opens or closes it, its children listed under it while open. */
function FolderRow({
	node,
	level,
	...actions
}: { node: Extract<TreeNode, { kind: "folder" }>; level: number } & TreeActions) {
	const expanded = actions.workspace.expanded.has(node.path);
	return (
		<li>
			<button
				type="button"
				data-track="repository-folder"
				aria-expanded={expanded}
				onClick={() => actions.toggle(node.path)}
				style={{ paddingLeft: `${level * LEVEL_REM + 0.25}rem` }}
				className="flex w-full items-center gap-1.5 rounded-sm py-0.5 pe-1 text-start text-body-sm text-body hover:bg-ghost-hover"
			>
				<ChevronRight
					className={cx("size-3.5 shrink-0 text-mute", expanded && "rotate-90")}
					aria-hidden
				/>
				<Folder className="size-3.5 shrink-0 text-mute" aria-hidden />
				<span className="truncate">{node.name}</span>
			</button>
			<Children node={node} level={level} {...actions} />
		</li>
	);
}

/** A folder's children, one level in; nothing while it is closed. */
function Children({
	node,
	level,
	...actions
}: { node: Extract<TreeNode, { kind: "folder" }>; level: number } & TreeActions) {
	if (!actions.workspace.expanded.has(node.path)) return null;
	return (
		<ul>
			{node.children.map((child) => (
				<Row key={child.path} node={child} level={level + 1} {...actions} />
			))}
		</ul>
	);
}
