import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import type { RepositoryFile, RepositoryHighlight } from "@xhire/common";
import { CodeXml, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Pane } from "@/components/call/pane";
import { RepositoryViewer } from "@/components/call/repository/viewer";
import { Button } from "@/components/common/button";
import { loadModes, readNeededModes } from "@/editor/modes";

/**
 * The file on screen in the repository's code pane, read-only, as the technical interview and the
 * recruiter's assessment show it: a TypeScript file coloured, the same with lines the interviewer
 * highlights, a README, a file long enough to scroll, an image drawn from its bytes, a binary file
 * and one too large to show by their names and sizes, and no file open. The find bar opens from
 * the pane's header, as on the call. The colourings the files need are fetched before a story
 * draws, as the page fetches them before its lobby shows. Languages and themes come from the
 * toolbar.
 */
const meta = {
	title: "Call/Repository/Viewer",
	decorators: [
		(Story) => (
			<div className="flex h-dvh p-6">
				<Story />
			</div>
		),
	],
	loaders: [
		async () => {
			await loadModes(readNeededModes({ files: [LIMITER, README, LONG], language: null }));
		},
	],
} satisfies Meta;

export default meta;

/** A story of the viewer. */
type Story = StoryObj<typeof meta>;

/** Writes a file's text as UTF-8 bytes. */
const encoder = new TextEncoder();

/** A file of the repository, its text as the tarball's bytes. */
function fileOf(path: string, text: string): RepositoryFile {
	return { path, bytes: encoder.encode(text) };
}

/** The candidate's rate limiter. */
const LIMITER = fileOf(
	"src/limiter.ts",
	[
		"/** A token bucket per client, refilled every second. */",
		"export class Limiter {",
		"\tprivate tokens = new Map<string, number>();",
		"",
		"\tconstructor(private readonly capacity: number) {}",
		"",
		"\t/** Takes a token for `client`; false once its bucket is empty. */",
		"\ttake(client: string): boolean {",
		"\t\tconst left = this.tokens.get(client) ?? this.capacity;",
		"\t\tif (left === 0) return false;",
		"\t\tthis.tokens.set(client, left - 1);",
		"\t\treturn true;",
		"\t}",
		"",
		"\t/** Fills every bucket back up. */",
		"\trefill(): void {",
		"\t\tthis.tokens.clear();",
		"\t}",
		"}",
		"",
	].join("\n"),
);

/** The repository's README. */
const README = fileOf(
	"README.md",
	[
		"# Rate limiter",
		"",
		"A token bucket per client, refilled every second.",
		"",
		"## Running it",
		"",
		"```sh",
		"pnpm install",
		"pnpm test",
		"```",
		"",
		"Written by Galal Ahmed.",
		"",
	].join("\n"),
);

/** How many functions the long file holds: 60, about 300 lines, past any pane's height. */
const LONG_FUNCTIONS = 60;

/** A generated file long enough to scroll, its lines numbered past three digits' width. */
const LONG = fileOf(
	"src/generated/routes.ts",
	Array.from(
		{ length: LONG_FUNCTIONS },
		(_, index) =>
			`export function route${index + 1}(id: string): string {\n\treturn \`/api/v1/resources/${index + 1}/\${id}\`;\n}\n`,
	).join("\n"),
);

/** The repository's logo, an SVG the viewer draws as an image. */
const LOGO = fileOf(
	"assets/logo.svg",
	'<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160"><rect width="160" height="160" rx="32" fill="#5e6ad2"/><path d="M48 52h64v16H48zm0 40h40v16H48z" fill="#fff"/></svg>',
);

/** A compiled file: a NUL byte in its first bytes marks it binary. */
const BINARY: RepositoryFile = {
	path: "bin/limiter.wasm",
	bytes: Uint8Array.from([0, 97, 115, 109, 1, 0, 0, 0, 1, 7, 1, 96, 2, 127, 127, 1, 127]),
};

/** One byte past the largest file the viewer shows, 5,000,000 bytes: 5,000,001 bytes. */
const TOO_LARGE_BYTES = 5_000_001;

/** A space, as a byte of UTF-8. */
const SPACE = 0x20;

/** A dump too large to show: 5,000,001 spaces. */
const TOO_LARGE: RepositoryFile = {
	path: "data/fixtures.json",
	bytes: new Uint8Array(TOO_LARGE_BYTES).fill(SPACE),
};

/** The lines the interviewer highlights: the bucket's take, lines 8 to 13. */
const TAKE: RepositoryHighlight = { path: "src/limiter.ts", start: 8, end: 13 };

/**
 * The viewer in the code pane, as on the call: the find button in the header opens its find bar,
 * each click once more.
 */
function Viewer({
	file,
	highlight = null,
}: {
	file: RepositoryFile | null;
	highlight?: RepositoryHighlight | null;
}) {
	const t = useTranslations("call.repository");
	const [finds, setFinds] = useState(0);
	return (
		<Pane
			label={t("title")}
			icon={CodeXml}
			className="min-w-0 flex-1"
			actions={<FindInFile find={() => setFinds((last) => last + 1)} />}
		>
			<RepositoryViewer file={file} highlight={highlight} finds={finds} />
		</Pane>
	);
}

/** The code pane's find button, as the call's header has it (call/technical.tsx, FindInFile). */
function FindInFile({ find }: { find: () => void }) {
	const t = useTranslations("call.repository.find");
	return (
		<Button
			variant="ghost"
			size="icon-sm"
			track="repository-find"
			aria-label={t("label")}
			onClick={find}
		>
			<Search className="size-4" aria-hidden />
		</Button>
	);
}

/** A TypeScript file, coloured, left to right in Arabic too. */
export const TextFile: Story = { render: () => <Viewer file={LIMITER} /> };

/** The lines the interviewer highlights, selected with their name beside them and centred. */
export const Highlighted: Story = { render: () => <Viewer file={LIMITER} highlight={TAKE} /> };

/** The README, coloured as Markdown. */
export const MarkdownFile: Story = { render: () => <Viewer file={README} /> };

/** A file longer than the pane, scrolling. */
export const Long: Story = { render: () => <Viewer file={LONG} /> };

/** An image, drawn from its bytes. */
export const ImageFile: Story = { render: () => <Viewer file={LOGO} /> };

/** A binary file: its name and size only. */
export const Binary: Story = { render: () => <Viewer file={BINARY} /> };

/** A file too large to show: its name and size only. */
export const TooLarge: Story = { render: () => <Viewer file={TOO_LARGE} /> };

/** No file open. */
export const NoFile: Story = { render: () => <Viewer file={null} /> };
