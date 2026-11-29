import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { CodeBlock } from "@/components/common/code";
import { CARD } from "@/components/common/list";
import { type Language, languageOf, load, tokensOf } from "@/editor/code";

/**
 * A code block read-only: highlighted once its language's grammar is loaded, plain before it is or
 * with no language; lines out of a longer file numbered from where they start; bare, in a card that
 * frames it; a line too long for the block, which scrolls inside it; and raised and lowered
 * characters set as superscripts and subscripts. Its language and copy button show on hover.
 * Themes come from the toolbar; code reads left to right in either language.
 */
const meta = {
	title: "Common/Code",
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="max-w-3xl p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of the block. */
type Story = StoryObj<typeof meta>;

/** A short TypeScript file: a token bucket. */
const CODE = [
	"export class Limiter {",
	"\tprivate tokens = new Map<string, number>();",
	"",
	"\tconstructor(private readonly capacity: number) {}",
	"",
	"\ttake(client: string): boolean {",
	"\t\tconst left = this.tokens.get(client) ?? this.capacity;",
	"\t\tif (left === 0) return false;",
	"\t\tthis.tokens.set(client, left - 1);",
	"\t\treturn true;",
	"\t}",
	"}",
].join("\n");

/** The lines a question asked about, out of the middle of a longer file. */
const EXCERPT = [
	"\ttake(client: string): boolean {",
	"\t\tconst left = this.tokens.get(client) ?? this.capacity;",
	"\t\tif (left === 0) return false;",
].join("\n");

/** Where the excerpt starts in its file. */
const EXCERPT_LINE = 42;

/** A line far wider than the block. */
const LONG_LINE = `const merchants = [${Array.from({ length: 40 }, (_, index) => `"merchant-${index + 1}"`).join(", ")}];`;

/** A question's bounds, with raised and lowered characters: 10⁵ and xᵢ. */
const SHIFTED = "# 1 ≤ n ≤ 10⁵\n# xᵢ ≤ 10⁹\ndef solve(xs):\n    return max(xs)";

/** TypeScript, as the blocks name it. */
function typescript(): Language {
	const language = languageOf("typescript");
	if (language === null) throw new Error("TypeScript is not among the languages");
	return language;
}

/** Python, as the blocks name it. */
function python(): Language {
	const language = languageOf("python");
	if (language === null) throw new Error("Python is not among the languages");
	return language;
}

/** Loads TypeScript's grammar before a story draws, so its tokens are ready. */
async function loadTypescript(): Promise<void> {
	await load(typescript());
}

/** Loads Python's grammar before a story draws, so its tokens are ready. */
async function loadPython(): Promise<void> {
	await load(python());
}

/** TypeScript, highlighted: its grammar loaded before the story draws. */
export const Highlighted: Story = {
	loaders: [loadTypescript],
	render: () => (
		<CodeBlock code={CODE} language={typescript()} lines={tokensOf(CODE, typescript())} />
	),
};

/** Its language named, but its grammar not loaded yet: the code plain. */
export const Plain: Story = {
	render: () => <CodeBlock code={CODE} language={typescript()} lines={null} />,
};

/** No language: plain, with no language in its corner, only the copy button. */
export const NoLanguage: Story = {
	render: () => <CodeBlock code={CODE} language={null} lines={null} />,
};

/** Lines out of a longer file, numbered from line 42. */
export const FromLine: Story = {
	loaders: [loadTypescript],
	render: () => (
		<CodeBlock
			code={EXCERPT}
			language={typescript()}
			lines={tokensOf(EXCERPT, typescript())}
			start={EXCERPT_LINE}
		/>
	),
};

/** Bare, filling a card that frames it, as a question's solution does. */
export const Bare: Story = {
	loaders: [loadTypescript],
	render: () => (
		<div className={CARD}>
			<CodeBlock code={CODE} language={typescript()} lines={tokensOf(CODE, typescript())} bare />
		</div>
	),
};

/** A line too long for the block: it scrolls inside it, the line numbers staying. */
export const LongLine: Story = {
	loaders: [loadTypescript],
	render: () => (
		<CodeBlock code={LONG_LINE} language={typescript()} lines={tokensOf(LONG_LINE, typescript())} />
	),
};

/** Raised and lowered characters, set as superscripts and subscripts, highlighted and plain. */
export const Shifted: Story = {
	loaders: [loadPython],
	render: () => (
		<div className="flex flex-col gap-4">
			<CodeBlock code={SHIFTED} language={python()} lines={tokensOf(SHIFTED, python())} />
			<CodeBlock code={SHIFTED} language={null} lines={null} />
		</div>
	),
};
