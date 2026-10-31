import {
	MAX_MANIFESTS,
	MAX_SAMPLE_BYTES,
	MAX_SOURCE_SAMPLES,
	MAX_TEST_SAMPLES,
	MAX_TREE_PATHS,
} from "@/github/criteria";
import type { TreeFacts } from "@/github/repository";

/**
 * Reading a repository's file tree: which files are the candidate's own code, which are tests,
 * docs or CI, and which few Clef reads. Pure: the same tree always gives the same choice. A
 * path is GitHub's, from the root, "/"-separated: "src/api/refunds.ts".
 */

/** A file in the tree, and its size in bytes. */
export type TreeFile = { path: string; bytes: number };

/** Folders that hold dependencies, build output or editor state, not the candidate's code. */
const IGNORED_FOLDERS = new Set([
	"node_modules",
	"vendor",
	"third_party",
	"dist",
	"build",
	"out",
	"target",
	"bin",
	"obj",
	"coverage",
	"__pycache__",
	"venv",
	".venv",
	"Pods",
	".next",
	".nuxt",
	".git",
	".idea",
	".vscode",
	".yarn",
]);

/**
 * Files written by tools: lockfiles, minified and mapped bundles, type declarations, snapshots,
 * generated code and the Finder's state.
 */
const GENERATED =
	/(?:^|\/)(?:package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|go\.sum|Cargo\.lock|poetry\.lock|Pipfile\.lock|composer\.lock|Gemfile\.lock|mix\.lock|pubspec\.lock|\.DS_Store)$|\.min\.(?:js|css)$|\.map$|\.d\.ts$|\.snap$|\.lock$|\.pb\.go$|_pb2\.py$|\.generated\.\w+$/u;

/**
 * Extensions of files that are not code: images, fonts, audio and video, archives, compiled
 * binaries, documents, data and models, and editors' swap files.
 */
const NOT_CODE_EXTENSIONS = new Set([
	"png",
	"jpg",
	"jpeg",
	"gif",
	"webp",
	"avif",
	"bmp",
	"ico",
	"tiff",
	"svg",
	"psd",
	"woff",
	"woff2",
	"ttf",
	"otf",
	"eot",
	"mp3",
	"wav",
	"ogg",
	"flac",
	"mp4",
	"mov",
	"avi",
	"mkv",
	"webm",
	"zip",
	"tar",
	"gz",
	"tgz",
	"bz2",
	"xz",
	"7z",
	"rar",
	"jar",
	"war",
	"exe",
	"dll",
	"so",
	"dylib",
	"a",
	"o",
	"class",
	"pyc",
	"wasm",
	"pdf",
	"csv",
	"tsv",
	"parquet",
	"xls",
	"xlsx",
	"jsonl",
	"ndjson",
	"db",
	"sqlite",
	"sqlite3",
	"pkl",
	"npy",
	"npz",
	"h5",
	"onnx",
	"pt",
	"pth",
	"swp",
]);

/** Extensions of source code, in the languages a candidate writes by hand. */
const SOURCE_EXTENSIONS = new Set([
	"ts",
	"tsx",
	"js",
	"jsx",
	"mjs",
	"cjs",
	"vue",
	"svelte",
	"py",
	"go",
	"rs",
	"java",
	"kt",
	"kts",
	"scala",
	"swift",
	"m",
	"mm",
	"rb",
	"php",
	"cs",
	"fs",
	"c",
	"h",
	"cc",
	"cpp",
	"hpp",
	"dart",
	"ex",
	"exs",
	"erl",
	"hs",
	"ml",
	"clj",
	"lua",
	"r",
	"jl",
	"zig",
	"nim",
	"sol",
	"sh",
	"sql",
]);

/** Folders that hold tests, by convention. */
const TEST_FOLDERS = new Set(["test", "tests", "__tests__", "spec", "specs", "e2e", "testing"]);

/** File names of tests, by convention: refunds.test.ts, refunds_test.go, test_refunds.py, RefundsTest.java. */
const TEST_FILE =
	/(?:\.(?:test|spec)\.\w+$|_test\.\w+$|^test_\w+\.\w+$|(?:Test|Tests|Spec)\.\w+$)/u;

/**
 * A tool's configuration written as code: vite.config.ts, eslint.dogfooding.config.js. Source,
 * but no sample of how the candidate writes it.
 */
const CONFIG = /(?:^|\.)config\.\w+$/u;

/** The README at the root, whatever its case or extension: README.md, readme.rst, README. */
const README = /^readme(?:\.\w+)?$/iu;

/** Manifests, at the root: what the repository is built with, and on what. */
const MANIFESTS = [
	"package.json",
	"go.mod",
	"Cargo.toml",
	"pyproject.toml",
	"requirements.txt",
	"setup.py",
	"pom.xml",
	"build.gradle",
	"build.gradle.kts",
	"composer.json",
	"Gemfile",
	"mix.exs",
	"pubspec.yaml",
	"Package.swift",
	"Dockerfile",
];

/** CI configuration: GitHub Actions' workflows, and the other services' files. */
const CI =
	/^(?:\.github\/workflows\/[^/]+\.ya?ml|\.gitlab-ci\.yml|\.circleci\/config\.yml|\.travis\.yml|Jenkinsfile|azure-pipelines\.yml|bitbucket-pipelines\.yml)$/u;

/**
 * Files that look like committed secrets: environment files (their examples and templates
 * left out), private keys and certificates, cloud credentials. Only their paths are read, never
 * what they hold. ".env", "config/.env.production", "certs/server.pem", "id_rsa" are;
 * ".env.example" is not.
 */
const SECRET =
	/(?:^|\/)(?:\.env(?:\.(?!example$|sample$|template$|dist$)[\w.-]+)?|id_(?:rsa|dsa|ecdsa|ed25519)|[^/]+\.(?:pem|key|p12|pfx|jks|keystore)|credentials\.json|service-account[^/]*\.json)$/u;

/** Configuration of a bot that keeps dependencies up to date: Dependabot or Renovate. */
const DEPENDENCY_UPDATES =
	/^(?:\.github\/dependabot\.ya?ml|(?:\.github\/)?renovate\.json5?|\.renovaterc(?:\.json)?)$/u;

/** A security policy: how to report a vulnerability. */
const SECURITY_POLICY = /^(?:\.github\/|docs\/)?SECURITY\.md$/iu;

/** Folders of documentation, by convention. */
const DOCS_FOLDERS = new Set(["docs", "doc", "documentation"]);

/** Extensions of documentation. */
const DOCS_EXTENSIONS = new Set(["md", "mdx", "rst", "adoc"]);

/** A path's folders and file name: "src/api/refunds.ts" → ["src", "api", "refunds.ts"]. */
function segments(path: string): string[] {
	return path.split("/");
}

/**
 * Paths in code-point order, the same on every machine, unlike localeCompare's: "README.md"
 * before "package.json", as capitals come first.
 */
function byPath(a: string, b: string): number {
	if (a === b) return 0;
	return a < b ? -1 : 1;
}

/** The file's name: "refunds.ts" of "src/api/refunds.ts". */
function fileName(path: string): string {
	return path.slice(path.lastIndexOf("/") + 1);
}

/** The file's folder: "src/api" of "src/api/refunds.ts"; "" at the root. */
function folder(path: string): string {
	return path.slice(0, Math.max(path.lastIndexOf("/"), 0));
}

/** The file's extension, lower case: "ts"; "" without one. */
function extension(path: string): string {
	const name = fileName(path);
	const dot = name.lastIndexOf(".");
	if (dot <= 0) return "";
	return name.slice(dot + 1).toLowerCase();
}

/**
 * Whether the file is the candidate's: not a dependency, build output, an asset or data, or
 * written by a tool.
 */
export function isOwn(path: string): boolean {
	if (segments(path).some((segment) => IGNORED_FOLDERS.has(segment))) return false;
	if (NOT_CODE_EXTENSIONS.has(extension(path))) return false;
	return !GENERATED.test(path);
}

/** A test: any file in a test folder ("tests/limiter.ts"), or one named as a test ("limiter.test.ts"). */
export function isTest(path: string): boolean {
	if (
		segments(path)
			.slice(0, -1)
			.some((segment) => TEST_FOLDERS.has(segment))
	)
		return true;
	return TEST_FILE.test(fileName(path));
}

/** Source code written by hand, tests included. */
export function isSource(path: string): boolean {
	return SOURCE_EXTENSIONS.has(extension(path));
}

/** The README at the root: "README.md" is, "docs/README.md" is not. */
export function isReadme(path: string): boolean {
	return !path.includes("/") && README.test(path);
}

/** Documentation: any file in a docs folder, or prose other than the root README. */
export function isDocs(path: string): boolean {
	if (
		segments(path)
			.slice(0, -1)
			.some((segment) => DOCS_FOLDERS.has(segment))
	)
		return true;
	return DOCS_EXTENSIONS.has(extension(path)) && !isReadme(path);
}

/** A manifest at the root: package.json, go.mod, Cargo.toml, … */
export function isManifest(path: string): boolean {
	return MANIFESTS.includes(path);
}

/** A CI configuration: ".github/workflows/test.yml", ".gitlab-ci.yml", … */
export function isCi(path: string): boolean {
	return CI.test(path);
}

/** A file that looks like a committed secret: ".env", "id_rsa", "server.pem"; ".env.example" is not. */
export function isSecret(path: string): boolean {
	return SECRET.test(path);
}

/** The candidate's own files of the tree, dependencies and generated files left out. */
export function own(files: readonly TreeFile[]): TreeFile[] {
	return files.filter(({ path }) => isOwn(path));
}

/** What the tree says of how the repository is kept: the counts, over its own files. */
export function treeFacts(files: readonly TreeFile[], truncated: boolean): TreeFacts {
	const paths = own(files).map(({ path }) => path);
	return {
		files: paths.length,
		sourceFiles: paths.filter((path) => isSource(path) && !isTest(path)).length,
		testFiles: paths.filter((path) => isSource(path) && isTest(path)).length,
		docsFiles: paths.filter(isDocs).length,
		ci: paths.filter(isCi),
		secrets: paths.filter(isSecret),
		dependencyUpdates: paths.some((path) => DEPENDENCY_UPDATES.test(path)),
		securityPolicy: paths.some((path) => SECURITY_POLICY.test(path)),
		truncated,
	};
}

/**
 * Its own files' paths, the shallowest first, then by path, at most MAX_TREE_PATHS: the
 * layout reads from the top down, so a deep tree is cut at its deepest files.
 *   ["README.md", "package.json", "src/index.ts", "src/api/refunds.ts", …]
 */
export function listing(files: readonly TreeFile[]): string[] {
	return own(files)
		.map(({ path }) => path)
		.sort(shallowFirst)
		.slice(0, MAX_TREE_PATHS);
}

/** Paths the shallowest first, then by path: "README.md", "src/index.ts", "src/api/refunds.ts". */
export function shallowFirst(a: string, b: string): number {
	return segments(a).length - segments(b).length || byPath(a, b);
}

/**
 * The largest files of those, at most `count`, one a folder, each under MAX_SAMPLE_BYTES: the
 * meatiest code a folder holds, spread across the repository.
 *   [src/api/refunds.ts 9 KB, src/api/charges.ts 8 KB, src/db/ledger.ts 6 KB] → refunds.ts, ledger.ts
 */
function largest(files: readonly TreeFile[], count: number): TreeFile[] {
	const sorted = files
		.filter(({ bytes }) => bytes <= MAX_SAMPLE_BYTES)
		.toSorted((a, b) => b.bytes - a.bytes || byPath(a.path, b.path));
	const folders = new Set<string>();
	return sorted
		.filter(({ path }) => {
			if (folders.has(folder(path))) return false;
			folders.add(folder(path));
			return true;
		})
		.slice(0, count);
}

/** The files Clef reads of a repository: its README, manifests, and samples of its code. */
export type Chosen = {
	readme: TreeFile | null;
	manifests: TreeFile[];
	sources: TreeFile[];
	tests: TreeFile[];
};

/**
 * The files to read: the root README; the root manifests, in MANIFESTS' order, at most
 * MAX_MANIFESTS; the largest source files, tests and configuration left out, at most
 * MAX_SOURCE_SAMPLES; and the largest test files, at most MAX_TEST_SAMPLES.
 */
export function choose(files: readonly TreeFile[]): Chosen {
	const mine = own(files);
	const code = mine.filter(({ path }) => isSource(path) && !CONFIG.test(fileName(path)));
	const manifests = MANIFESTS.flatMap((name) => mine.filter(({ path }) => path === name));
	return {
		readme: mine.find(({ path }) => isReadme(path)) ?? null,
		manifests: manifests.slice(0, MAX_MANIFESTS),
		sources: largest(
			code.filter(({ path }) => !isTest(path)),
			MAX_SOURCE_SAMPLES,
		),
		tests: largest(
			code.filter(({ path }) => isTest(path)),
			MAX_TEST_SAMPLES,
		),
	};
}
