import { describe, expect, it } from "vitest";

import {
	MAX_MANIFESTS,
	MAX_SAMPLE_BYTES,
	MAX_SOURCE_SAMPLES,
	MAX_TEST_SAMPLES,
	MAX_TREE_PATHS,
} from "@/github/criteria";
import {
	choose,
	isCi,
	isDocs,
	isOwn,
	isReadme,
	isSecret,
	isSource,
	isTest,
	listing,
	summarizeTree,
	type TreeFile,
} from "@/github/tree";

/** Files of these paths, each of `bytes`. */
function tree(paths: readonly string[], bytes = 1_000): TreeFile[] {
	return paths.map((path) => ({ path, bytes }));
}

/** The paths of chosen files. */
function paths(files: readonly TreeFile[]): string[] {
	return files.map(({ path }) => path);
}

describe("isOwn", () => {
	it("leaves out dependencies, build output, editor state and files tools write", () => {
		expect(isOwn("src/api/refunds.ts")).toBe(true);
		expect(isOwn("node_modules/zod/index.js")).toBe(false);
		expect(isOwn("packages/web/dist/app.js")).toBe(false);
		expect(isOwn(".vscode/settings.json")).toBe(false);
		expect(isOwn("pnpm-lock.yaml")).toBe(false);
		expect(isOwn("web/package-lock.json")).toBe(false);
		expect(isOwn("public/app.min.js")).toBe(false);
		expect(isOwn("types/index.d.ts")).toBe(false);
		expect(isOwn("test/__snapshots__/app.test.ts.snap")).toBe(false);
		expect(isOwn("api/refunds.pb.go")).toBe(false);
		expect(isOwn("src/.DS_Store")).toBe(false);
	});

	it("leaves out assets, binaries and data", () => {
		expect(isOwn("public/logo.PNG")).toBe(false);
		expect(isOwn("fonts/inter.woff2")).toBe(false);
		expect(isOwn("bin.exe")).toBe(false);
		expect(isOwn("data/orders.csv")).toBe(false);
		expect(isOwn("models/classifier.onnx")).toBe(false);
		expect(isOwn("fixtures/orders.json")).toBe(true);
	});
});

describe("isTest", () => {
	it("reads a test by its folder or its name, in each language's convention", () => {
		expect(isTest("test/refunds.ts")).toBe(true);
		expect(isTest("src/__tests__/refunds.ts")).toBe(true);
		expect(isTest("src/refunds.test.ts")).toBe(true);
		expect(isTest("src/refunds.spec.js")).toBe(true);
		expect(isTest("pkg/refunds_test.go")).toBe(true);
		expect(isTest("tests/test_refunds.py")).toBe(true);
		expect(isTest("src/main/java/RefundsTest.java")).toBe(true);
		expect(isTest("src/refunds.ts")).toBe(false);
		expect(isTest("src/testing.ts")).toBe(false);
	});
});

describe("the other kinds of file", () => {
	it("reads source by its extension, the README at the root whatever its case, docs and CI", () => {
		expect(isSource("src/main.rs")).toBe(true);
		expect(isSource("README.md")).toBe(false);
		expect(isReadme("README.md")).toBe(true);
		expect(isReadme("readme.rst")).toBe(true);
		expect(isReadme("README")).toBe(true);
		expect(isReadme("docs/README.md")).toBe(false);
		expect(isDocs("docs/setup.txt")).toBe(true);
		expect(isDocs("CONTRIBUTING.md")).toBe(true);
		expect(isDocs("README.md")).toBe(false);
		expect(isCi(".github/workflows/test.yml")).toBe(true);
		expect(isCi(".gitlab-ci.yml")).toBe(true);
		expect(isCi(".github/dependabot.yml")).toBe(false);
	});
});

describe("summarizeTree", () => {
	it("counts their own files: source, tests, docs, and the CI's paths", () => {
		const files = tree([
			"README.md",
			"package.json",
			"pnpm-lock.yaml",
			"node_modules/zod/index.js",
			"src/index.ts",
			"src/api/refunds.ts",
			"src/api/refunds.test.ts",
			"docs/architecture.md",
			".github/workflows/test.yml",
		]);

		expect(summarizeTree(files, false)).toEqual({
			files: 7,
			sourceFiles: 2,
			testFiles: 1,
			docsFiles: 1,
			ci: [".github/workflows/test.yml"],
			secrets: [],
			dependencyUpdates: false,
			securityPolicy: false,
			truncated: false,
		});
	});

	it("finds what bears on its security: secrets committed, a dependency bot, a policy", () => {
		const read = summarizeTree(
			tree([".env", ".env.example", "certs/server.pem", ".github/dependabot.yml", "SECURITY.md"]),
			false,
		);

		expect(read).toMatchObject({
			secrets: [".env", "certs/server.pem"],
			dependencyUpdates: true,
			securityPolicy: true,
		});
		expect(summarizeTree(tree(["renovate.json"]), false).dependencyUpdates).toBe(true);
		expect(summarizeTree(tree([".github/SECURITY.md"]), false).securityPolicy).toBe(true);
	});
});

describe("isSecret", () => {
	it("reads environment files, private keys and credentials as secrets, never their examples", () => {
		expect(isSecret(".env")).toBe(true);
		expect(isSecret("config/.env.production")).toBe(true);
		expect(isSecret("id_ed25519")).toBe(true);
		expect(isSecret("keys/signing.key")).toBe(true);
		expect(isSecret("gcp/service-account-prod.json")).toBe(true);
		expect(isSecret(".env.example")).toBe(false);
		expect(isSecret(".env.template")).toBe(false);
		expect(isSecret("src/env.ts")).toBe(false);
		expect(isSecret("credentials.ts")).toBe(false);
	});
});

describe("listing", () => {
	it("lists their own files, the shallowest first, at most MAX_TREE_PATHS", () => {
		expect(
			listing(tree(["src/api/refunds.ts", "README.md", "node_modules/a.js", "src/index.ts"])),
		).toEqual(["README.md", "src/index.ts", "src/api/refunds.ts"]);
		const many = tree(Array.from({ length: MAX_TREE_PATHS + 1 }, (_, i) => `src/f${i}.ts`));
		expect(listing(many)).toHaveLength(MAX_TREE_PATHS);
	});
});

describe("choose", () => {
	it("reads the README, and the root manifests in their order of importance", () => {
		const chosen = choose(
			tree(["readme.md", "Dockerfile", "go.mod", "package.json", "web/package.json", "Cargo.toml"]),
		);

		expect(chosen.readme?.path).toBe("readme.md");
		expect(paths(chosen.manifests)).toEqual(
			["package.json", "go.mod", "Cargo.toml"].slice(0, MAX_MANIFESTS),
		);
	});

	it("samples the largest source files, one a folder, leaving out tests and configuration", () => {
		const chosen = choose([
			{ path: "src/api/refunds.ts", bytes: 9_000 },
			{ path: "src/api/charges.ts", bytes: 8_000 },
			{ path: "src/db/ledger.ts", bytes: 6_000 },
			{ path: "src/generated.ts", bytes: MAX_SAMPLE_BYTES + 1 },
			{ path: "src/index.ts", bytes: 500 },
			{ path: "vite.config.ts", bytes: 7_000 },
			{ path: "src/api/refunds.test.ts", bytes: 12_000 },
			{ path: "test/ledger.test.ts", bytes: 4_000 },
			{ path: "README.md", bytes: 20_000 },
		]);

		expect(paths(chosen.sources)).toEqual([
			"src/api/refunds.ts",
			"src/db/ledger.ts",
			"src/index.ts",
		]);
		expect(paths(chosen.tests)).toEqual(["src/api/refunds.test.ts", "test/ledger.test.ts"]);
	});

	it("samples at most MAX_SOURCE_SAMPLES and MAX_TEST_SAMPLES", () => {
		const folders = Array.from(
			{ length: MAX_SOURCE_SAMPLES + MAX_TEST_SAMPLES + 2 },
			(_, i) => `m${i}`,
		);
		const chosen = choose(
			tree(folders.flatMap((folder) => [`${folder}/a.ts`, `${folder}/a.test.ts`])),
		);

		expect(chosen.sources).toHaveLength(MAX_SOURCE_SAMPLES);
		expect(chosen.tests).toHaveLength(MAX_TEST_SAMPLES);
	});

	it("chooses nothing from a tree with no README, manifest or code", () => {
		expect(choose(tree(["logo.png", "notes.txt"]))).toEqual({
			readme: null,
			manifests: [],
			sources: [],
			tests: [],
		});
	});
});
