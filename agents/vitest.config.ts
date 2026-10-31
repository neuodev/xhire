import path from "node:path";
import { defineConfig } from "vitest/config";

/**
 * The agents' tests, in Node, as three projects run one at a time (`vitest run --project unit`),
 * each with its own coverage report under `coverage/<type>`:
 *   unit         fakes any third-party module (LiveKit, Anthropic, ElevenLabs, Speechmatics)
 *   integration  runs our local services for real (LiveKit, D1, r2dev); fakes only paid APIs
 *   e2e          fakes nothing
 * Our own modules always run; none is ever mocked.
 */
export default defineConfig({
	resolve: {
		alias: {
			"@test": path.join(import.meta.dirname, "test"),
			"@": path.join(import.meta.dirname, "src"),
		},
	},
	test: {
		projects: ["unit", "integration", "e2e"].map((type) => ({
			extends: true,
			test: { name: type, include: [`test/${type}/**/*.test.ts`] },
		})),
		coverage: {
			provider: "v8",
			include: ["src/**/*.ts"],
			/** Each type covers every line of the agents on its own; a run fails below 100%. */
			thresholds: { 100: true },
		},
	},
});
