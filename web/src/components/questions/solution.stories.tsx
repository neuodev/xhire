import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { asQuestionId } from "@xhire/common";

import type { Solution } from "@/components/questions/languages";
import { QuestionSolution, QuestionSolutionSkeleton } from "@/components/questions/solution";

/**
 * A technical question's solution under its statement: in one language; in several, picked in
 * its header (another language is read from the server, which Storybook has none of, so it says
 * it could not load); with its math set; while its page loads; a question with no solution, which
 * shows nothing; and a solution that could not be read. Languages and themes come from the
 * toolbar.
 */
const meta = {
	title: "Questions/Solution",
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="min-h-dvh bg-panel p-6">
				<div className="mx-auto max-w-3xl">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of the solution. */
type Story = StoryObj<typeof meta>;

/** The question the solution answers. */
const QUESTION = asQuestionId("3a4b5c6d-7e8f-4a9b-8c0d-1e2f3a4b5c6d");

/** The solution's approach, in words and math as LeetCode writes it ($$…$$), before its code. */
const APPROACH = `Keep each value's index in a hash map as you walk the array once. For each $$x$$, the
pair you need is $$t - x$$: if it is already in the map, you have the answer.

This runs in $$O(n)$$ time and $$O(n)$$ space, against $$O(n^2)$$ for trying every pair.`;

/** The solution in Python alone. */
const PYTHON_ONLY: Solution = {
	markdown: `${APPROACH}

\`\`\`python
def two_sum(nums: list[int], target: int) -> list[int]:
    seen: dict[int, int] = {}
    for i, x in enumerate(nums):
        if target - x in seen:
            return [seen[target - x], i]
        seen[x] = i
    return []
\`\`\``,
	language: "python",
	languages: ["python"],
};

/** The solution in Python, also written in TypeScript and Go, shown in Python. */
const SEVERAL: Solution = { ...PYTHON_ONLY, languages: ["python", "typescript", "go"] };

/** In one language: no picker in its header. */
export const OneLanguage: Story = {
	render: () => <QuestionSolution questionId={QUESTION} language="python" initial={PYTHON_ONLY} />,
};

/** In several, picked in its header; picking another fails to load here. */
export const SeveralLanguages: Story = {
	render: () => <QuestionSolution questionId={QUESTION} language="python" initial={SEVERAL} />,
};

/** A question with no solution: nothing at all. */
export const NoSolution: Story = {
	render: () => <QuestionSolution questionId={QUESTION} language="python" initial={null} />,
};

/** Read from the server, which cannot be reached here: why it is not shown. */
export const Failed: Story = {
	render: () => <QuestionSolution questionId={QUESTION} language="python" />,
};

/** While its page loads: its heading over its lines. */
export const Loading: Story = { render: () => <QuestionSolutionSkeleton /> };
