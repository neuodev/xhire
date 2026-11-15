import type { StorybookConfig } from "@storybook/nextjs-vite";
import { mergeConfig } from "vite";

import { serverActions } from "./actions";

/**
 * What other tools write under web/, which Storybook never reads: the dev server's build and the
 * local bindings' state. Watching them as `pnpm web dev` rewrites them runs out of the system's
 * file watchers (ENOSPC).
 */
const BUILD_OUTPUT = [
	"**/.next/**",
	"**/.open-next/**",
	"**/.wrangler/**",
	"**/.turbo/**",
	"**/coverage/**",
	"**/storybook-static/**",
];

/**
 * Storybook for web's components, to look at one in each of its states without running the app
 * (`pnpm web storybook`). A story sits beside its component: components/call/agent.stories.tsx.
 * The framework reads next.config.ts, tsconfig.json's paths and postcss.config.mjs, so a story
 * builds as the app does. Server actions load as stubs, as Next serves them to the browser
 * (actions.ts). Watching for changes, it skips BUILD_OUTPUT. Nothing is sent to Storybook's
 * telemetry.
 */
const config: StorybookConfig = {
	framework: "@storybook/nextjs-vite",
	stories: ["../src/**/*.stories.tsx"],
	core: { disableTelemetry: true },
	viteFinal: (vite) =>
		mergeConfig(
			{ ...vite, plugins: [serverActions(), ...(vite.plugins ?? [])] },
			{ server: { watch: { ignored: BUILD_OUTPUT } } },
		),
};

export default config;
