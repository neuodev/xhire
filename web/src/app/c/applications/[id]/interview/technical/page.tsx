import { route } from "@xhire/common";
import { type Code, skillLabel } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";

import { requireApplication } from "@/auth/candidate";
import { callProgress } from "@/components/applications/timeline";
import { Closed } from "@/components/call/closed";
import { Question } from "@/components/call/question";
import { TechnicalCall } from "@/components/call/technical";
import { startingLanguage } from "@/editor/code";

export async function generateMetadata(): Promise<Metadata> {
	const t = await getTranslations("interviews");
	return { title: t("technical") };
}

/**
 * The technical interview: a live video interview with our agent, the job's question beside the
 * candidate's code, held while its invitation is open (server/calls.ts checks again). The code
 * comes back as it was saved, or starts from the question's template (startingCode).
 * Otherwise, why it cannot be held, and the way back to the application.
 */
export default async function TechnicalPage({ params }: { params: Promise<{ id: string }> }) {
	const { id } = await params;
	// Not found before anything is read, as reading the interview throws on an id no uuid.
	if (!z.uuid().safeParse(id).success) notFound();
	const [{ application }, interview] = await Promise.all([
		requireApplication(id),
		models.interviews.ofApplication({ applicationId: id, kind: "technical" }),
	]);
	const call = callProgress(interview, Date.now(), route("cTechnicalInterview", { id }));
	const back = route("cApplication", { id });
	if (call.standing !== "open") return <Closed kind="technical" call={call} back={back} />;
	// An open call is an invitation, so its interview is there.
	if (interview === null) notFound();
	const [question, code, skills, t] = await Promise.all([
		models.questions.ofApplication(id),
		models.interviews.code(interview.id),
		models.jobs.skills(application.job.id),
		getTranslations("interviews"),
	]);
	// A job is published only with its question (PUBLISH_FIELDS).
	if (question === null) throw new Error(`The job of application ${id} asks no question`);
	const saved = await startingCode(
		id,
		code,
		skills.map((skill) => skillLabel(skill, "en")),
	);
	return (
		<TechnicalCall
			applicationId={id}
			interviewId={interview.id}
			saved={saved}
			question={<Question question={question} applicationId={id} />}
			title={t("technical")}
			back={back}
			userAgent={(await headers()).get("user-agent")}
		/>
	);
}

/**
 * The code the editor opens with: as last saved, or, while none is typed, the question's template
 * in the saved language, else the one the job's skills name first; empty without a template.
 *   saved "print(1)" → it;  saved C++, empty → C++'s template;  none, skills ["Go"] → Go's
 */
async function startingCode(
	applicationId: string,
	saved: Code | null,
	skills: string[],
): Promise<Code> {
	if (saved !== null && saved.code.trim() !== "")
		return { language: saved.language, code: saved.code };
	const language = saved === null ? startingLanguage(skills) : saved.language;
	const template = await models.questions.template(applicationId, language);
	if (template === null) return { language, code: "" };
	return { language, code: template };
}
