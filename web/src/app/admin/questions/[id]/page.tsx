import { QuestionIdSchema } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { notFound } from "next/navigation";

import { requireManagement } from "@/auth/management";
import { QuestionEditor } from "@/components/questions/curated/editor";

/**
 * One of our questions in its editor, with the jobs using it and every topic of ours; its solution
 * loads on its own, as it scrolls into view. A 404 for none, a company's, or an id that is not one.
 *   /admin/questions/3f9a… → the editor;  /admin/questions/two-sum → 404
 */
export default async function AdminQuestionPage({ params }: { params: Promise<{ id: string }> }) {
	await requireManagement();
	const id = QuestionIdSchema.safeParse((await params).id);
	if (!id.success) notFound();
	const [question, usage, topics] = await Promise.all([
		models.questions.curated.get(id.data),
		models.questions.curated.usage(id.data),
		models.questions.curated.topics(),
	]);
	if (question === null) notFound();
	const { solution, ...initial } = question;
	return <QuestionEditor initial={initial} usage={usage} topics={topics} />;
}
