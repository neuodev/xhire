import { readFileSync } from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vitest/config";

/**
 * An .svg imported as Next imports one, its StaticImageData: its path, and its size from its own
 * width and height, so next/image draws it in a test as it does on a page.
 *   drawings/open.svg, width="77" height="88" → { src: "/src/…/open.svg", width: 77, height: 88 }
 */
const svgAsImage: Plugin = {
	name: "svg-as-image",
	enforce: "pre",
	load(id) {
		if (!id.endsWith(".svg")) return null;
		const svg = readFileSync(id, "utf8");
		const size = (name: string) => Number(svg.match(new RegExp(`${name}="(\\d+)"`))?.[1]);
		const src = `/${path.relative(import.meta.dirname, id)}`;
		return `export default ${JSON.stringify({ src, width: size("width"), height: size("height") })};`;
	},
};

/**
 * web's unit tests, in Node: the code that runs without Cloudflare's bindings (the blog's MDX,
 * how Micropub requests are read and answered, how code is highlighted, and how a submitted
 * repository is checked). Pages, actions and anything needing the bindings are not tested here.
 */
export default defineConfig({
	plugins: [svgAsImage],
	resolve: {
		alias: {
			"cloudflare:workers": path.join(import.meta.dirname, "test/cloudflare.ts"),
			"@test": path.join(import.meta.dirname, "test"),
			"@": path.join(import.meta.dirname, "src"),
		},
	},
	test: {
		coverage: {
			provider: "v8",
			/** What is tested here is tested whole; the run fails below 100%. */
			include: [
				"src/applications/**/*.ts",
				"src/browser/**/*.ts",
				"src/blog/**/*.{ts,tsx}",
				"src/micropub/**/*.ts",
				"src/editor/code.ts",
				"src/editor/find.ts",
				"src/editor/guides.ts",
				"src/editor/limit.ts",
				"src/editor/mirror.ts",
				"src/editor/modes.ts",
				"src/editor/presence.ts",
				"src/editor/selection.ts",
				"src/editor/shifted.ts",
				"src/editor/stream.ts",
				"src/repository/**/*.ts",
				"src/server/range.ts",
				"src/server/repository.ts",
				"src/components/call/autosave.ts",
				"src/components/call/signal.ts",
				"src/components/applicants/application/address.ts",
				"src/components/applicants/application/analysis.tsx",
				"src/components/applicants/application/answers.tsx",
				"src/components/applicants/application/assessment.tsx",
				"src/components/applicants/application/flags.tsx",
				"src/components/applicants/application/open.tsx",
				"src/components/applicants/application/overview.tsx",
				"src/components/applicants/application/panel.tsx",
				"src/components/applicants/application/submission.tsx",
				"src/components/call/repository/workspace.ts",
				"src/components/applicants/display.ts",
				"src/components/applicants/query.ts",
				"src/components/common/query.ts",
			],
			thresholds: { 100: true },
		},
	},
});
