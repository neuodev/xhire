import { readFileSync } from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

/** The image files a component imports, which Next hands it as StaticImageData. */
const IMAGE_FILE = /\.(svg|png|jpe?g|webp)$/;

/**
 * An .svg's size, from its own `width` and `height`, which next/image needs to draw it; other
 * images carry no size here, as no test draws one through next/image.
 *   drawings/open.svg, width="77" height="88" → { width: 77, height: 88 }
 *   bars/easy.png → {}
 */
function sizeOf(id: string): { width?: number; height?: number } {
	if (!id.endsWith(".svg")) return {};
	const svg = readFileSync(id, "utf8");
	const size = (name: string) => Number(svg.match(new RegExp(`${name}="(\\d+)"`))?.at(1));
	return { width: size("width"), height: size("height") };
}

/**
 * An image import as Next makes it, StaticImageData's `{ src }` with an .svg's size, rather than
 * the URL string Vite makes it, so a component reads `image.src` and next/image draws it in tests
 * as in the app; `src` is the file's path from web's root:
 *   import easy from "@/components/common/bars/easy.svg"
 *   → { src: "/src/components/common/bars/easy.svg", width: 24, height: 16 }
 */
function importImagesAsNext(): Plugin {
	return {
		name: "import-images-as-next",
		enforce: "pre",
		load(id) {
			if (!IMAGE_FILE.test(id)) return null;
			const src = `/${path.relative(import.meta.dirname, id)}`;
			return `export default ${JSON.stringify({ src, ...sizeOf(id) })};`;
		},
	};
}

/**
 * web's unit tests, in Node: the code that runs without Cloudflare's bindings (the blog's MDX,
 * how Micropub requests are read and answered, how code is highlighted, and how a submitted
 * repository is checked), and hooks, rendered with Testing Library in jsdom, which such a file
 * asks for in its first line (`// @vitest-environment jsdom`). The MCP tools run here too,
 * through a real MCP server (test/mcp.ts), on D1 played by SQLite in memory (test/db.ts), with
 * `cloudflare:workers` and Clerk faked. Pages, actions and anything else needing the bindings are
 * not tested here.
 */
export default defineConfig({
	plugins: [importImagesAsNext()],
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
				"src/auth/back.ts",
				"src/auth/device.ts",
				"src/browser/**/*.ts",
				"src/blog/**/*.{ts,tsx}",
				"src/deployment/**/*.ts",
				"src/micropub/**/*.ts",
				"src/mcp/organizations.ts",
				"src/mcp/tool.ts",
				"src/mcp/tools/applicants.ts",
				"src/oauth/**/*.ts",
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
				"src/server/files.ts",
				"src/server/range.ts",
				"src/server/repository.ts",
				"src/server/voice.ts",
				"src/server/workers.ts",
				"src/components/call/autosave.ts",
				"src/components/call/digesting.ts",
				"src/components/call/orb.ts",
				"src/hooks/send.ts",
				"src/components/call/signal.ts",
				"src/components/call/steps.ts",
				"src/components/applicants/application/address.ts",
				"src/components/applicants/application/analysis.tsx",
				"src/components/applicants/application/answers.tsx",
				"src/components/applicants/application/assessment.tsx",
				"src/components/applicants/application/flags.tsx",
				"src/components/applicants/application/interview.tsx",
				"src/components/applicants/application/lines.tsx",
				"src/components/applicants/application/open.tsx",
				"src/components/applicants/application/overview.tsx",
				"src/components/applicants/application/pager.tsx",
				"src/components/applicants/application/panel.tsx",
				"src/components/applicants/application/player.tsx",
				"src/components/applicants/application/screening.tsx",
				"src/components/applicants/application/skeleton.tsx",
				"src/components/applicants/application/solutions.tsx",
				"src/components/applicants/application/submission.tsx",
				"src/components/applicants/application/technical.tsx",
				"src/components/call/repository/workspace.ts",
				"src/components/applicants/display.ts",
				"src/components/applicants/query.ts",
				"src/components/applications/query.ts",
				"src/components/common/query.ts",
				"src/components/auth/errors.ts",
				"src/components/auth/schema.ts",
				"src/components/contact/schema.ts",
				"src/components/invitations/schema.ts",
				"src/components/members/name.ts",
				"src/components/recruiters/schema.ts",
				"src/components/recruiters/tab.ts",
				"src/hooks/now.ts",
				"src/navigation.ts",
				"src/users/photo.ts",
			],
			thresholds: { 100: true },
		},
	},
});
