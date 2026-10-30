"use client";

import { MAX_CHECK_LENGTH, MAX_CHECKS } from "@xhire/db/schemas";
import { Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react";

import { Button } from "@/components/common/button";
import { Hint } from "@/components/common/hint";
import { textSide } from "@/components/common/saving";
import { Skeleton } from "@/components/common/skeleton";
import { Tooltip } from "@/components/common/tooltip";
import { useGrow } from "@/hooks/grow";

/** The checks read-only, none for an assessment without any; or edited, with their error. */
type RubricProps =
	| { checks: string[] | null; onChange?: undefined }
	| { checks: string[]; onChange(checks: string[]): void; error: string | undefined };

/**
 * What we grade: the checks every submission is graded against, one per line, on a grey well
 * apart from the brief candidates read. Edited when given `onChange`, read otherwise.
 */
export function Rubric(props: RubricProps) {
	if (props.onChange === undefined) return <CheckList checks={props.checks} />;
	return <CheckEditor checks={props.checks} onChange={props.onChange} error={props.error} />;
}

/** The checks, numbered, read-only. */
function CheckList({ checks }: { checks: string[] | null }) {
	const count = checks === null ? 0 : checks.length;
	return (
		<RubricSection>
			<ol data-wide={count >= TWO_DIGITS} className={WELL}>
				<Empty show={checks === null || checks.length === 0} />
				{checks?.map((check, index) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: a check is its place in the list.
					<li key={index} dir={textSide(undefined, check)} className={ROW}>
						<CheckNumber value={index + 1} />
						<span className="py-1.5 text-body-md whitespace-pre-line text-ink">{check}</span>
					</li>
				))}
			</ol>
		</RubricSection>
	);
}

/**
 * The checks, edited in place: Enter starts the next one, Shift+Enter a new line in this one, and
 * a blank one is dropped on save.
 */
function CheckEditor({
	checks,
	onChange,
	error,
}: {
	checks: string[];
	onChange(checks: string[]): void;
	error: string | undefined;
}) {
	const t = useTranslations("assessment.rubric");
	const inputs = useRef<(HTMLTextAreaElement | null)[]>([]);
	/** The check to focus once it is drawn: one just added. */
	const [focus, setFocus] = useState<number | null>(null);

	/** Focuses the check just added, once it is drawn. */
	useEffect(() => {
		if (focus === null) return;
		inputs.current.at(focus)?.focus();
		setFocus(null);
	}, [focus]);

	/**
	 * Adds a blank check at `at`, up to MAX_CHECKS, and focuses it. While one is blank, it focuses
	 * that one instead, so pressing Enter again never piles up blanks.
	 *   ["Returns 429", ""] → insert(1) focuses check 2 and adds none
	 */
	function insert(at: number) {
		const blank = checks.findIndex((check) => check.trim() === "");
		if (blank !== -1) return setFocus(blank);
		if (checks.length >= MAX_CHECKS) return;
		onChange(checks.toSpliced(at, 0, ""));
		setFocus(at);
	}

	return (
		<RubricSection>
			<ol
				data-wide={checks.length >= TWO_DIGITS}
				aria-invalid={error !== undefined}
				className={WELL}
			>
				<Empty show={checks.length === 0} onStart={() => insert(0)} />
				{checks.map((check, index) => (
					<Check
						// biome-ignore lint/suspicious/noArrayIndexKey: a check is its place in the list.
						key={index}
						number={index + 1}
						value={check}
						input={(element) => {
							inputs.current[index] = element;
						}}
						onChange={(value) => onChange(checks.with(index, value))}
						onEnter={() => insert(index + 1)}
						onRemove={() => onChange(checks.toSpliced(index, 1))}
					/>
				))}
			</ol>
			<AddCheck
				show={checks.length < MAX_CHECKS}
				onClick={() => insert(checks.length)}
				label={t("add")}
			/>
			<RubricError message={error} />
		</RubricSection>
	);
}

/** Keys for the checks the rubric's skeleton draws, as many as a short rubric has. */
const CHECK_SKELETONS = ["one", "two", "three"];

/**
 * The rubric while its assessment loads, in its editor's shape: its heading and description, known
 * before anything is read, then its well with a check's line in each row.
 */
export function RubricSkeleton() {
	return (
		<RubricSection>
			<div aria-hidden className={WELL}>
				{CHECK_SKELETONS.map((check) => (
					<div key={check} className="px-1.5 py-2">
						<Skeleton className="h-4 w-4/5" />
					</div>
				))}
			</div>
		</RubricSection>
	);
}

/** The first check numbered in two digits, which widens every row's number column. */
const TWO_DIGITS = 10;

/** The well the checks sit on, apart from the brief; `data-wide` once a number takes two digits. */
const WELL =
	"group/well flex flex-col rounded-md bg-hairline-soft p-1 aria-invalid:outline-1 aria-invalid:outline-error";

/**
 * A check's row: its number in a column as wide as the longest number's digits, so a lone "1"
 * lines up with the well's edge and the + under it, then its text and room for its remove button.
 * It is laid out in the check's own direction; an empty one follows the page. Its text starts on
 * its own side: a list item otherwise aligns as its list does, right in an Arabic page.
 */
const ROW =
	"group grid grid-cols-[1ch_minmax(0,1fr)_2rem] items-start gap-1.5 px-1.5 text-start group-data-[wide=true]/well:grid-cols-[2ch_minmax(0,1fr)_2rem]";

/** The section's heading, its hint saying candidates never see the checks, over its content. */
function RubricSection({ children }: { children: ReactNode }) {
	const t = useTranslations("assessment.rubric");
	return (
		<section className="flex flex-col gap-3">
			<header className="flex items-center gap-1">
				<h2 className="text-label-sm text-ink">{t("title")}</h2>
				<Hint label={t("about")} track="about-rubric">
					{t("hidden")}
				</Hint>
			</header>
			<p className="-mt-1.5 text-body-sm text-mute">{t("description")}</p>
			{children}
		</section>
	);
}

/**
 * One check, written in a box that grows with it on the well's grey, removed by the button at its
 * end, which hovering or writing it shows.
 */
function Check({
	number,
	value,
	input,
	onChange,
	onEnter,
	onRemove,
}: {
	number: number;
	value: string;
	input(element: HTMLTextAreaElement | null): void;
	onChange(value: string): void;
	onEnter(): void;
	onRemove(): void;
}) {
	const t = useTranslations("assessment.rubric");
	const area = useRef<HTMLTextAreaElement | null>(null);
	useGrow(area, value);

	/**
	 * Enter starts the next check; Shift+Enter breaks the line, as does Enter confirming a character
	 * an input method is composing.
	 */
	function keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
		if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
		event.preventDefault();
		onEnter();
	}

	return (
		<li dir={textSide(undefined, value)} className={ROW}>
			<CheckNumber value={number} />
			<textarea
				ref={(element) => {
					area.current = element;
					input(element);
				}}
				rows={1}
				value={value}
				maxLength={MAX_CHECK_LENGTH}
				onChange={(event) => onChange(event.target.value)}
				onKeyDown={keyDown}
				placeholder={t("placeholder")}
				aria-label={t("check", { number })}
				className="resize-none bg-transparent py-1.5 text-body-md text-ink outline-none placeholder:text-faint"
			/>
			<Tooltip content={t("remove", { number })}>
				<Button
					variant="ghost"
					size="icon"
					track="remove-check"
					aria-label={t("remove", { number })}
					onClick={onRemove}
					className="invisible group-focus-within:visible group-hover:visible"
				>
					<X className="size-4" aria-hidden />
				</Button>
			</Tooltip>
		</li>
	);
}

/** A check's number, as the grader's report will cite it. */
function CheckNumber({ value }: { value: number }) {
	return (
		<span className="py-1.5 text-end text-body-md text-mute tabular-nums">{String(value)}</span>
	);
}

/** The line in place of the checks, in grey, where a check's text would start. */
const EMPTY = "p-1.5 text-body-md text-mute";

/** In place of the checks while there are none; given `onStart`, a click there writes the first. */
function Empty({ show, onStart }: { show: boolean; onStart?(): void }) {
	const t = useTranslations("assessment.rubric");
	if (!show) return null;
	if (onStart === undefined) return <li className={EMPTY}>{t("empty")}</li>;
	return (
		<li>
			<button
				type="button"
				data-track="start-checks"
				onClick={onStart}
				className={`${EMPTY} w-full cursor-text text-start`}
			>
				{t("empty")}
			</button>
		</li>
	);
}

/** Adds a check at the end, until there are MAX_CHECKS: a +, named by its tooltip. */
function AddCheck({ show, label, onClick }: { show: boolean; label: string; onClick(): void }) {
	if (!show) return null;
	return (
		<Tooltip content={label}>
			<Button
				variant="ghost"
				size="icon"
				track="add-check"
				aria-label={label}
				onClick={onClick}
				className="self-start"
			>
				<Plus className="size-4" aria-hidden />
			</Button>
		</Tooltip>
	);
}

/** What is wrong with the checks, under them; nothing while they are fine. */
function RubricError({ message }: { message: string | undefined }) {
	if (message === undefined) return null;
	return (
		<p role="alert" className="text-body-sm text-error">
			{message}
		</p>
	);
}
