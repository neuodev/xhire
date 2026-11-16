import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
	resolve: {
		alias: { "@": path.join(import.meta.dirname, "src") },
	},
	test: {
		include: ["test/**/*.test.ts"],
		coverage: {
			provider: "v8",
			// The libraries the commands run on; the commands themselves are run, not unit tested.
			include: [
				"src/lib/archive.ts",
				"src/lib/buckets.ts",
				"src/lib/env.ts",
				"src/lib/images.ts",
				"src/lib/prune.ts",
				"src/lib/pull.ts",
				"src/lib/resolve.ts",
				"src/lib/settings.ts",
				"src/leetcode/markdown.ts",
			],
			/** Every line is tested; the run fails below 100%. */
			thresholds: { 100: true },
		},
	},
});
