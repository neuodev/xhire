"use client";

import { useTranslations } from "next-intl";
import { createContext, use } from "react";

import { PROFILE_ERRORS, type ProfileSchema } from "@/components/candidates/schema";
import { Field } from "@/components/common/field";
import { Input } from "@/components/common/input";
import { LocationInput } from "@/components/common/location";
import { PhoneInput } from "@/components/common/phone";
import { Section } from "@/components/common/section";
import type { useForm } from "@/hooks/form";
import { searchPlaces } from "@/server/candidates";

export type ProfileFormState = ReturnType<typeof useForm<typeof ProfileSchema>>;
type TextName = "name" | "github" | "linkedin" | "portfolio";

// A candidate's profile, as fields: who they are and where they live, then their work online.
// Onboarding and settings each wrap these in their own form, with their own save.
export function ProfileFields({ form }: { form: ProfileFormState }) {
	const t = useTranslations("profile");
	return (
		<FormContext value={form}>
			<Section title={t("about")}>
				<TextField name="name" autoComplete="name" />
				<div className="grid gap-4 md:grid-cols-2">
					<PhoneField />
					<PlaceField />
				</div>
			</Section>
			<Section title={t("links")}>
				<TextField name="github" ltr />
				<TextField name="linkedin" ltr />
				<TextField name="portfolio" type="url" ltr />
			</Section>
		</FormContext>
	);
}

const FormContext = createContext<ProfileFormState | null>(null);

function useProfileForm(): ProfileFormState {
	const form = use(FormContext);
	if (form === null) throw new Error("useProfileForm must be used inside <ProfileFields>");
	return form;
}

// A field's error, as its message in the page's language.
export function useErrorMessage() {
	const t = useTranslations("profile.errors");
	return (message: string | undefined) => {
		const key = PROFILE_ERRORS.find((error) => error === message);
		if (key === undefined) return undefined;
		return t(key);
	};
}

// A text field. Usernames and URLs read left to right in Arabic too.
function TextField({
	name,
	type = "text",
	autoComplete,
	ltr,
}: {
	name: TextName;
	type?: "text" | "url";
	autoComplete?: string;
	ltr?: boolean;
}) {
	const t = useTranslations("profile");
	const form = useProfileForm();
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
	const t = useTranslations("profile.hints");
	if (name !== "github" && name !== "linkedin") return null;
	return <p className="text-body-sm text-mute">{t(name)}</p>;
}

// Their phone number, grouped as it is typed.
function PhoneField() {
	const t = useTranslations("profile");
	const form = useProfileForm();
	const message = useErrorMessage();
	return (
		<Field id="phone" label={t("fields.phone")} error={message(form.errors.phone)}>
			<PhoneInput
				id="phone"
				autoComplete="tel-national"
				value={form.state.phone}
				onChange={(phone) => form.set("phone", phone)}
				placeholder={t("placeholders.phone")}
				aria-invalid={form.errors.phone !== undefined}
			/>
		</Field>
	);
}

// Where they live, from our list of Egypt's places, as on a job's address.
function PlaceField() {
	const t = useTranslations("profile");
	const form = useProfileForm();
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
