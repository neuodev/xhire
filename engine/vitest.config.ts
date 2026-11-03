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
		// Starting the test server (downloaded on the first run) and bundling the workflows
		// take longer than Vitest's defaults.
		hookTimeout: 120_000,
		testTimeout: 60_000,
	},
});
