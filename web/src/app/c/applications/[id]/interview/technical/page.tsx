import { ApplicationIdSchema, interviewProgress, isReviewPending, route } from "@xhire/common";
import {
	type Interview,
	type InterviewCode,
	type QuestionTemplates,
	skillLabel,
} from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { getTranslations } from "next-intl/server";

import { readInterviewReach } from "@/applications/progress";
import { requireApplication } from "@/auth/candidate";
import type { Drafts } from "@/components/call/autosave";
import { Closed } from "@/components/call/closed";
import { Question } from "@/components/call/question";
import { TechnicalCall } from "@/components/call/technical";
import { startingLanguage } from "@/editor/code";
import { connectTechnical, prepareVoiceAgent } from "@/server/calls";
import { saveCode } from "@/server/code";
import { candidateImages } from "@/server/questions/statement";

/** The page's title, as the tab shows it. */
export async function generateMetadata(): Promise<Metadata> {
	const t = await getTranslations("interviews");
	return { title: t("technical") };
}

/**
 * Records the candidate's first view of the interview's page, once the page has been served, as it
 * should not wait on this: it only tells how far they got, and wakes nothing. A write that fails is
 * logged by Next, and the next visit records it again.
 */
async function markOpened(interview: Interview): Promise<void> {
	if (interview.openedAt !== null) return;
	await models.interviews.markOpened({ id: interview.id, openedAt: Date.now() });
}

/**
 * The technical interview: a live video interview with our agent, the candidate's repository first,
 * then the job's question beside their code, held while its invitation is open (server/calls.ts
 * checks again). The repository and its topics show only while the review is still to hold, as the
 * agent decides it (isReviewPending): with no plan, or after a reload once the review is over, it
 * opens on the question. Each language's code comes back as
 * it was saved, or starts from the question's template (draftsOf). Otherwise, why it cannot be held,
 * and the way back to the application.
 */
export default async function TechnicalPage({ params }: { params: Promise<{ id: string }> }) {
	// Not found before anything is read, as reading the interview throws on an id no uuid.
	const parsed = ApplicationIdSchema.safeParse((await params).id);
	if (!parsed.success) notFound();
	const id = parsed.data;
	const [{ application }, interview] = await Promise.all([
		requireApplication(id),
		models.interviews.readByKind({ applicationId: id, kind: "technical" }),
	]);
	const call = readInterviewReach(interview, Date.now(), route("cTechnicalInterview", { id }));
	const back = route("cApplication", { id });
	if (call.standing !== "open") return <Closed kind="technical" call={call} back={back} />;
	// An open call is an invitation, so its interview is there.
	if (interview === null) notFound();
	after(() => markOpened(interview));
	const [question, codes, templates, skills, sections, t] = await Promise.all([
		models.questions.ofApplication(id),
		models.interviews.readCodes(interview.id),
		models.questions.templates(id),
		models.jobs.readSkills(application.job.id),
		models.interviews.readSections(interview.id),
		getTranslations("interviews"),
	]);
	// A job is published only with its question (PUBLISH_FIELDS).
	if (question === null) throw new Error(`The job of application ${id} asks no question`);
	const saved = draftsOf(
		codes,
		templates,
		skills.map((skill) => skillLabel(skill, "en")),
	);
	return (
		<TechnicalCall
			applicationId={id}
			interviewId={interview.id}
			prepare={prepareVoiceAgent.bind(null, id, "technical")}
			connect={connectTechnical.bind(null, id)}
			save={saveCode.bind(null, id)}
			saved={saved}
			question={<Question question={question} applicationId={id} />}
			images={candidateImages(question.statement, id)}
			title={t("technical")}
			progress={sections.length === 0 ? null : interviewProgress(sections)}
			review={isReviewPending(sections)}
			back={back}
			userAgent={(await headers()).get("user-agent")}
		/>
	);
}

/**
 * The code the editor opens with: each language as last saved, or, while none is typed, its
 * template; open in the language saved last, else the one the job's skills name first.
 *   saved Python "print(1)" → it, other languages their templates
 *   saved C++, empty → C++'s template, open in C++;  none, skills ["Go"] → open in Go
 */
function draftsOf(codes: InterviewCode[], templates: QuestionTemplates, skills: string[]): Drafts {
	const typed = codes.filter((saved) => saved.code.trim() !== "");
	return {
		language: codes.at(0)?.language ?? startingLanguage(skills),
		code: {
			...templates,
			...Object.fromEntries(typed.map((saved) => [saved.language, saved.code])),
		},
	};
}
