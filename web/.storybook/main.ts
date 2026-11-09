import type { StorybookConfig } from "@storybook/nextjs-vite";

/**
 * Storybook for web's components, to look at one in each of its states without running the app
 * (`pnpm web storybook`). A story sits beside its component: components/call/agent.stories.tsx.
 * The framework reads next.config.ts, tsconfig.json's paths and postcss.config.mjs, so a story
 * builds as the app does. Nothing is sent to Storybook's telemetry.
 */
const config: StorybookConfig = {
	framework: "@storybook/nextjs-vite",
	stories: ["../src/**/*.stories.tsx"],
	core: { disableTelemetry: true },
};

export default config;
