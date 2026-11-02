import type { RepositoryFile } from "@/repository/tar";

/** The repository's files as folders, as the call's file tree draws them. */

/** A file or folder in the tree, named by its whole path, as a key and to open it. */
export type TreeNode =
	| { kind: "file"; path: string; name: string; size: number }
	| { kind: "folder"; path: string; name: string; children: TreeNode[] };

/** A folder while it is built, its children by name. */
type Building = { folders: Map<string, Building>; files: TreeNode[] };

/** A new folder with nothing in it. */
function buildEmptyFolder(): Building {
	return { folders: new Map(), files: [] };
}

/** The folder under `parent` called `name`, made the first time it is asked for. */
function ensureFolder(parent: Building, name: string): Building {
	const found = parent.folders.get(name);
	if (found !== undefined) return found;
	const folder = buildEmptyFolder();
	parent.folders.set(name, folder);
	return folder;
}

/** A folder's children as the tree shows them: folders first, each kind by name. */
function listChildren(folder: Building, path: string): TreeNode[] {
	const folders = [...folder.folders.entries()].map(
		([name, child]): TreeNode => ({
			kind: "folder",
			path: `${path}${name}`,
			name,
			children: listChildren(child, `${path}${name}/`),
		}),
	);
	return [...sortByName(folders), ...sortByName(folder.files)];
}

/** The nodes by name, ignoring case, as an editor's file tree sorts them. */
function sortByName(nodes: TreeNode[]): TreeNode[] {
	return nodes.toSorted((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
}

/**
 * The tree of these files:
 *   ["src/a.ts", "README.md"] → [folder src [file src/a.ts], file README.md]
 */
export function buildTree(files: readonly RepositoryFile[]): TreeNode[] {
	const root = buildEmptyFolder();
	for (const file of files) {
		const name = file.path.slice(file.path.lastIndexOf("/") + 1);
		const folder = file.path.split("/").slice(0, -1).reduce(ensureFolder, root);
		folder.files.push({ kind: "file", path: file.path, name, size: file.bytes.length });
	}
	return listChildren(root, "");
}

/**
 * The folders above a path, each by its whole path, to open them when the agent shows a file there:
 *   "src/lib/a.ts" → ["src", "src/lib"]
 */
export function listParents(path: string): string[] {
	const parts = path.split("/").slice(0, -1);
	return parts.map((_, index) => parts.slice(0, index + 1).join("/"));
}
