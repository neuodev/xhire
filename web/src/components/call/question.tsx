import type { ApplicationId } from "@xhire/common";
import type { AskedQuestion } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";

import { DifficultyBars } from "@/components/common/difficulty";
import { Markdown } from "@/components/common/markdown";
import { candidateStatement } from "@/server/questions/statement";

/**
 * The question the technical interview asks, filling its pane beside the candidate's code: its
 * title, how hard it is, and its statement, scrolling on its own, its images at the candidate's
 * own route (candidateStatement). Never its solution. Our questions are written in English, so the
 * pane reads left to right in Arabic too, its title and bars on the left as the statement is.
 */
export function Question({
	question,
	applicationId,
}: {
	question: AskedQuestion;
	applicationId: ApplicationId;
}) {
	const t = useTranslations("question");
	return (
		<div dir="ltr" className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-5">
			<header className="flex items-center gap-2">
				<h3 className="text-section text-ink">{question.title}</h3>
				<DifficultyBars
					difficulty={question.difficulty}
					label={t(`difficulties.${question.difficulty}`)}
				/>
			</header>
			<Markdown value={candidateStatement(question.statement, applicationId)} />
		</div>
	);
}
