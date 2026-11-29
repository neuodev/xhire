"use client";

/**
 * The application to a job, as Linear opens a new issue: a button in the job's navbar opens a
 * dialog, high on the page, holding the CV to send and the salary asked for, its footer sending
 * it.
 *
 *   ╭────────────────────────────────────────────╮
 *   │ (Backend engineer) › Apply              ×  │
 *   │ The CV to send                             │
 *   │ ◉ ▤ cv-galal-2026.pdf                      │  ← picked: raised, ringed
 *   │     80 kB · Added Oct 14, 2026             │
 *   │ ┌╌╌╌╌╌╌╌ Drop a CV here, or pick one ╌╌╌╌╌┐│
 *   │ Expected monthly salary                    │
 *   │ From [20,000]  To [30,000]  EGP            │
 *   │                                    (Apply) │
 *   ╰────────────────────────────────────────────╯
 */

import { type Cv, MAX_MONTHLY_SALARY } from "@xhire/db/schemas";
import { FileText } from "lucide-react";
import { useTranslations } from "next-intl";
import { type SubmitEvent, useState } from "react";

import { useAmount } from "@/components/applications/salary";
import {
	readSalary,
	type SalaryError,
	type SalaryErrors,
	type SalaryForm,
} from "@/components/applications/schema";
import { CvDetails, CvDrop, CvLink, pickedProblem } from "@/components/candidates/cv";
import type { ProfileError } from "@/components/candidates/schema";
import { AmountInput } from "@/components/common/amount";
import { Button } from "@/components/common/button";
import { Field } from "@/components/common/field";
import { Modal, ModalActions } from "@/components/common/modal";
import { type ApplyProblem, apply, uploadCv } from "@/server/applications";

/** ApplyDialog's props. */
type Props = {
	/** The job's public code, which the application is for. */
	code: string;
	/** The job's title, the dialog's first crumb. */
	title: string;
	/** The CVs on the candidate's list, newest first. */
	cvs: Cv[];
};

/**
 * "Apply", at the job's navbar's end at its size (sm, 24px), and the dialog it opens: the CV to
 * send, picked from the candidate's list (their newest to start with), or uploaded here, which
 * adds it to their list and picks it; the salary they ask for; then "Apply" in its footer. What was picked and typed stays
 * while the dialog is closed and opened again. Once it goes through, the candidate lands on their
 * application's page (see apply).
 */
export function ApplyDialog({ code, title, cvs: initial }: Props) {
	const t = useTranslations("posting.apply");
	/** Whether the dialog shows. */
	const [open, setOpen] = useState(false);
	/** The CVs to pick from, newest first, one uploaded here added at the top. */
	const [cvs, setCvs] = useState(initial);
	/** The id of the CV picked; null while there is none to pick. */
	const [chosen, setChosen] = useState(firstId(initial));
	/** Why the file dropped or picked can't be a CV, or the upload failed; none while fine. */
	const [uploadProblem, setUploadProblem] = useState<ProfileError | undefined>(undefined);
	/** The salary range as typed, Western digits grouped: { min: "20,000", max: "30,000" }. */
	const [salary, setSalary] = useState<SalaryForm>({ min: "", max: "" });
	/** What is wrong with each end of the range, shown once a submit found it. */
	const [salaryErrors, setSalaryErrors] = useState<SalaryErrors>({});
	/** Why the server refused the application; null until it does. */
	const [problem, setProblem] = useState<ApplyProblem | null>(null);
	/** Whether a CV is on its way up. */
	const [uploading, setUploading] = useState(false);
	/** Whether the application is on its way. */
	const [submitting, setSubmitting] = useState(false);

	/**
	 * Uploads the file picked and picks it. A file already on the list (the same file under the
	 * same name) is picked where it is, rather than added twice.
	 */
	async function upload(file: File | null) {
		/** What is wrong with the file before it is sent, as too large or not a PDF; none when fine. */
		const found = pickedProblem(file);
		setUploadProblem(found);
		if (file === null || found !== undefined) return;
		setUploading(true);
		/** The file, as the upload action reads it: the form's `cv` field. */
		const data = new FormData();
		data.set("cv", file);
		const result = await uploadCv(data);
		setUploading(false);
		if ("problem" in result) return setUploadProblem(result.problem);
		/** The CV at the top, out of any place it already held: [b, a] + a → [a, b]. */
		setCvs((current) => [result.cv, ...current.filter((cv) => cv.id !== result.cv.id)]);
		setChosen(result.cv.id);
	}

	/** After a submit shows errors, every change checks again, so a fixed error goes at once. */
	function changeSalary(next: SalaryForm) {
		setSalary(next);
		if (salaryErrors.min === undefined && salaryErrors.max === undefined) return;
		setSalaryErrors(errorsOf(next));
	}

	/** Sends the application, once a CV is picked and the salary reads as a range. */
	async function submit(event: SubmitEvent<HTMLFormElement>) {
		event.preventDefault();
		if (chosen === null) return;
		/**
		 * The range as numbers, or what is wrong with it:
		 *   { min: "20,000", max: "30,000" } → { min: 20000, max: 30000 }
		 */
		const read = readSalary(salary);
		if ("errors" in read) return setSalaryErrors(read.errors);
		setSalaryErrors({});
		setSubmitting(true);
		setProblem(await apply({ code, cvId: chosen, salary: read.salary }));
		setSubmitting(false);
	}

	return (
		<>
			<Button size="sm" track="open-apply" onClick={() => setOpen(true)}>
				{t("submit")}
			</Button>
			<Modal
				open={open}
				onOpenChange={setOpen}
				crumbs={[title, t("submit")]}
				onSubmit={submit}
				busy={uploading || submitting}
				footer={
					<ModalActions
						label={t("submit")}
						track="apply"
						busy={submitting}
						disabled={chosen === null}
						onCancel={() => setOpen(false)}
					/>
				}
			>
				<div className="flex flex-col gap-5">
					<fieldset className="flex flex-col gap-1">
						<legend className="mb-2 text-label-sm text-ink">{t("pickCv")}</legend>
						{cvs.map((cv) => (
							<CvChoice
								key={cv.id}
								cv={cv}
								chosen={cv.id === chosen}
								onChoose={() => setChosen(cv.id)}
							/>
						))}
					</fieldset>
					<CvDrop file={null} problem={uploadProblem} onPick={upload} disabled={uploading} />
					<SalaryFields value={salary} errors={salaryErrors} onChange={changeSalary} />
					<Problem problem={problem} />
				</div>
			</Modal>
		</>
	);
}

/** What is still wrong with the salary typed, if anything. */
function errorsOf(salary: SalaryForm): SalaryErrors {
	const read = readSalary(salary);
	if ("errors" in read) return read.errors;
	return {};
}

/** SalaryFields' props. */
type SalaryProps = {
	/** The range as typed. */
	value: SalaryForm;
	/** What is wrong with each end, once a submit found it. */
	errors: SalaryErrors;
	/** Told the range as it is typed. */
	onChange(value: SalaryForm): void;
};

/**
 * From, To and the currency on one row, even on a phone, in the page's direction (Arabic reads
 * "من … إلى … ج.م"); then any errors.
 */
function SalaryFields({ value, errors, onChange }: SalaryProps) {
	const t = useTranslations("posting.apply.salary");
	return (
		<fieldset className="flex flex-col gap-2">
			<legend className="mb-1 text-label-sm text-ink">{t("label")}</legend>
			<p className="text-body-sm text-mute">{t("hint")}</p>
			<div className="grid max-w-sm grid-cols-[1fr_1fr_auto] items-end gap-3">
				<Amount
					end="min"
					value={value.min}
					error={errors.min}
					onChange={(min) => onChange({ ...value, min })}
				/>
				<Amount
					end="max"
					value={value.max}
					error={errors.max}
					onChange={(max) => onChange({ ...value, max })}
				/>
				<span className="flex h-9 items-center text-body-md text-mute">{t("currency")}</span>
			</div>
			<SalaryMessages errors={errors} />
		</fieldset>
	);
}

/** Amount's props. */
type AmountProps = {
	/** Which end of the range it is: From (`min`) or To (`max`). */
	end: "min" | "max";
	/** The amount as typed, grouped: "20,000". */
	value: string;
	/** What is wrong with it; none while fine. */
	error: SalaryError | undefined;
	/** Told the amount as it is typed. */
	onChange(value: string): void;
};

/** One end of the range, grouped as it is typed (see AmountInput). */
function Amount({ end, value, error, onChange }: AmountProps) {
	const t = useTranslations("posting.apply.salary");
	return (
		<Field id={`salary-${end}`} label={t(`${end}.label`)}>
			<AmountInput
				id={`salary-${end}`}
				autoComplete="off"
				value={value}
				onChange={onChange}
				placeholder={t(`${end}.placeholder`)}
				aria-invalid={error !== undefined}
				aria-describedby={describedBy(error)}
			/>
		</Field>
	);
}

/** The id of the message describing the input's error, if any. */
function describedBy(error: SalaryError | undefined): string | undefined {
	if (error === undefined) return undefined;
	return messageId(error);
}

/** The id of an error's message, which the inputs it is about point to: "salary-error-order". */
function messageId(error: SalaryError): string {
	return `salary-error-${error}`;
}

/** Each error once: two empty inputs show one "Enter both amounts.". */
function SalaryMessages({
	errors,
}: {
	/** What is wrong with each end of the range. */
	errors: SalaryErrors;
}) {
	/** Each end's error, once: { min: "required", max: "required" } → ["required"]. */
	const shown = [...new Set([errors.min, errors.max])].filter((error) => error !== undefined);
	return shown.map((error) => <SalaryMessage key={error} error={error} />);
}

/** One error with the salary, in red, the highest amount allowed in it where it says one. */
function SalaryMessage({
	error,
}: {
	/** What is wrong with the salary. */
	error: SalaryError;
}) {
	const t = useTranslations("posting.apply.salary.errors");
	/** Formats the highest amount in Western digits: 1000000 → "1,000,000". */
	const amount = useAmount();
	return (
		<p id={messageId(error)} role="alert" className="text-body-sm text-error">
			{t(error, { max: amount(MAX_MONTHLY_SALARY) })}
		</p>
	);
}

/** The id of the CV picked to start with: the newest, or none for an empty list. */
function firstId(cvs: Cv[]): string | null {
	const newest = cvs.at(0);
	if (newest === undefined) return null;
	return newest.id;
}

/**
 * One CV to send, as a row of Linear's: a radio button, its name, size and when it was added. The
 * whole row picks it; hovered it fills, and the picked one is raised and ringed as a select is
 * (DESIGN.md's 8px row). Its name also opens the PDF over the page.
 */
function CvChoice({
	cv,
	chosen,
	onChoose,
}: {
	/** The CV the row offers. */
	cv: Cv;
	/** Whether it is the one picked. */
	chosen: boolean;
	/** Picks it. */
	onChoose(): void;
}) {
	return (
		<label className="flex cursor-pointer items-center gap-3 rounded-[8px] px-3 py-2 transition-colors hover:bg-ghost-hover has-checked:bg-select has-checked:shadow-select has-focus-visible:outline-2 has-focus-visible:outline-link">
			<input
				type="radio"
				name="cv"
				value={cv.id}
				checked={chosen}
				onChange={onChoose}
				className="accent-accent"
			/>
			<FileText className="size-4 shrink-0 text-mute" aria-hidden />
			<span className="flex min-w-0 flex-1 flex-col">
				<CvLink id={cv.id} name={cv.name} className="self-start text-body-md text-ink" />
				<CvDetails cv={cv} />
			</span>
		</label>
	);
}

/** Why the application did not go through, if it did not. */
function Problem({
	problem,
}: {
	/** Why the server refused it; null until it does. */
	problem: ApplyProblem | null;
}) {
	const t = useTranslations("posting.apply.errors");
	if (problem === null) return null;
	return (
		<p role="alert" className="text-body-sm text-error">
			{t(problem)}
		</p>
	);
}
