"use client";

import { FileText, Upload } from "lucide-react";
import { useTranslations } from "next-intl";
import {
	type ChangeEvent,
	createContext,
	type DragEvent,
	type FormEvent,
	use,
	useState,
} from "react";

import {
	cvError,
	EMPTY_ONBOARDING,
	ONBOARDING_ERRORS,
	type OnboardingError,
	OnboardingSchema,
} from "@/components/candidates/schema";
import { Button } from "@/components/common/button";
import { Field } from "@/components/common/field";
import { Input } from "@/components/common/input";
import { LocationInput } from "@/components/common/location";
import { Section } from "@/components/common/section";
import { useForm } from "@/hooks/form";
import { onboard, searchPlaces } from "@/server/candidates";

type Form = ReturnType<typeof useForm<typeof OnboardingSchema>>;
type TextName = "name" | "phone" | "github" | "linkedin" | "portfolio";

// A new candidate's profile: who they are, where they live, their links and their first CV.
// Submitting saves it all and takes them back to the job they signed up from.
export function OnboardingForm({ job }: { job: string }) {
	const t = useTranslations("candidateOnboarding");
	const [cv, setCv] = useState<File | null>(null);
	const [cvProblem, setCvProblem] = useState<OnboardingError | undefined>(undefined);
	const [busy, setBusy] = useState(false);

	const form = useForm({
		schema: OnboardingSchema,
		defaults: EMPTY_ONBOARDING,
		onSubmit: async (values) => {
			if (cv === null) return;
			setBusy(true);
			const data = new FormData();
			data.set("values", JSON.stringify(values));
			data.set("cv", cv);
			data.set("job", job);
			const { cv: problem, ...errors } = await onboard(data);
			setBusy(false);
			setCvProblem(problem);
			form.fail(errors);
		},
	});

	// The CV is checked with the other fields, so every problem shows at once.
	function submit(event: FormEvent<HTMLFormElement>) {
		if (cv === null) setCvProblem("required");
		form.handleSubmit(event);
	}

	function pick(file: File | null) {
		setCv(file);
		setCvProblem(pickedProblem(file));
	}

	return (
		<FormContext value={form}>
			<form onSubmit={submit} noValidate className="flex w-full max-w-2xl flex-col gap-6">
				<Section title={t("about")}>
					<TextField name="name" autoComplete="name" />
					<div className="grid gap-4 md:grid-cols-2">
						<TextField name="phone" type="tel" autoComplete="tel" ltr />
						<PlaceField />
					</div>
				</Section>
				<Section title={t("links")}>
					<TextField name="github" ltr />
					<TextField name="linkedin" ltr />
					<TextField name="portfolio" type="url" ltr />
				</Section>
				<Section title={t("cv")}>
					<CvField file={cv} problem={cvProblem} onPick={pick} />
				</Section>
				<Button type="submit" size="lg" disabled={busy} className="self-end">
					{t("submit")}
				</Button>
			</form>
		</FormContext>
	);
}

function pickedProblem(file: File | null): OnboardingError | undefined {
	if (file === null) return "required";
	const problem = cvError(file);
	if (problem === null) return undefined;
	return problem;
}

const FormContext = createContext<Form | null>(null);

function useOnboardingForm(): Form {
	const form = use(FormContext);
	if (form === null) throw new Error("useOnboardingForm must be used inside <OnboardingForm>");
	return form;
}

// A field's error, as its message in the page's language.
function useErrorMessage() {
	const t = useTranslations("candidateOnboarding.errors");
	return (message: string | undefined) => {
		const key = ONBOARDING_ERRORS.find((error) => error === message);
		if (key === undefined) return undefined;
		return t(key);
	};
}

// A text field. Phone numbers, usernames and URLs read left to right in Arabic too.
function TextField({
	name,
	type = "text",
	autoComplete,
	ltr,
}: {
	name: TextName;
	type?: "text" | "tel" | "url";
	autoComplete?: string;
	ltr?: boolean;
}) {
	const t = useTranslations("candidateOnboarding");
	const form = useOnboardingForm();
	const message = useErrorMessage();
	return (
		<Field id={name} label={t(`fields.${name}`)} error={message(form.errors[name])}>
			<Input
				id={name}
				type={type}
				dir={direction(ltr)}
				autoComplete={autoComplete}
				value={form.state[name]}
				onChange={(event) => form.set(name, event.target.value)}
				placeholder={t(`placeholders.${name}`)}
				aria-invalid={form.errors[name] !== undefined}
			/>
			<Hint name={name} />
		</Field>
	);
}

function direction(ltr: boolean | undefined): "ltr" | undefined {
	if (ltr === true) return "ltr";
	return undefined;
}

// What a link field takes, for the ones that can be given more than one way.
function Hint({ name }: { name: TextName }) {
	const t = useTranslations("candidateOnboarding.hints");
	if (name !== "github" && name !== "linkedin") return null;
	return <p className="text-body-sm text-mute">{t(name)}</p>;
}

// Where they live, from our list of Egypt's places, as on a job's address.
function PlaceField() {
	const t = useTranslations("candidateOnboarding");
	const form = useOnboardingForm();
	const message = useErrorMessage();
	return (
		<Field id="location" label={t("fields.location")} error={message(form.errors.location)}>
			<LocationInput
				id="location"
				value={form.state.location}
				onChange={(location) => form.set("location", location)}
				search={searchPlaces}
				placeholder={t("placeholders.location")}
				invalid={form.errors.location !== undefined}
			/>
		</Field>
	);
}

// Their first CV, a PDF: dropped on the zone, or picked from the files it opens when clicked (or
// focused and Enter pressed: it labels the hidden file input). It shows the file picked.
function CvField({
	file,
	problem,
	onPick,
}: {
	file: File | null;
	problem: OnboardingError | undefined;
	onPick(file: File | null): void;
}) {
	const t = useTranslations("candidateOnboarding");
	const message = useErrorMessage();
	const [dragging, setDragging] = useState(false);

	function change(event: ChangeEvent<HTMLInputElement>) {
		onPick(firstFile(event.target.files));
	}

	// Without preventDefault on dragover, the browser would open the dropped file instead.
	function over(event: DragEvent<HTMLLabelElement>) {
		event.preventDefault();
		setDragging(true);
	}

	function drop(event: DragEvent<HTMLLabelElement>) {
		event.preventDefault();
		setDragging(false);
		onPick(firstFile(event.dataTransfer.files));
	}

	return (
		<Field id="cv" label={t("fields.cv")} hideLabel error={message(problem)}>
			<label
				htmlFor="cv"
				onDragOver={over}
				onDragLeave={() => setDragging(false)}
				onDrop={drop}
				data-dragging={dragging}
				aria-invalid={problem !== undefined}
				className="flex cursor-pointer flex-col items-center gap-2 rounded-md border border-dashed border-hairline bg-canvas px-6 py-8 text-center transition-colors hover:border-mute has-focus-visible:outline-2 has-focus-visible:outline-link aria-invalid:border-error data-[dragging=true]:border-link data-[dragging=true]:bg-link-soft"
			>
				<Upload className="size-5 text-mute" aria-hidden />
				<span className="text-label-sm text-ink">{t("upload")}</span>
				<span className="text-body-sm text-mute">{t("hints.cv")}</span>
				<input id="cv" type="file" accept="application/pdf" onChange={change} className="sr-only" />
			</label>
			<Picked file={file} />
		</Field>
	);
}

function firstFile(files: FileList | null): File | null {
	if (files === null) return null;
	return files.item(0);
}

function Picked({ file }: { file: File | null }) {
	if (file === null) return null;
	return (
		<span className="flex min-w-0 items-center gap-1.5 text-body-sm text-body">
			<FileText className="size-4 shrink-0 text-mute" aria-hidden />
			<bdi className="truncate">{file.name}</bdi>
		</span>
	);
}
