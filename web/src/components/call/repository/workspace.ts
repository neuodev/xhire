"use client";

import type { RepositoryFile } from "@xhire/common";
import { useMemo, useState } from "react";

import { buildTree } from "@/repository/tree";
import { buildWorkspace, openFile, type Workspace } from "@/repository/workspace";

/** Where the reader is in a repository's files: its tree, what they have open, and the file on screen. */
export function useRepositoryWorkspace(files: readonly RepositoryFile[]) {
	const nodes = useMemo(() => buildTree(files), [files]);
	const byPath = useMemo(() => new Map(files.map((file) => [file.path, file])), [files]);
	const [workspace, setWorkspace] = useState<Workspace>(() =>
		buildWorkspace(files.map(({ path }) => path)),
	);
	const open = (path: string) => setWorkspace((now) => openFile(now, path));
	const active = workspace.active === null ? null : (byPath.get(workspace.active) ?? null);
	return { nodes, byPath, workspace, setWorkspace, open, active };
}
