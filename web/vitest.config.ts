import path from "node:path";
import { defineConfig } from "vitest/config";

/**
 * web's unit tests, in Node: the code that runs the same on the server and in the browser (the
 * blog's MDX, for now). Pages, actions and anything needing Cloudflare's bindings are not tested
 * here.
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
			include: ["src/blog/**/*.{ts,tsx}"],
			thresholds: { 100: true },
		},
	},
});
