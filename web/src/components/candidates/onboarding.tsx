"use client";

/**
 * A new candidate's profile, one step to a screen as Linear onboards: who they are, their experience,
 * their work online, then their first CV. Each step is a form of its own: it checks its own fields,
 * saves them to the server on its own, with its button spinning and its fields disabled meanwhile,
 * and shows there whatever the server finds wrong. They start from the first step not saved yet.
 *
 *              About you
 *      Companies see this with …
 *      ━━━━  ────  ────  ────
 *   ╭──────────────────────────────────────╮
 *   │ First name             [Ahmed      ] │
 *   │ ──────────────────────────────────── │
 *   │ Phone number           [010 …      ] │
 *   ╰──────────────────────────────────────╯
 *   (Back)                        (Continue)
 */
import { safe } from "@xhire/common";
import { cx } from "class-variance-authority";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ReactNode, type SubmitEvent, useState } from "react";

import { CvDrop, pickedProblem } from "@/components/candidates/cv";
import { AboutFields, ExperienceFields, LinksFields } from "@/components/candidates/profile";
import {
	AboutStepSchema,
	ExperienceStepSchema,
	LinksStepSchema,
	ONBOARDING_STEPS,
	type OnboardingStep,
	type ProfileError,
	type ProfileErrors,
	type ProfileForm,
} from "@/components/candidates/schema";
import { Button } from "@/components/common/button";
import { Form } from "@/components/common/form";
import { COLUMN_WIDTH, SettingsRows } from "@/components/settings";
import type { FieldState } from "@/hooks/autosave";
import { useForm } from "@/hooks/form";
import { saveAboutStep, saveCvStep, saveExperienceStep, saveLinksStep } from "@/server/candidates";

/** The first step's place; its form has no way back. */
const FIRST = 0;

/** The fields of the first step. */
function pickAbout(values: ProfileForm) {
	return {
		firstName: values.firstName,
		lastName: values.lastName,
		phone: values.phone,
		location: values.location,
	};
}

/** The fields of the second step. */
function pickExperience(values: ProfileForm) {
	return { experience: values.experience, skills: values.skills };
}

/** The fields of the third step. */
function pickLinks(values: ProfileForm) {
	return { github: values.github, linkedin: values.linkedin, portfolio: values.portfolio };
}

/**
 * The step shown, and two copies of the profile: what the steps hold (`values`), typed and left
 * included, so going back or on finds it there; and what the server holds (`saved`), so a step sent
 * as it is saved goes straight on (useForm's onUnchanged). A new candidate's blanks are not saved,
 * but they are not valid either, so they are checked before they could count as unchanged.
 */
export function OnboardingForm({
	next,
	defaults,
	photo,
	start,
}: {
	/** The page they go on to at the end: the one they signed up from, or the jobs. */
	next: string;
	/** The profile as saved so far, blanks for what is not. */
	defaults: ProfileForm;
	/** Their photo's key, null for none; it saves on its own, apart from the steps. */
	photo: string | null;
	/** The step they start from: the first not saved yet (findOnboardingStep). */
	start: OnboardingStep;
}) {
	/** The step shown. */
	const [name, setName] = useState(start);
	/** What the steps hold, typed and left included. */
	const [values, setValues] = useState(defaults);
	/** What the server holds. */
	const [saved, setSaved] = useState(defaults);
	/** The step's place among ONBOARDING_STEPS: "experience" → 1. */
	const place = ONBOARDING_STEPS.indexOf(name);

	/** Shows the step at this place. Reads no further than the list: .at(-1) would give the last. */
	function show(next: number) {
		const step = ONBOARDING_STEPS.find((_, index) => index === next);
		if (step === undefined) throw new Error(`Onboarding has no step ${next}`);
		setName(step);
	}

	/** A step is saved: its values join the rest, and the next step shows. */
	function finish(step: Partial<ProfileForm>) {
		setValues((current) => ({ ...current, ...step }));
		setSaved((current) => ({ ...current, ...step }));
		show(place + 1);
	}

	/** Back a step, keeping what was typed here, saved or not. */
	function back(step: Partial<ProfileForm>) {
		setValues((current) => ({ ...current, ...step }));
		show(place - 1);
	}

	return (
		<div className={`flex flex-col gap-6 ${COLUMN_WIDTH}`}>
			<StepHead name={name} place={place} />
			<ShownStep
				name={name}
				next={next}
				step={{ values, saved, photo, place, onDone: finish, onBack: back }}
			/>
		</div>
	);
}

/** What a field step is given: what the steps hold, the photo's key, and where its form goes next. */
type StepProps = {
	/** What the steps hold, the step's own fields among them. */
	values: ProfileForm;
	/** What the server holds, so a step sent as saved goes straight on. */
	saved: ProfileForm;
	/** Their photo's key, null for none. */
	photo: string | null;
	/** The step's place among ONBOARDING_STEPS, from 0. */
	place: number;
	/** Told the step's values once saved, to go on. */
	onDone(step: Partial<ProfileForm>): void;
	/** Told the step's values as typed, to go back. */
	onBack(step: Partial<ProfileForm>): void;
};

/** The form of the step shown, each its own, so none keeps another's state or errors. */
function ShownStep({
	name,
	next,
	step,
}: {
	/** The step shown. */
	name: OnboardingStep;
	/** The page the last step goes on to. */
	next: string;
	/** What a field step is given. */
	step: StepProps;
}) {
	if (name === "about") return <AboutStep {...step} />;
	if (name === "experience") return <ExperienceStep {...step} />;
	if (name === "links") return <LinksStep {...step} />;
	return <CvStep next={next} place={step.place} onBack={() => step.onBack({})} />;
}

/**
 * A step's save: sends its values to the server and goes on once they are saved. What the server
 * finds wrong goes to the step's fields; no answer at all (`failed`) leaves the step to be sent again.
 * The wait is the form's own (`form.submitting`), as useForm sends inside a transition, which holds
 * back any state set in it until it is over.
 */
function useStepSave<Values>({
	save,
	onProblems,
	onDone,
}: {
	/** Saves the step (server/candidates.ts); what it found wrong, none once saved. */
	save(values: Values): Promise<ProfileErrors>;
	/** Told what the server found wrong, for the step's fields. */
	onProblems(errors: ProfileErrors): void;
	/** Told the values once saved. */
	onDone(values: Values): void;
}) {
	/** Whether the last save got no answer at all. */
	const [failed, setFailed] = useState(false);

	/** Saves the values, then goes on, marks what is wrong, or says it failed. */
	async function submit(values: Values) {
		setFailed(false);
		const answer = await safe(() => save(values));
		if (answer.errored()) return setFailed(true);

		/** What the server found wrong: { phone: "phone" } marks the phone; {} goes on. */
		const errors = answer.unwrap();
		if (Object.keys(errors).length > 0) return onProblems(errors);
		onDone(values);
	}

	return { failed, submit };
}

/** Their photo, who they are and where they live. */
function AboutStep({ values, saved, photo, place, onDone, onBack }: StepProps) {
	const save = useStepSave({
		save: saveAboutStep,
		onProblems: (errors) => form.fail(errors),
		onDone,
	});
	const form = useForm({
		schema: AboutStepSchema,
		defaults: pickAbout(values),
		saved: pickAbout(saved),
		onSubmit: save.submit,
		onUnchanged: onDone,
	});
	return (
		<StepForm
			place={place}
			busy={form.submitting}
			failed={save.failed}
			onSubmit={form.handleSubmit}
			onBack={() => onBack(form.state)}
		>
			<AboutFields
				fields={{
					firstName: bind(form, "firstName"),
					lastName: bind(form, "lastName"),
					phone: bind(form, "phone"),
					location: bind(form, "location"),
				}}
				photo={photo}
			/>
		</StepForm>
	);
}

/** Their years of experience and their skills. */
function ExperienceStep({ values, saved, place, onDone, onBack }: StepProps) {
	const save = useStepSave({
		save: saveExperienceStep,
		onProblems: (errors) => form.fail(errors),
		onDone,
	});
	const form = useForm({
		schema: ExperienceStepSchema,
		defaults: pickExperience(values),
		saved: pickExperience(saved),
		onSubmit: save.submit,
		onUnchanged: onDone,
	});
	return (
		<StepForm
			place={place}
			busy={form.submitting}
			failed={save.failed}
			onSubmit={form.handleSubmit}
			onBack={() => onBack(form.state)}
		>
			<ExperienceFields
				fields={{ experience: bind(form, "experience"), skills: bind(form, "skills") }}
			/>
		</StepForm>
	);
}

/** Their work online. */
function LinksStep({ values, saved, place, onDone, onBack }: StepProps) {
	const save = useStepSave({
		save: saveLinksStep,
		onProblems: (errors) => form.fail(errors),
		onDone,
	});
	const form = useForm({
		schema: LinksStepSchema,
		defaults: pickLinks(values),
		saved: pickLinks(saved),
		onSubmit: save.submit,
		onUnchanged: onDone,
	});
	return (
		<StepForm
			place={place}
			busy={form.submitting}
			failed={save.failed}
			onSubmit={form.handleSubmit}
			onBack={() => onBack(form.state)}
		>
			<LinksFields
				fields={{
					github: bind(form, "github"),
					linkedin: bind(form, "linkedin"),
					portfolio: bind(form, "portfolio"),
				}}
			/>
		</StepForm>
	);
}

/**
 * Their first CV, which finishes onboarding. It stays busy once saved, while the next page loads, so
 * it is not sent twice.
 */
function CvStep({
	next,
	place,
	onBack,
}: {
	/** The page they go on to once it is saved. */
	next: string;
	/** The step's place, the last. */
	place: number;
	/** Back to the step before. */
	onBack(): void;
}) {
	const router = useRouter();
	/** The CV picked; null until one is. */
	const [cv, setCv] = useState<File | null>(null);
	/** What is wrong with it, from the browser's check or the server's; undefined for nothing. */
	const [problem, setProblem] = useState<ProfileError | undefined>(undefined);
	/** Whether it is sending, or saved while the next page loads. */
	const [busy, setBusy] = useState(false);
	/** Whether the last send got no answer at all. */
	const [failed, setFailed] = useState(false);

	/** Picks the CV, saying at once what is wrong with the file. */
	function pick(file: File | null) {
		setCv(file);
		setProblem(pickedProblem(file));
	}

	/** Sends the CV, once one is picked. */
	async function send(file: File) {
		setBusy(true);
		setFailed(false);
		/** The form saveCvStep reads: the file, and where to go on to. */
		const data = new FormData();
		data.set("cv", file);
		data.set("next", next);
		const answer = await safe(saveCvStep(data));
		if (answer.errored()) {
			setBusy(false);
			return setFailed(true);
		}

		/** Saved: on to where it leads, still busy; refused: what is wrong with the file. */
		const saved = answer.unwrap();
		if ("destination" in saved) return router.replace(saved.destination);
		setBusy(false);
		setProblem(saved.problem);
	}

	/** Sends the CV picked; none picked is "required", sent nowhere. */
	function submit(event: SubmitEvent<HTMLFormElement>) {
		event.preventDefault();
		if (cv === null) return setProblem("required");
		void send(cv);
	}

	return (
		<StepForm place={place} busy={busy} failed={failed} onSubmit={submit} onBack={onBack}>
			<SettingsRows>
				<li className="p-3">
					<CvDrop file={cv} problem={problem} onPick={pick} />
				</li>
			</SettingsRows>
		</StepForm>
	);
}

/** A step's form: its own fields, its failure to reach the server, then the way back and on. */
function StepForm({
	place,
	busy,
	failed,
	onSubmit,
	onBack,
	children,
}: {
	/** The step's place, from 0: the first has no way back. */
	place: number;
	/** Whether it is saving, its button spinning and its fields disabled. */
	busy: boolean;
	/** Whether the last save got no answer at all. */
	failed: boolean;
	/** Sends the step. */
	onSubmit(event: SubmitEvent<HTMLFormElement>): void;
	/** Back to the step before. */
	onBack(): void;
	/** The step's fields. */
	children: ReactNode;
}) {
	return (
		<Form onSubmit={onSubmit} noValidate busy={busy} className="flex flex-col gap-4">
			{children}
			<Failed show={failed} />
			<StepActions place={place} busy={busy} onBack={onBack} />
		</Form>
	);
}

/** That the step could not be saved at all: the network, or the server. */
function Failed({
	show,
}: {
	/** Whether the last save failed; nothing shows when not. */
	show: boolean;
}) {
	const t = useTranslations("candidateOnboarding");
	if (!show) return null;
	return (
		<p role="alert" className="text-body-sm text-error">
			{t("failed")}
		</p>
	);
}

/** What a step's form reads and sets of a field. */
type BoundForm<Values> = {
	/** Each field's value. */
	state: Values;
	/** Each field's error, by field; none for a field that is fine. */
	errors: Partial<Record<keyof Values, string>>;
	/** Sets a field's value. */
	set<Field extends keyof Values>(field: Field, value: Values[Field]): void;
};

/**
 * One field, bound to its step's form, which saves it with the step's other fields, so it never
 * shows saving or saved on its own.
 */
function bind<Values, Field extends keyof Values>(
	form: BoundForm<Values>,
	field: Field,
): FieldState<Values[Field]> {
	return {
		value: form.state[field],
		onChange: (value) => form.set(field, value),
		error: form.errors[field],
		saving: false,
		saved: false,
	};
}

/** The step's title and what it is for, over how far along they are. */
function StepHead({
	name,
	place,
}: {
	/** The step shown. */
	name: OnboardingStep;
	/** Its place, from 0. */
	place: number;
}) {
	const t = useTranslations("candidateOnboarding");
	return (
		<header className="flex flex-col items-center gap-4 text-center">
			<div className="flex flex-col gap-1">
				<h1 className="text-title text-ink">{t(`steps.${name}.title`)}</h1>
				<p className="text-menu text-body">{t(`steps.${name}.description`)}</p>
			</div>
			<Progress place={place} />
		</header>
	);
}

/**
 * How far along they are: a short bar per step, filled up to this one, and in words for readers,
 * counted from 1: place 1 of 4 steps → two bars filled, "Step 2 of 4".
 */
function Progress({
	place,
}: {
	/** The step's place, from 0. */
	place: number;
}) {
	const t = useTranslations("candidateOnboarding");
	return (
		<div className="flex w-40 gap-1">
			<span className="sr-only">
				{t("progress", { current: place + 1, total: ONBOARDING_STEPS.length })}
			</span>
			{ONBOARDING_STEPS.map((name, index) => (
				<span
					key={name}
					aria-hidden
					className={cx("h-0.5 flex-1 rounded-pill", index <= place ? "bg-primary" : "bg-hairline")}
				/>
			))}
		</div>
	);
}

/** Back, after the first step, at the start; at the end Continue, or finishing on the last. */
function StepActions({
	place,
	busy,
	onBack,
}: {
	/** The step's place, from 0. */
	place: number;
	/** Whether it is saving, its button spinning. */
	busy: boolean;
	/** Back to the step before. */
	onBack(): void;
}) {
	const t = useTranslations("candidateOnboarding");
	/** Whether it is the last step, the CV: of 4 steps, place 3. */
	const last = place === ONBOARDING_STEPS.length - 1;
	return (
		<div className="mt-2 flex items-center justify-between">
			<BackButton show={place > FIRST} onBack={onBack} />
			<Button
				type="submit"
				track={last ? "save-profile" : "onboarding-next"}
				busy={busy}
				className="ms-auto"
			>
				{t(last ? "submit" : "next")}
			</Button>
		</div>
	);
}

/** The way back a step; nothing on the first. */
function BackButton({
	show,
	onBack,
}: {
	/** Whether there is a step to go back to. */
	show: boolean;
	/** Back to the step before. */
	onBack(): void;
}) {
	const t = useTranslations("candidateOnboarding");
	if (!show) return null;
	return (
		<Button variant="ghost" track="onboarding-back" onClick={onBack}>
			{t("back")}
		</Button>
	);
}
