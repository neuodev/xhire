/**
 * Creates an assessment's sample repositories on the signed-in gh account, from
 * scripts/solutions/<assessment>/: manifest.json plans each repository, base/ holds the code they
 * share, and overlays/<name>/ what one adds or replaces. A repository holding the same files is left
 * alone, as GitHub limits how many can be created; --force replaces it anyway, for a change to its
 * history. Commits use this machine's git identity. scripts/solutions/README.md lists what each one
 * tests.
 *
 * Usage: gh auth login -s delete_repo,workflow
 *        pnpm scripts assessments:solutions -- task-queue
 *        pnpm scripts assessments:solutions -- task-queue tq-1 tq-3 --force
 */
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { devNull, tmpdir } from "node:os";
import path from "node:path";
import { setTimeout } from "node:timers/promises";
import { parseArgs, promisify } from "node:util";
import { safeAsync } from "@xhire/common";
import { z } from "zod";

import { ROOT } from "@/lib/root";

/** The wait between requests that create something, in ms, inside GitHub's limit on creating. */
const PACE_MS = 2_000;

/** The most output a command may print, in bytes. */
const MAX_OUTPUT_BYTES = 10_000_000;

/** Milliseconds in a day. */
const DAY_MS = 86_400_000;

/** The length of the day at the start of an ISO date. */
const DAY_LENGTH = "2026-09-28".length;

/** The hash git gives no files at all, which a repository with no commits holds. */
const EMPTY_HASH = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";

/** A commit: its files or folders, whichever of them the repository has. */
const CommitSchema = z.strictObject({
	message: z.string(),
	date: z.iso.datetime({ offset: true }),
	paths: z.array(z.string()),
});

/** A stage of the work: pushed to main in the first, a merged pull request after that. */
const StepSchema = z.strictObject({
	branch: z.string(),
	title: z.string(),
	body: z.string(),
	commits: z.array(CommitSchema),
});

/** One repository's plan. */
const RepositorySchema = z.strictObject({
	name: z.string(),
	/** The day its work starts, one step a day from then: the manifest's dates give only the time. */
	start: z.iso.date(),
	/** The folder under overlays/ laid over base/; none for base alone. */
	overlay: z.string().optional(),
	/** Base's paths left out. */
	remove: z.array(z.string()).default([]),
	/** Files written as they are here, past base's .gitignore. */
	write: z.record(z.string(), z.string()).default({}),
	/** Changes to make in a file, by its path, each `old` required to be there. */
	edit: z
		.record(z.string(), z.array(z.strictObject({ old: z.string(), new: z.string() })))
		.default({}),
	/** Whether GitHub Actions stays on, for a repository with CI. */
	actions: z.boolean().default(false),
	/** none: empty; bulk: one commit; commits: the steps' commits on main; pulls: the steps as PRs. */
	history: z.enum(["none", "bulk", "commits", "pulls"]),
	/** Whether it gets the manifest's issues. */
	issues: z.boolean().default(false),
});

/** The plan of an assessment's repositories, and the history they draw from. */
const ManifestSchema = z.strictObject({
	description: z.string(),
	bulk: CommitSchema.omit({ paths: true }),
	steps: z.array(StepSchema),
	issues: z.array(z.strictObject({ title: z.string(), body: z.string(), closed: z.boolean() })),
	repositories: z.array(RepositorySchema),
});

type Manifest = z.infer<typeof ManifestSchema>;
type Repository = z.infer<typeof RepositorySchema>;
type Step = z.infer<typeof StepSchema>;
type Commit = z.infer<typeof CommitSchema>;

/** The files of a repository, by path. */
type Tree = Map<string, Buffer>;

/** A local clone of a repository being built. */
type Clone = {
	git: (args: string[], date?: string) => Promise<string>;
	push: (branch: string) => Promise<string>;
	commit: (commit: Commit) => Promise<void>;
};

/** Runs a command, and gives what it printed. */
async function run(
	command: string,
	args: string[],
	options: { env?: NodeJS.ProcessEnv; cwd?: string } = {},
): Promise<string> {
	const result = await promisify(execFile)(command, args, {
		...options,
		maxBuffer: MAX_OUTPUT_BYTES,
	});
	return result.stdout.trim();
}

/** Runs gh on the signed-in account. */
function gh(...args: string[]): Promise<string> {
	return run("gh", args);
}

/** This machine's git identity as git's environment, with none of its other configuration. */
async function identity(): Promise<NodeJS.ProcessEnv> {
	const author = await run("git", ["config", "user.name"]);
	const email = await run("git", ["config", "user.email"]);
	return {
		...process.env,
		GIT_CONFIG_GLOBAL: devNull,
		GIT_CONFIG_NOSYSTEM: "1",
		GIT_AUTHOR_NAME: author,
		GIT_AUTHOR_EMAIL: email,
		GIT_COMMITTER_NAME: author,
		GIT_COMMITTER_EMAIL: email,
	};
}

/** The files of a folder of ours, as git sees them, so nothing it ignores comes along. */
async function filesIn(folder: string): Promise<Tree> {
	const listed = await run("git", ["ls-files", "-co", "--exclude-standard", "-z"], { cwd: folder });
	const paths = listed.split("\0").filter((file) => file !== "");
	return new Map(
		await Promise.all(
			paths.map(
				async (file): Promise<[string, Buffer]> => [file, await readFile(path.join(folder, file))],
			),
		),
	);
}

/** Whether the file is `target`, or inside it: "src/db.ts" is within "src". */
function within(file: string, target: string): boolean {
	return file === target || file.startsWith(`${target}/`);
}

/** A repository's files: base/, its overlay on top, less what it removes, plus writes and edits. */
async function treeOf(source: string, repository: Repository): Promise<Tree> {
	if (repository.history === "none") return new Map();
	const overlays = repository.overlay === undefined ? [] : [`overlays/${repository.overlay}`];
	const layers = await Promise.all(
		["base", ...overlays].map((layer) => filesIn(path.join(source, layer))),
	);
	const tree: Tree = new Map(layers.flatMap((layer) => [...layer]));
	for (const file of tree.keys())
		if (repository.remove.some((removed) => within(file, removed))) tree.delete(file);
	for (const [file, text] of Object.entries(repository.write)) tree.set(file, Buffer.from(text));
	for (const [file, changes] of Object.entries(repository.edit)) {
		const text = tree.get(file)?.toString();
		if (text === undefined) throw new Error(`${repository.name} has no ${file} to edit`);
		const edited = changes.reduce((current, change) => {
			if (!current.includes(change.old))
				throw new Error(`${repository.name}'s ${file} lacks: ${change.old}`);
			return current.replace(change.old, () => change.new);
		}, text);
		tree.set(file, Buffer.from(edited));
	}
	return tree;
}

/**
 * The date moved to `days` after the repository's start, at the same time of day:
 *   onDay("2026-10-20T09:05:00+03:00", "2026-09-28", 2) → 2026-09-30T09:05:00+03:00
 */
function onDay(date: string, start: string, days: number): string {
	const day = new Date(Date.parse(start) + days * DAY_MS).toISOString().slice(0, DAY_LENGTH);
	return `${day}${date.slice(DAY_LENGTH)}`;
}

/**
 * The steps narrowed to the files the repository has, one a day from its start: a path it lacks is
 * skipped, a commit or step left with nothing is dropped, and a file no commit names joins the last
 * one, so all get pushed.
 */
function planned(steps: Step[], repository: Repository, files: string[]): Step[] {
	const left = new Set(files);
	const narrowed = steps.map((step) => ({
		...step,
		commits: step.commits.flatMap((commit) => {
			const paths = [...left].filter((file) => commit.paths.some((p) => within(file, p)));
			for (const file of paths) left.delete(file);
			return paths.length === 0 ? [] : [{ ...commit, paths }];
		}),
	}));
	const kept = narrowed.filter((step) => step.commits.length > 0);
	kept
		.at(-1)
		?.commits.at(-1)
		?.paths.push(...left);
	return kept.map((step, days) => ({
		...step,
		commits: step.commits.map((commit) => ({
			...commit,
			date: onDay(commit.date, repository.start, days),
		})),
	}));
}

/** The hash of the files on the repository's main branch; null when there is no repository. */
async function liveHash(slug: string): Promise<string | null> {
	const found = await safeAsync(() => gh("repo", "view", slug));
	if (found.errored()) return null;
	const main = await safeAsync(() =>
		gh("api", `repos/${slug}/commits/main`, "--jq", ".commit.tree.sha"),
	);
	return main.succeeded() ? main.unwrap() : EMPTY_HASH;
}

/** The hash of the files in the clone's folder, the same one GitHub reports for them. */
async function localHash(clone: Clone): Promise<string> {
	await clone.git(["add", "-f", "-A"]);
	const hash = await clone.git(["write-tree"]);
	await clone.git(["read-tree", "--empty"]);
	return hash;
}

/** Creates the repository on GitHub. */
async function create(manifest: Manifest, repository: Repository, slug: string): Promise<void> {
	await gh("repo", "create", slug, "--public", "--description", manifest.description);
	if (!repository.actions)
		await gh("api", "-X", "PUT", `repos/${slug}/actions/permissions`, "-F", "enabled=false");
}

/** A clone in `folder`, pushing to `slug`, committing as this machine's git identity. */
async function initClone(folder: string, slug: string): Promise<Clone> {
	const git: Clone["git"] = (args, date) =>
		run("git", args, {
			cwd: folder,
			env: date === undefined ? env : { ...env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
		});
	await git(["init", "--quiet", "-b", "main"]);
	await git(["remote", "add", "origin", `https://github.com/${slug}.git`]);
	return {
		git,
		push: (branch) =>
			git(["-c", "credential.helper=!gh auth git-credential", "push", "--quiet", "origin", branch]),
		commit: async ({ message, date, paths }) => {
			await git(["add", "-f", "--", ...paths]);
			await git(["commit", "--quiet", "-m", message], date);
		},
	};
}

/** Opens the manifest's issues, and gives what closes those it marks, once the work is pushed. */
async function openIssues(manifest: Manifest, slug: string): Promise<() => Promise<void>> {
	const opened: { url: string; closed: boolean }[] = [];
	for (const issue of manifest.issues) {
		const url = await gh(
			"issue",
			"create",
			"--repo",
			slug,
			"--title",
			issue.title,
			"--body",
			issue.body,
		);
		opened.push({ url, closed: issue.closed });
		await setTimeout(PACE_MS);
	}
	return async () => {
		for (const issue of opened) if (issue.closed) await gh("issue", "close", issue.url);
	};
}

/**
 * The step as a pull request, merged by pushing a merge commit, which GitHub then marks merged:
 * merging through its API would author it as the token's account, dated today.
 */
async function mergedPull(clone: Clone, slug: string, step: Step): Promise<void> {
	await clone.git(["switch", "--quiet", "-c", step.branch]);
	for (const commit of step.commits) await clone.commit(commit);
	await clone.push(step.branch);
	const url = await gh(
		"pr",
		"create",
		"--repo",
		slug,
		"--base",
		"main",
		"--head",
		step.branch,
		"--title",
		step.title,
		"--body",
		step.body,
	);
	await setTimeout(PACE_MS);
	const message = `Merge pull request #${url.split("/").at(-1)} from ${step.branch}`;
	await clone.git(["switch", "--quiet", "main"]);
	await clone.git(
		["merge", "--quiet", "--no-ff", "-m", message, step.branch],
		step.commits.at(-1)?.date,
	);
	await clone.push("main");
	await setTimeout(PACE_MS);
}

/** Pushes the repository's history, its files already in the clone's folder. */
async function pushHistory({
	manifest,
	repository,
	tree,
	clone,
	slug,
}: {
	manifest: Manifest;
	repository: Repository;
	tree: Tree;
	clone: Clone;
	slug: string;
}): Promise<void> {
	const files = [...tree.keys()];
	const steps = repository.history === "bulk" ? [] : planned(manifest.steps, repository, files);
	const pulls = repository.history === "pulls" ? steps.slice(1) : [];
	const direct = repository.history === "pulls" ? steps.slice(0, 1) : steps;
	const closeIssues = repository.issues ? await openIssues(manifest, slug) : null;

	if (repository.history === "bulk") {
		const date = onDay(manifest.bulk.date, repository.start, 0);
		await clone.commit({ message: manifest.bulk.message, date, paths: files });
	}
	for (const step of direct) for (const commit of step.commits) await clone.commit(commit);
	await clone.push("main");
	for (const step of pulls) await mergedPull(clone, slug, step);

	await closeIssues?.();
	const local = await clone.git(["rev-parse", "HEAD^{tree}"]);
	const remote = await gh("api", `repos/${slug}/commits/main`, "--jq", ".commit.tree.sha");
	if (local !== remote) throw new Error(`${slug}'s tree is ${remote}, not ${local}`);
}

/** Creates one repository unless GitHub already holds its files, built in a folder under `root`. */
async function spawn(
	manifest: Manifest,
	repository: Repository,
	{ source, root, account }: { source: string; root: string; account: string },
): Promise<void> {
	const tree = await treeOf(source, repository);
	const slug = `${account}/${repository.name}`;
	const folder = path.join(root, repository.name);
	await mkdir(folder);
	for (const [file, bytes] of tree) {
		await mkdir(path.dirname(path.join(folder, file)), { recursive: true });
		await writeFile(path.join(folder, file), bytes);
	}
	const clone = await initClone(folder, slug);

	const live = await liveHash(slug);
	const local = await localHash(clone);
	if (live === local && !args.values.force) {
		console.info(`${slug}: unchanged, skipped`);
		return;
	}

	if (live !== null) await gh("repo", "delete", slug, "--yes");
	await create(manifest, repository, slug);
	if (repository.history === "none") return;
	await pushHistory({ manifest, repository, tree, clone, slug });
}

/** Creates the repositories side by side, building each under `root`. */
async function main(assessment: string, names: string[], root: string): Promise<void> {
	const account = await gh("api", "user", "--jq", ".login");
	const source = path.join(ROOT, "scripts/solutions", assessment);
	const manifest = ManifestSchema.parse(
		JSON.parse(await readFile(path.join(source, "manifest.json"), "utf8")),
	);
	const chosen = manifest.repositories.filter(
		({ name }) => names.length === 0 || names.includes(name),
	);
	if (chosen.length === 0) throw new Error(`Nothing to create among ${names}`);

	/** One failing leaves the others to finish rather than half pushed. */
	const results = await Promise.allSettled(
		chosen.map((repository) => spawn(manifest, repository, { source, root, account })),
	);
	const failures = results.filter((result) => result.status === "rejected");
	for (const failure of failures) console.error(failure.reason);
	if (failures.length > 0) throw new Error(`${failures.length} repositories failed`);

	const urls = chosen.map(({ name }) => `https://github.com/${account}/${name}`);
	console.info(`Evaluate them with: pnpm engine evaluate -- ${assessment} ${urls.join(" ")}`);
}

const args = parseArgs({
	options: { force: { type: "boolean", default: false } },
	allowPositionals: true,
});
const [assessment, ...names] = args.positionals;
if (assessment === undefined)
	throw new Error(
		"Usage: pnpm scripts assessments:solutions -- <assessment> [repository]... [--force]",
	);

/** Read before anything is deleted, so a machine with no git identity stops here. */
const env = await identity();
const root = await mkdtemp(path.join(tmpdir(), "solutions-"));
const finished = await safeAsync(() => main(assessment, names, root));
await rm(root, { recursive: true, force: true });
finished.unwrap();
