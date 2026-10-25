import "server-only";

import type { Question } from "@xhire/db/worker";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";

import { DEFAULT_LANGUAGE, LANGUAGE_COOKIE } from "@/components/questions/languages";

/** A question as its step shows it; its solution comes on its own, in one language. */
export type QuestionView = Omit<Question, "solution">;

/** The question as its step shows it; not found for none. */
export function viewOf(question: Question | null): QuestionView {
	if (question === null) notFound();
	const { solution, ...view } = question;
	return view;
}

/** The language the recruiter last picked for a solution, else the one solutions open in. */
export async function solutionLanguage(): Promise<string> {
	return (await cookies()).get(LANGUAGE_COOKIE)?.value ?? DEFAULT_LANGUAGE;
}
