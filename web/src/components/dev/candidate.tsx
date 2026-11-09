import type { ApplicationId } from "@xhire/common";

import { AdvanceCommand } from "@/components/dev/advance";
import { RewindAssessmentCommand } from "@/components/dev/assessment";
import { SideCommand } from "@/components/dev/side";
import {
	MoveToTechnicalInterviewCommand,
	RewindPostTechnicalInterviewInvitationCommand,
	RewindPreCodingQuestionCommand,
	RewindPreTechnicalEvaluationCommand,
	RewindPreTechnicalPlanCommand,
} from "@/components/dev/technical";
import { UnapplyCommand } from "@/components/dev/unapply";

/**
 * The palette's commands (⌘K) on every candidate's page of one application, beside the inspector's
 * (dev/inspector.tsx): its application page, its assessment, and its interviews' calls, as both
 * its layouts mount them. Switches to the recruiter's account on it (dev/side.tsx), advances it to
 * the next stage (dev/advance.tsx), deletes it as if they never applied (dev/unapply.tsx), rewinds it to
 * its assessment (dev/assessment.tsx), and moves it on to, or rewinds it to, its technical interview,
 * just before its coding question or just before its evaluation (dev/technical.tsx). Each command
 * registers nothing in production.
 */
export function CandidateCommands({ applicationId }: { applicationId: ApplicationId }) {
	return (
		<>
			<SideCommand target={{ side: "candidate", applicationId }} />
			<AdvanceCommand target={{ side: "candidate", applicationId }} />
			<UnapplyCommand applicationId={applicationId} />
			<RewindAssessmentCommand target={{ side: "candidate", applicationId }} />
			<MoveToTechnicalInterviewCommand target={{ side: "candidate", applicationId }} />
			<RewindPreTechnicalPlanCommand target={{ side: "candidate", applicationId }} />
			<RewindPostTechnicalInterviewInvitationCommand applicationId={applicationId} />
			<RewindPreCodingQuestionCommand applicationId={applicationId} />
			<RewindPreTechnicalEvaluationCommand target={{ side: "candidate", applicationId }} />
		</>
	);
}
