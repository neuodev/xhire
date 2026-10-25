import { models } from "@xhire/db/worker";

import { requireManagement } from "@/auth/management";
import { QuestionEditor } from "@/components/questions/curated/editor";

/**
 * A new question of ours: the editor, empty, and no draft yet. Its first save with something in it
 * creates the draft and moves the page to its own; leaving before that leaves nothing behind.
 */
export default async function NewQuestionPage() {
	await requireManagement();
	const topics = await models.questions.curated.topics();
	return <QuestionEditor initial={null} usage={{ drafts: 0, published: 0 }} topics={topics} />;
}
