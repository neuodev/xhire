import type { RouteParams } from "@xhire/common";
import { models } from "@xhire/db/worker";

import { requireApplication } from "@/auth/candidate";
import { notFound } from "@/server/cvs";
import { questionImage } from "@/server/questions/images";
import { statementImage } from "@/server/questions/statement";

// An image in the statement of the question the candidate's job asks, for them alone.
export async function GET(
	_request: Request,
	{ params }: { params: Promise<RouteParams<"cQuestionImage">> },
) {
	const path = await params;
	const { application } = await requireApplication(path.id);
	const question = await models.questions.ofApplication(application.id);
	if (question === null) return notFound();
	const image = statementImage(question.statement, path.file);
	if (image === null) return notFound();
	return questionImage(image);
}
