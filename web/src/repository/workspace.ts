import type { RepositoryHighlight } from "@xhire/common";

import { listParents } from "@/repository/tree";

/**
 * Where the candidate is in their repository during the call: its pure rules, each taking the
 * workspace and giving the next, so a test needs no browser. They move freely while the agent talks;
 * a new highlight always moves them, as the agent has just pointed at it.
 */

/** The open tabs, the one on screen, the agent's last highlight, and the folders open in the tree. */
export type Workspace = {
	tabs: readonly string[];
	active: string | null;
	highlight: RepositoryHighlight | null;
	expanded: ReadonlySet<string>;
};

/** A README at the repository's root, any case: "README.md", "readme". */
const ROOT_README = /^readme(\.[^/]*)?$/iu;

/** The README at the repository's root; undefined without one. */
export function findReadme(paths: readonly string[]): string | undefined {
	return paths.find((path) => ROOT_README.test(path));
}

/** A new call's workspace: its README open, if it has one at its root; nothing highlighted. */
export function buildWorkspace(paths: readonly string[]): Workspace {
	const readme = findReadme(paths);
	return {
		tabs: readme === undefined ? [] : [readme],
		active: readme ?? null,
		highlight: null,
		expanded: new Set(),
	};
}

/** The file open and on screen, with a new tab if it had none, and the folders above it open. */
export function openFile(workspace: Workspace, path: string): Workspace {
	const tabs = workspace.tabs.includes(path) ? workspace.tabs : [...workspace.tabs, path];
	const expanded = new Set([...workspace.expanded, ...listParents(path)]);
	return { ...workspace, tabs, active: path, expanded };
}

/**
 * The tab closed. Closing the one on screen shows its neighbour: the one before it, else the one
 * after, else nothing:
 *   [a, b, c], on b, close b → [a, c], on a
 *   [a, b, c], on a, close a → [b, c], on b
 *   [a, b], on a, close b    → [a], on a
 */
export function closeTab(workspace: Workspace, path: string): Workspace {
	const index = workspace.tabs.indexOf(path);
	const tabs = workspace.tabs.filter((tab) => tab !== path);
	if (workspace.active !== path) return { ...workspace, tabs };
	return { ...workspace, tabs, active: tabs.at(Math.max(index - 1, 0)) ?? null };
}

/** The agent's new highlight, always on screen. A new object, so the viewer moves to it again. */
export function applyHighlight(workspace: Workspace, highlight: RepositoryHighlight): Workspace {
	return { ...openFile(workspace, highlight.path), highlight: { ...highlight } };
}

/** Back to the agent's highlight, after the candidate browsed away; as it was with none yet. */
export function returnToHighlight(workspace: Workspace): Workspace {
	if (workspace.highlight === null) return workspace;
	return applyHighlight(workspace, workspace.highlight);
}

/** The folder opened if it was closed, closed if it was open. */
export function toggleFolder(workspace: Workspace, path: string): Workspace {
	const expanded = new Set(workspace.expanded);
	if (!expanded.delete(path)) expanded.add(path);
	return { ...workspace, expanded };
}
