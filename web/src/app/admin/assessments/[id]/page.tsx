import { AssessmentIdSchema } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { notFound } from "next/navigation";

import { requireManagement } from "@/auth/management";
import { AssessmentEditor } from "@/components/assessments/curated/editor";

/**
 * A curated assessment in its editor, with the jobs using it; a 404 for none, a custom one, or an
 * id that is not one.
 *   /admin/assessments/3f9a… → the editor;  /admin/assessments/rate-limiter → 404
 */
export default async function AdminAssessmentPage({ params }: { params: Promise<{ id: string }> }) {
	await requireManagement();
	const id = AssessmentIdSchema.safeParse((await params).id);
	if (!id.success) notFound();
	const [assessment, usage] = await Promise.all([
		models.assessments.curated.readCurated(id.data),
		models.assessments.curated.readUsage(id.data),
	]);
	if (assessment === null) notFound();
	return <AssessmentEditor initial={assessment} usage={usage} />;
}
