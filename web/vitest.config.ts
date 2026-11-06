import path from "node:path";
import { defineConfig } from "vitest/config";

/**
 * web's unit tests, in Node: the code that runs without Cloudflare's bindings (the blog's MDX,
 * how Micropub requests are read and answered, how code is highlighted, and how a submitted
 * repository is checked). Pages, actions and anything needing the bindings are not tested here.
 */
export default defineConfig({
	resolve: {
		alias: {
			"@test": path.join(import.meta.dirname, "test"),
			"@": path.join(import.meta.dirname, "src"),
		},
	},
	test: {
		coverage: {
			provider: "v8",
			/** What is tested here is tested whole; the run fails below 100%. */
			include: [
				"src/applications/**/*.ts",
				"src/browser/**/*.ts",
				"src/blog/**/*.{ts,tsx}",
				"src/micropub/**/*.ts",
				"src/editor/code.ts",
				"src/editor/find.ts",
				"src/editor/guides.ts",
				"src/editor/limit.ts",
				"src/editor/mirror.ts",
				"src/editor/modes.ts",
				"src/editor/presence.ts",
				"src/editor/selection.ts",
				"src/editor/shifted.ts",
				"src/editor/stream.ts",
				"src/repository/**/*.ts",
				"src/server/range.ts",
				"src/server/repository.ts",
				"src/components/call/autosave.ts",
				"src/components/call/signal.ts",
				"src/components/applicants/display.ts",
				"src/components/applicants/query.ts",
				"src/components/common/query.ts",
			],
			thresholds: { 100: true },
		},
	},
});
