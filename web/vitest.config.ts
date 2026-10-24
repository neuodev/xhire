import path from "node:path";
import { defineConfig } from "vitest/config";

/**
 * web's unit tests, in Node: the code that runs without Cloudflare's bindings (the blog's MDX,
 * and how Micropub requests are read and answered). Pages, actions and anything needing the
 * bindings are not tested here.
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
			include: ["src/blog/**/*.{ts,tsx}", "src/micropub/**/*.ts"],
			thresholds: { 100: true },
		},
	},
});
