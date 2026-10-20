import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
	resolve: {
		alias: { "@": path.join(import.meta.dirname, "src") },
	},
	test: {
		coverage: {
			provider: "v8",
			// The libraries the vault's pull runs on; the commands themselves (src/*.ts) are run, not
			// unit tested.
			include: ["src/lib/env.ts", "src/lib/pull.ts", "src/lib/resolve.ts"],
			/** Every line is tested; the run fails below 100%. */
			thresholds: { 100: true },
		},
	},
});
