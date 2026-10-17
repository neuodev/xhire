import path from "node:path";
import { defineConfig } from "vitest/config";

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
			include: ["src/**/*.{ts,tsx}"],
			/** Every email reaches our users, so every line is tested; the run fails below 100%. */
			thresholds: { 100: true },
		},
	},
});
