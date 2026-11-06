import {
	type SimpleIcon,
	siBiome,
	siC,
	siCplusplus,
	siCss,
	siDart,
	siDocker,
	siDotenv,
	siDotnet,
	siElixir,
	siEslint,
	siGit,
	siGnubash,
	siGo,
	siGraphql,
	siHaskell,
	siHtml5,
	siJavascript,
	siJest,
	siJson,
	siKotlin,
	siLua,
	siMarkdown,
	siMdx,
	siNextdotjs,
	siNodedotjs,
	siNpm,
	siOpenjdk,
	siPhp,
	siPnpm,
	siPrettier,
	siPrisma,
	siPython,
	siR,
	siReact,
	siRuby,
	siRust,
	siSass,
	siScala,
	siSvelte,
	siSvg,
	siSwift,
	siTailwindcss,
	siToml,
	siTypescript,
	siVite,
	siVitest,
	siVuedotjs,
	siXml,
	siYaml,
	siYarn,
	siZig,
} from "simple-icons";

import { readExtension } from "@/repository/preview";

/**
 * Each file's icon in the repository's tree, as Zed marks them (components/call/repository/tree.tsx):
 * its language's or tool's own mark, one colour (Simple Icons), for what has one; a plain drawn
 * icon for the kinds that have none (an image, a lock file); a blank page for anything else.
 */

/** The plain icons, for kinds of file no language or tool marks. */
export type PlainIcon =
	| "file"
	| "text"
	| "image"
	| "lock"
	| "database"
	| "archive"
	| "key"
	| "license";

/** A file's icon: a language's or tool's mark, or a plain one. */
export type FileIcon = { kind: "mark"; mark: SimpleIcon } | { kind: "plain"; name: PlainIcon };

/** Files a tool names, by their whole name in lower case, ahead of their extension. */
const NAMES: Record<string, SimpleIcon | PlainIcon> = {
	dockerfile: siDocker,
	".dockerignore": siDocker,
	"docker-compose.yml": siDocker,
	"docker-compose.yaml": siDocker,
	"compose.yml": siDocker,
	"compose.yaml": siDocker,
	".gitignore": siGit,
	".gitattributes": siGit,
	".gitmodules": siGit,
	"package.json": siNpm,
	"package-lock.json": siNpm,
	".npmrc": siNpm,
	"pnpm-lock.yaml": siPnpm,
	"pnpm-workspace.yaml": siPnpm,
	"yarn.lock": siYarn,
	"tsconfig.json": siTypescript,
	"biome.json": siBiome,
	"biome.jsonc": siBiome,
	".nvmrc": siNodedotjs,
	".node-version": siNodedotjs,
	license: "license",
	"license.md": "license",
	"license.txt": "license",
};

/** Files a tool names by how their name starts, whatever follows: vite.config.ts, .env.local. */
const PREFIXES: [prefix: string, icon: SimpleIcon][] = [
	[".env", siDotenv],
	["vite.config.", siVite],
	["vitest.config.", siVitest],
	["next.config.", siNextdotjs],
	["tailwind.config.", siTailwindcss],
	["eslint.config.", siEslint],
	[".eslintrc", siEslint],
	[".prettierrc", siPrettier],
	["jest.config.", siJest],
];

/** Every other file, by its extension. */
const EXTENSIONS: Record<string, SimpleIcon | PlainIcon> = {
	ts: siTypescript,
	mts: siTypescript,
	cts: siTypescript,
	tsx: siReact,
	jsx: siReact,
	js: siJavascript,
	mjs: siJavascript,
	cjs: siJavascript,
	json: siJson,
	jsonc: siJson,
	md: siMarkdown,
	markdown: siMarkdown,
	mdx: siMdx,
	py: siPython,
	go: siGo,
	rs: siRust,
	rb: siRuby,
	java: siOpenjdk,
	kt: siKotlin,
	kts: siKotlin,
	swift: siSwift,
	c: siC,
	h: siC,
	cpp: siCplusplus,
	cc: siCplusplus,
	cxx: siCplusplus,
	hpp: siCplusplus,
	cs: siDotnet,
	php: siPhp,
	html: siHtml5,
	htm: siHtml5,
	css: siCss,
	scss: siSass,
	sass: siSass,
	yaml: siYaml,
	yml: siYaml,
	toml: siToml,
	sh: siGnubash,
	bash: siGnubash,
	zsh: siGnubash,
	svg: siSvg,
	vue: siVuedotjs,
	svelte: siSvelte,
	graphql: siGraphql,
	gql: siGraphql,
	prisma: siPrisma,
	xml: siXml,
	dart: siDart,
	lua: siLua,
	scala: siScala,
	ex: siElixir,
	exs: siElixir,
	hs: siHaskell,
	zig: siZig,
	r: siR,
	sql: "database",
	png: "image",
	jpg: "image",
	jpeg: "image",
	gif: "image",
	webp: "image",
	avif: "image",
	ico: "image",
	bmp: "image",
	lock: "lock",
	txt: "text",
	log: "text",
	zip: "archive",
	tar: "archive",
	gz: "archive",
	tgz: "archive",
	pem: "key",
	key: "key",
	crt: "key",
};

/**
 * The icon of the file at `path`: by its whole name, then how its name starts, then its extension;
 * a blank page for none of them:
 *   web/Dockerfile        → Docker's mark (its name)
 *   .env.example          → .ENV's mark (how its name starts)
 *   src/button.tsx        → React's mark (its extension)
 *   public/logo.png       → the plain image icon
 *   Makefile              → the plain blank page
 */
export function fileIcon(path: string): FileIcon {
	const name = path.slice(path.lastIndexOf("/") + 1).toLowerCase();
	const named = NAMES[name];
	if (named !== undefined) return toIcon(named);
	const prefixed = PREFIXES.find(([prefix]) => name.startsWith(prefix));
	if (prefixed !== undefined) {
		const [, icon] = prefixed;
		return toIcon(icon);
	}
	const extended = EXTENSIONS[readExtension(path)];
	if (extended !== undefined) return toIcon(extended);
	return { kind: "plain", name: "file" };
}

/** A table's entry as an icon: a plain icon's name, or a mark. */
function toIcon(entry: SimpleIcon | PlainIcon): FileIcon {
	if (typeof entry === "string") return { kind: "plain", name: entry };
	return { kind: "mark", mark: entry };
}
