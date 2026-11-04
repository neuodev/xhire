import type { RouteParams } from "@xhire/common";

import { requireRecruiter } from "@/auth/recruiter";
import { questionImage } from "@/server/questions/images";

// An image one of our questions shows, for a recruiter.
export async function GET(
	_request: Request,
	{ params }: { params: Promise<RouteParams<"rQuestionImage">> },
) {
	await requireRecruiter();
	return questionImage(await params);
}
