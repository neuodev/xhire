import path from "node:path";
import { defineConfig } from "vitest/config";

/** How long a test or hook against real services may take, in ms: 4 minutes. */
const SERVICE_TIMEOUT_MS = 240_000;

/**
 * The agents' tests, in Node, as three projects run one at a time (`vitest run --project unit`),
 * each with its own coverage report under `coverage/<type>`: unit, integration and e2e. Our own
 * modules always run, none ever mocked; any third-party module may be faked.
 */
export default defineConfig({
	resolve: {
		alias: {
			"@test": path.join(import.meta.dirname, "test"),
			"@": path.join(import.meta.dirname, "src"),
		},
	},
	test: {
		projects: [
			{
				extends: true,
				test: {
					name: "unit",
					include: ["test/unit/**/*.test.ts"],
					setupFiles: ["test/unit/environment.ts"],
				},
			},
			...["integration", "e2e"].map((type) => ({
				extends: true as const,
				test: {
					name: type,
					include: [`test/${type}/**/*.test.ts`],
					/** Real services answer slower than fakes: a cold Egress takes up to 2 minutes. */
					testTimeout: SERVICE_TIMEOUT_MS,
					hookTimeout: SERVICE_TIMEOUT_MS,
				},
			})),
		],
		setupFiles: ["test/logger.ts"],
		/** Every test starts from the real environment and globals, and fresh mocks. */
		unstubEnvs: true,
		unstubGlobals: true,
		restoreMocks: true,
		clearMocks: true,
		coverage: {
			provider: "v8",
			include: ["src/**/*.ts"],
			/** Each type covers every line of the agents on its own; a run fails below 100%. */
			thresholds: { 100: true },
		},
	},
});
