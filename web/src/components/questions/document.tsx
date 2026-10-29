"use client";

import { MAX_QUESTION_TITLE_LENGTH } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";

import {
	Document,
	DocumentBody,
	Properties,
	Property,
	PropertyCard,
} from "@/components/common/document";
import { FieldError } from "@/components/common/field";
import { type Editing, headerEditing, LinkedHeader, LinkedTitle } from "@/components/jobs/linked";
import type { DraftQuestion } from "@/components/questions/form";
import type { Solution } from "@/components/questions/languages";
import { QuestionSolution } from "@/components/questions/solution";
import type { QuestionView } from "@/server/questions/view";

/** What each part reads: the question, and its draft's form while it is edited. */
type PartProps = { question: QuestionView; draft: DraftQuestion | undefined };

/**
 * A question as its document (common/document.tsx): its title the heading, its statement under it,
 * then its solution, in `language`; its difficulty and topics beside it. A draft's (`editing`) is
 * edited in place, every change saving itself (see useQuestion); a published job's reads, as
 * candidates already have it. `solution` is the page's, when it has it.
 */
export function QuestionDocument({
	question,
	language,
	solution,
	editing,
}: {
	question: QuestionView;
	language: string;
	solution?: Solution | null;
	editing?: Editing<DraftQuestion>;
}) {
	const draft = editing?.draft;
	return (
		<Document
			header={<LinkedHeader kind="question" editing={headerEditing(question, editing)} />}
			properties={<QuestionProperties question={question} />}
		>
			<LinkedTitle
				kind="question"
				title={question.title}
				form={draft?.form}
				maxLength={MAX_QUESTION_TITLE_LENGTH}
			/>
			<Statement question={question} draft={draft} />
			<QuestionSolution questionId={question.id} language={language} initial={solution} />
		</Document>
	);
}

/** What candidates are asked, under the title: edited on a draft, its images kept. */
function Statement({ question, draft }: PartProps) {
	const t = useTranslations("question");
	if (draft === undefined) return <DocumentBody value={question.statement} />;
	const { form } = draft;
	return (
		<DocumentBody
			value={form.state.statement}
			onChange={(statement) => form.set("statement", statement)}
			label={t("statement")}
			placeholder={t("statementPlaceholder")}
			invalid={form.errors.statement !== undefined}
			notes={<FieldError message={form.errors.statement} />}
			images
		/>
	);
}

/** The question's difficulty and topics, beside its document; topics left out while it has none. */
function QuestionProperties({ question }: { question: QuestionView }) {
	const t = useTranslations("question");
	const shared = useTranslations("document");
	const topics = question.tags.length === 0 ? null : <Topics topics={question.tags} />;
	return (
		<Properties label={t("properties")}>
			<PropertyCard title={shared("properties")}>
				<Property label={t("difficulty")}>{t(`difficulties.${question.difficulty}`)}</Property>
				<Property label={t("topics")}>{topics}</Property>
			</PropertyCard>
		</Properties>
	);
}

/** The topics, in English as engineers name them, wrapping onto as many lines as they take. */
function Topics({ topics }: { topics: string[] }) {
	return (
		<span className="block px-2 py-1.5 text-body-md text-ink">
			<bdi>{topics.join(", ")}</bdi>
		</span>
	);
}
