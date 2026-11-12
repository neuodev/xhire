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
import { safe } from "@xhire/common";
import { entries, filter, find, flatMap, forEach, isEmpty, map, pipe } from "remeda";
import { z } from "zod";

import { ROOT } from "@/lib/root";
import { mapInSequence } from "@/lib/sequence";

/** The wait between requests that create something, in ms, inside GitHub's limit on creating. */
const PACE_MS = 2_000;

/** The most output a command may print, in bytes: 10 MB. */
const MAX_OUTPUT_BYTES = 10_000_000;

/** Milliseconds in a day: 24 × 60 × 60 × 1,000. */
const DAY_MS = 86_400_000;

/** The length of the day at the start of an ISO date: 10, for 2026-09-28. */
const DAY_LENGTH = "2026-09-28".length;

/** The hash git gives no files at all, which a repository with no commits holds. */
const EMPTY_HASH = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";

/** Runs a program to its end; throws its stderr when it fails. */
const runProgram = promisify(execFile);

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
	/** Files written as they are here, past base's .gitignore, each's text by its path. */
	textByPath: z.record(z.string(), z.string()).default({}),
	/** Changes to make in a file, by its path, each `old` required to be there. */
	editsByPath: z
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

/** See ManifestSchema. */
type Manifest = z.infer<typeof ManifestSchema>;

/** See RepositorySchema. */
type Repository = z.infer<typeof RepositorySchema>;

/** See StepSchema. */
type Step = z.infer<typeof StepSchema>;

/** See CommitSchema. */
type Commit = z.infer<typeof CommitSchema>;

/** A change to a file: its text `old` replaced with `new`. */
type Edit = { old: string; new: string };

/** A repository's files, each's bytes by its path. */
type Tree = Map<string, Buffer>;

/** A local clone of a repository being built. */
type Clone = {
	/** Runs git in it, its commits dated `date` when given; what git printed. */
	git: (args: string[], date?: string) => Promise<string>;
	/** Pushes the branch to GitHub. */
	push: (branch: string) => Promise<string>;
	/** Adds the commit's paths and commits them, as its message and date say. */
	commit: (commit: Commit) => Promise<void>;
};

/** An issue opened on GitHub: its address, and whether the manifest has it closed. */
type Opened = { url: string; closed: boolean };

/**
 * Runs a command, and gives what it printed, trimmed:
 *   runCommand("git", ["config", "user.name"]) → "Galal"
 */
async function runCommand(
	command: string,
	args: string[],
	options: { env?: NodeJS.ProcessEnv; cwd?: string } = {},
): Promise<string> {
	const result = await runProgram(command, args, { ...options, maxBuffer: MAX_OUTPUT_BYTES });
	return result.stdout.trim();
}

/** Runs gh on the signed-in account: runGh("api", "user", "--jq", ".login") → "galal". */
function runGh(...args: string[]): Promise<string> {
	return runCommand("gh", args);
}

/** This machine's git identity as git's environment, with none of its other configuration. */
async function readIdentity(): Promise<NodeJS.ProcessEnv> {
	const author = await runCommand("git", ["config", "user.name"]);
	const email = await runCommand("git", ["config", "user.email"]);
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
async function readLayer(folder: string): Promise<Tree> {
	const listed = await runCommand("git", ["ls-files", "-co", "--exclude-standard", "-z"], {
		cwd: folder,
	});
	const files = filter(listed.split("\0"), (file) => file !== "");
	return new Map(
		await Promise.all(
			map(
				files,
				async (file): Promise<[string, Buffer]> => [file, await readFile(path.join(folder, file))],
			),
		),
	);
}

/** Whether the file is `target`, or inside it: "src/db.ts" is within "src", "srcs/a.ts" is not. */
function isWithin(file: string, target: string): boolean {
	return file === target || file.startsWith(`${target}/`);
}

/**
 * The text with each edit made in turn, each one's `old` required to be there:
 *   "a\nb\n", [{ old: "a\n", new: "" }] → "b\n";  [{ old: "c", … }] → throws, naming the file
 */
function applyEdits({
	where,
	text,
	edits,
}: {
	/** The repository and file, for the error: "tq-6's src/api.ts". */
	where: string;
	text: string;
	edits: Edit[];
}): string {
	const [edit, ...rest] = edits;
	if (edit === undefined) return text;
	if (!text.includes(edit.old)) throw new Error(`${where} lacks: ${edit.old}`);
	return applyEdits({ where, text: text.replace(edit.old, () => edit.new), edits: rest });
}

/**
 * A repository's files: base/, its overlay on top, less what it removes, plus the files it writes,
 * then its edits made.
 */
async function buildTree(source: string, repository: Repository): Promise<Tree> {
	if (repository.history === "none") return new Map();

	/** base/ and the overlay, the overlay's file winning, less the paths removed. */
	const overlays = repository.overlay === undefined ? [] : [`overlays/${repository.overlay}`];
	const layers = await Promise.all(
		map(["base", ...overlays], (layer) => readLayer(path.join(source, layer))),
	);
	const kept = pipe(
		layers,
		flatMap((layer) => [...layer]),
		filter(([file]) => !repository.remove.some((removed) => isWithin(file, removed))),
	);

	/** The files written, then each edited file in place of its copy. */
	const written = map(entries(repository.textByPath), ([file, text]): [string, Buffer] => [
		file,
		Buffer.from(text),
	]);
	const bytesByPath: Tree = new Map([...kept, ...written]);
	const edited = map(entries(repository.editsByPath), ([file, edits]): [string, Buffer] => {
		const bytes = bytesByPath.get(file);
		if (bytes === undefined) throw new Error(`${repository.name} has no ${file} to edit`);
		const where = `${repository.name}'s ${file}`;
		return [file, Buffer.from(applyEdits({ where, text: bytes.toString(), edits }))];
	});
	return new Map([...bytesByPath, ...edited]);
}

/**
 * The date moved to `days` after the repository's start, at the same time of day:
 *   { date: "2026-10-20T09:05:00+03:00", start: "2026-09-28", days: 2 } → 2026-09-30T09:05:00+03:00
 */
function moveToDay({ date, start, days }: { date: string; start: string; days: number }): string {
	const day = new Date(Date.parse(start) + days * DAY_MS).toISOString().slice(0, DAY_LENGTH);
	return `${day}${date.slice(DAY_LENGTH)}`;
}

/**
 * The steps with the files added to their last commit, so every file gets pushed; as they are
 * with no step:
 *   [main: [c1], api: [c2: src/api.ts]], [README.md] → [main: [c1], api: [c2: src/api.ts, README.md]]
 */
function addToLastCommit(steps: Step[], files: string[]): Step[] {
	const step = steps.at(-1);
	const commit = step?.commits.at(-1);
	if (step === undefined || commit === undefined) return steps;
	const extended = { ...commit, paths: [...commit.paths, ...files] };
	return [...steps.slice(0, -1), { ...step, commits: [...step.commits.slice(0, -1), extended] }];
}

/**
 * The steps narrowed to the files the repository has, one a day from its start. Each file goes in
 * the first commit naming it or a folder it is in; a commit or step left with nothing is dropped,
 * and a file no commit names joins the last one, so all get pushed:
 *   files src/api.ts, README.md; commits c1: [src], c2: [src/api.ts]
 *   → c1: [src/api.ts, README.md] (c2 dropped, as c1 took its file; README.md joins the last)
 */
function planSteps({
	steps,
	repository,
	files,
}: {
	steps: Step[];
	repository: Repository;
	files: string[];
}): Step[] {
	/** Each file's commit: the first naming it; undefined when none does. */
	const commits = flatMap(steps, (step) => step.commits);
	const owners = map(files, (file) => ({
		file,
		commit: find(commits, (commit) => commit.paths.some((owned) => isWithin(file, owned))),
	}));

	/** Each commit with only its own files, and the steps still holding a commit. */
	const narrow = (commit: Commit): Commit => ({
		...commit,
		paths: pipe(
			owners,
			filter((owner) => owner.commit === commit),
			map((owner) => owner.file),
		),
	});
	const kept = pipe(
		steps,
		map((step) => ({
			...step,
			commits: filter(map(step.commits, narrow), (each) => !isEmpty(each.paths)),
		})),
		filter((step) => !isEmpty(step.commits)),
	);

	/** The files no commit named, in the last one; then each step on its own day from the start. */
	const unnamed = pipe(
		owners,
		filter((owner) => owner.commit === undefined),
		map((owner) => owner.file),
	);
	return map(addToLastCommit(kept, unnamed), (step, days) => ({
		...step,
		commits: map(step.commits, (commit) => ({
			...commit,
			date: moveToDay({ date: commit.date, start: repository.start, days }),
		})),
	}));
}

/**
 * The hash of the files on the repository's main branch; EMPTY_HASH when it has no commits, and
 * null when there is no repository.
 */
async function readLiveHash(slug: string): Promise<string | null> {
	const found = await safe(runGh("repo", "view", slug));
	if (found.errored()) return null;
	const main = await safe(runGh("api", `repos/${slug}/commits/main`, "--jq", ".commit.tree.sha"));
	if (main.errored()) return EMPTY_HASH;
	return main.unwrap();
}

/** The hash of the files in the clone's folder, the same one GitHub reports for them. */
async function hashClone(clone: Clone): Promise<string> {
	await clone.git(["add", "-f", "-A"]);
	const hash = await clone.git(["write-tree"]);
	await clone.git(["read-tree", "--empty"]);
	return hash;
}

/** Creates the repository on GitHub, with Actions off unless it keeps them. */
async function createRepository({
	manifest,
	repository,
	slug,
}: {
	manifest: Manifest;
	repository: Repository;
	slug: string;
}): Promise<void> {
	await runGh("repo", "create", slug, "--public", "--description", manifest.description);
	if (!repository.actions)
		await runGh("api", "-X", "PUT", `repos/${slug}/actions/permissions`, "-F", "enabled=false");
}

/** The identity's environment, its commits dated `date` when given. */
function dateCommits(env: NodeJS.ProcessEnv, date: string | undefined): NodeJS.ProcessEnv {
	if (date === undefined) return env;
	return { ...env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date };
}

/** A clone in `folder`, pushing to `slug`, committing as the identity in `env`. */
async function openClone({
	folder,
	slug,
	env,
}: {
	folder: string;
	slug: string;
	env: NodeJS.ProcessEnv;
}): Promise<Clone> {
	const git: Clone["git"] = (args, date) =>
		runCommand("git", args, { cwd: folder, env: dateCommits(env, date) });
	await git(["init", "--quiet", "-b", "main"]);
	await git(["remote", "add", "origin", `https://github.com/${slug}.git`]);
	return {
		git,
		push: (branch) =>
			git(["-c", "credential.helper=!gh auth git-credential", "push", "--quiet", "origin", branch]),
		commit: async (commit) => {
			await git(["add", "-f", "--", ...commit.paths]);
			await git(["commit", "--quiet", "-m", commit.message], commit.date);
		},
	};
}

/**
 * Opens the manifest's issues, one after another at GitHub's pace, and gives what closes those it
 * marks, once the work is pushed.
 */
async function openIssues(manifest: Manifest, slug: string): Promise<() => Promise<void>> {
	const opened = await mapInSequence(manifest.issues, async (issue): Promise<Opened> => {
		const url = await runGh(
			"issue",
			"create",
			"--repo",
			slug,
			"--title",
			issue.title,
			"--body",
			issue.body,
		);
		await setTimeout(PACE_MS);
		return { url, closed: issue.closed };
	});
	return async () => {
		await mapInSequence(
			filter(opened, (issue) => issue.closed),
			(issue) => runGh("issue", "close", issue.url),
		);
	};
}

/** What closes the repository's issues once its work is pushed: none when it gets no issues. */
async function openRepositoryIssues({
	manifest,
	repository,
	slug,
}: {
	manifest: Manifest;
	repository: Repository;
	slug: string;
}): Promise<() => Promise<void>> {
	if (!repository.issues) return async () => {};
	return openIssues(manifest, slug);
}

/**
 * The step as a pull request, merged by pushing a merge commit, which GitHub then marks merged:
 * merging through its API would author it as the token's account, dated today.
 *   step feat/api, opened as https://github.com/galal/tq-1/pull/3
 *   → "Merge pull request #3 from feat/api", dated as the step's last commit
 */
async function mergePull({
	clone,
	slug,
	step,
}: {
	clone: Clone;
	slug: string;
	step: Step;
}): Promise<void> {
	/** The step's commits on its branch, pushed and opened as a pull request. */
	await clone.git(["switch", "--quiet", "-c", step.branch]);
	await mapInSequence(step.commits, clone.commit);
	await clone.push(step.branch);
	const url = await runGh(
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

	/** The merge, on main, named for the pull request's number, the last part of its address. */
	const number = url.split("/").at(-1);
	if (number === undefined) throw new Error(`gh opened no pull request for ${step.branch}`);
	const message = `Merge pull request #${number} from ${step.branch}`;
	await clone.git(["switch", "--quiet", "main"]);
	await clone.git(
		["merge", "--quiet", "--no-ff", "-m", message, step.branch],
		step.commits.at(-1)?.date,
	);
	await clone.push("main");
	await setTimeout(PACE_MS);
}

/**
 * Pushes the repository's history, its files already in the clone's folder: one commit of them all
 * (bulk), or the steps' commits, the first step's on main and, for pulls, each later one as a
 * merged pull request. Throws when GitHub's main ends with files other than the clone's.
 */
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
	/** The steps pushed to main, and those merged as pull requests after. */
	const files = [...tree.keys()];
	const pulls = repository.history === "pulls";
	const steps =
		repository.history === "bulk" ? [] : planSteps({ steps: manifest.steps, repository, files });
	const direct = pulls ? steps.slice(0, 1) : steps;
	const merged = pulls ? steps.slice(1) : [];
	const closeIssues = await openRepositoryIssues({ manifest, repository, slug });

	/** The commits, then the issues closed. */
	if (repository.history === "bulk") {
		const date = moveToDay({ date: manifest.bulk.date, start: repository.start, days: 0 });
		await clone.commit({ message: manifest.bulk.message, date, paths: files });
	}
	await mapInSequence(
		flatMap(direct, (step) => step.commits),
		clone.commit,
	);
	await clone.push("main");
	await mapInSequence(merged, (step) => mergePull({ clone, slug, step }));
	await closeIssues();

	/** GitHub's files checked against the clone's. */
	const local = await clone.git(["rev-parse", "HEAD^{tree}"]);
	const remote = await runGh("api", `repos/${slug}/commits/main`, "--jq", ".commit.tree.sha");
	if (local !== remote) throw new Error(`${slug}'s tree is ${remote}, not ${local}`);
}

/** Where a repository is built, and as whom. */
type Build = {
	/** The assessment's folder: scripts/solutions/task-queue. */
	source: string;
	/** The folder each repository is built in a folder of. */
	root: string;
	/** The signed-in gh account: galal. */
	account: string;
	/** This machine's git identity, as git's environment. */
	env: NodeJS.ProcessEnv;
	/** Whether a repository holding the same files is replaced anyway. */
	force: boolean;
};

/**
 * Creates one repository, built in a folder under the build's root, unless GitHub already holds
 * its files (and the build does not force it).
 */
async function buildRepository({
	manifest,
	repository,
	build,
}: {
	manifest: Manifest;
	repository: Repository;
	build: Build;
}): Promise<void> {
	/** Its files written into a fresh clone. */
	const tree = await buildTree(build.source, repository);
	const slug = `${build.account}/${repository.name}`;
	const folder = path.join(build.root, repository.name);
	await mkdir(folder);
	await mapInSequence([...tree], async ([file, bytes]) => {
		await mkdir(path.dirname(path.join(folder, file)), { recursive: true });
		await writeFile(path.join(folder, file), bytes);
	});
	const clone = await openClone({ folder, slug, env: build.env });

	/** Skipped when GitHub holds the same files. */
	const live = await readLiveHash(slug);
	const local = await hashClone(clone);
	if (live === local && !build.force) {
		console.info(`${slug}: unchanged, skipped`);
		return;
	}

	/** Created anew, then its history pushed. */
	if (live !== null) await runGh("repo", "delete", slug, "--yes");
	await createRepository({ manifest, repository, slug });
	if (repository.history === "none") return;
	await pushHistory({ manifest, repository, tree, clone, slug });
}

/**
 * Creates the assessment's repositories named (all of them with none named) side by side,
 * building each under `root`. One failing leaves the others to finish rather than half pushed;
 * the failures are printed, then thrown as one.
 */
async function createRepositories({
	assessment,
	names,
	root,
	env,
	force,
}: {
	assessment: string;
	names: string[];
	root: string;
	env: NodeJS.ProcessEnv;
	force: boolean;
}): Promise<void> {
	/** The account, the manifest, and the repositories it plans that were named. */
	const account = await runGh("api", "user", "--jq", ".login");
	const source = path.join(ROOT, "scripts/solutions", assessment);
	const manifest = ManifestSchema.parse(
		JSON.parse(await readFile(path.join(source, "manifest.json"), "utf8")),
	);
	const chosen = filter(
		manifest.repositories,
		(repository) => isEmpty(names) || names.includes(repository.name),
	);
	if (isEmpty(chosen)) throw new Error(`Nothing to create among ${names}`);

	/** Each built, and the failures printed. */
	const build: Build = { source, root, account, env, force };
	const results = await Promise.allSettled(
		map(chosen, (repository) => buildRepository({ manifest, repository, build })),
	);
	const failures = filter(results, (result) => result.status === "rejected");
	forEach(failures, (failure) => console.error(failure.reason));
	if (!isEmpty(failures)) throw new Error(`${failures.length} repositories failed`);

	/** How to evaluate them. */
	const urls = map(chosen, (repository) => `https://github.com/${account}/${repository.name}`);
	console.info(`Evaluate them with: pnpm engine evaluate -- ${assessment} ${urls.join(" ")}`);
}

/** The assessment, the repositories named, and whether to force. */
const args = parseArgs({
	options: { force: { type: "boolean", default: false } },
	allowPositionals: true,
});
const [assessment, ...names] = args.positionals;
if (assessment === undefined)
	throw new Error(
		"Usage: pnpm scripts assessments:solutions -- <assessment> [repository]... [--force]",
	);

/**
 * The identity, read before anything is deleted, so a machine with none stops here; then every
 * repository built in a temporary folder, removed whatever happens.
 */
const env = await readIdentity();
const root = await mkdtemp(path.join(tmpdir(), "solutions-"));
const finished = await safe(
	createRepositories({ assessment, names, root, env, force: args.values.force }),
);
await rm(root, { recursive: true, force: true });
finished.unwrap();
