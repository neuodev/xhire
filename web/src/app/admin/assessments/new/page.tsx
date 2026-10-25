import { requireManagement } from "@/auth/management";
import { AssessmentEditor } from "@/components/assessments/curated/editor";

/**
 * A new curated assessment: the editor, empty, and no draft yet. Its first save with something in
 * it creates the draft and moves the page to its own; leaving before that leaves nothing behind.
 */
export default async function NewAssessmentPage() {
	await requireManagement();
	return <AssessmentEditor initial={null} usage={{ drafts: 0, published: 0 }} />;
}
