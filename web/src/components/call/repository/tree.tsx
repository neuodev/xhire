"use client";

import { cx } from "class-variance-authority";
import {
	Database,
	File,
	FileArchive,
	FileImage,
	FileKey,
	FileLock,
	FileText,
	Folder,
	FolderOpen,
	type LucideIcon,
	Scale,
} from "lucide-react";

import { fileIcon, type PlainIcon } from "@/repository/icons";
import type { TreeNode } from "@/repository/tree";
import type { Workspace } from "@/repository/workspace";

/** How far each level of the tree steps in, in rem. */
const LEVEL_REM = 1;

/** How far the first level sits from the tree's edge, in rem. */
const EDGE_REM = 0.375;

/** The icons' size, in rem (14px), half of which centres a level's guide under its folder's. */
const ICON_REM = 0.875;

/**
 * Where a row at `level` starts, in rem: 0 → 0.375, 2 → 2 × 1 + 0.375 = 2.375.
 */
function readIndent(level: number): string {
	return `${level * LEVEL_REM + EDGE_REM}rem`;
}

/** The plain icons, drawn for files no language or tool marks (repository/icons.ts). */
const PLAIN: Record<PlainIcon, LucideIcon> = {
	file: File,
	text: FileText,
	image: FileImage,
	lock: FileLock,
	database: Database,
	archive: FileArchive,
	key: FileKey,
	license: Scale,
};

/** What a row of the tree reads and does. */
type TreeActions = {
	workspace: Workspace;
	open: (path: string) => void;
	toggle: (path: string) => void;
};

/**
 * The repository's files, folders first, as Zed lists them: each file marked by its language or
 * tool, each folder open or closed, and a guide down each open folder's children. Paths read left
 * to right, in Arabic too. A folder opens as the candidate clicks it, or as the agent shows a file
 * in it.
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
				style={{ paddingLeft: readIndent(level) }}
				className={cx(
					"flex w-full items-center gap-2 rounded-sm py-0.5 pe-1 text-start text-body-sm",
					active ? "bg-ghost-hover text-ink" : "text-body hover:bg-ghost-hover",
				)}
			>
				<FileMark path={node.path} />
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
	const Icon = expanded ? FolderOpen : Folder;
	return (
		<li>
			<button
				type="button"
				data-track="repository-folder"
				aria-expanded={expanded}
				onClick={() => actions.toggle(node.path)}
				style={{ paddingLeft: readIndent(level) }}
				className="flex w-full items-center gap-2 rounded-sm py-0.5 pe-1 text-start text-body-sm text-body hover:bg-ghost-hover"
			>
				<Icon className="size-3.5 shrink-0 text-mute" aria-hidden />
				<span className="truncate">{node.name}</span>
			</button>
			<Children node={node} level={level} {...actions} />
		</li>
	);
}

/**
 * A file's icon: its language's or tool's mark, filled in one colour, or a plain drawn one
 * (repository/icons.ts).
 */
function FileMark({ path }: { path: string }) {
	const icon = fileIcon(path);
	if (icon.kind === "plain") {
		const Plain = PLAIN[icon.name];
		return <Plain className="size-3.5 shrink-0 text-mute" aria-hidden />;
	}
	return (
		<svg
			viewBox="0 0 24 24"
			fill="currentColor"
			className="size-3.5 shrink-0 p-px text-mute"
			aria-hidden
		>
			<path d={icon.mark.path} />
		</svg>
	);
}

/** A folder's children, one level in, a guide down them under its icon; nothing while it is closed. */
function Children({
	node,
	level,
	...actions
}: { node: Extract<TreeNode, { kind: "folder" }>; level: number } & TreeActions) {
	if (!actions.workspace.expanded.has(node.path)) return null;
	return (
		<div className="relative">
			<Guide level={level} />
			<ul>
				{node.children.map((child) => (
					<Row key={child.path} node={child} level={level + 1} {...actions} />
				))}
			</ul>
		</div>
	);
}

/**
 * The hairline down an open folder's children, under the middle of its icon:
 *   a folder at level 1 → 1 × 1 + 0.375 + 0.875 / 2 = 1.8125rem from the edge
 */
function Guide({ level }: { level: number }) {
	return (
		<span
			aria-hidden
			style={{ left: `calc(${readIndent(level)} + ${ICON_REM / 2}rem)` }}
			className="pointer-events-none absolute inset-y-0 w-px bg-hairline"
		/>
	);
}
