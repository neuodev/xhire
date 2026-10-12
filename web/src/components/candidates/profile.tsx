"use client";

import type { ChosenLocation } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";

import { Photo } from "@/components/candidates/photo";
import { PROFILE_ERRORS, type ProfileForm } from "@/components/candidates/schema";
import { Field } from "@/components/common/field";
import { Input } from "@/components/common/input";
import { LocationInput } from "@/components/common/location";
import { PhoneInput } from "@/components/common/phone";
import { Section } from "@/components/common/section";
import { SkillsInput } from "@/components/common/skills";
import type { FieldState } from "@/hooks/autosave";
import { searchCandidateSkills, searchPlaces } from "@/server/candidates";

/**
 * Every field of the profile, each with its state. Onboarding binds them all to one form, saved
 * at once (see OnboardingForm); the profile page gives each its own autosave (see ProfileEditor).
 */
export type ProfileFieldStates = { [K in keyof ProfileForm]: FieldState<ProfileForm[K]> };

type TextName = "firstName" | "lastName" | "github" | "linkedin" | "portfolio";

/**
 * A candidate's profile, as fields: their photo, who they are and where they live, their
 * experience and skills, then their work online. The photo saves on its own, straight to Clerk.
 */
export function ProfileFields({ fields }: { fields: ProfileFieldStates }) {
	const t = useTranslations("profile");
	return (
		<>
			<Section title={t("about")}>
				<Photo />
				<div className="grid gap-4 md:grid-cols-2">
					<TextField name="firstName" state={fields.firstName} autoComplete="given-name" />
					<TextField name="lastName" state={fields.lastName} autoComplete="family-name" />
				</div>
				<div className="grid gap-4 md:grid-cols-2">
					<PhoneField state={fields.phone} />
					<PlaceField state={fields.location} />
				</div>
			</Section>
			<Section title={t("experience")}>
				<ExperienceField state={fields.experience} />
				<SkillsField state={fields.skills} />
			</Section>
			<Section title={t("links")}>
				<TextField name="github" state={fields.github} ltr />
				<TextField name="linkedin" state={fields.linkedin} ltr />
				<TextField name="portfolio" state={fields.portfolio} type="url" ltr />
			</Section>
		</>
	);
}

/** A field's error, as its message in the page's language. */
export function useErrorMessage() {
	const t = useTranslations("profile.errors");
	return (message: string | undefined) => {
		const key = PROFILE_ERRORS.find((error) => error === message);
		if (key === undefined) return undefined;
		return t(key);
	};
}

/** A text field. Usernames and URLs read left to right in Arabic too. */
function TextField({
	name,
	state,
	type = "text",
	autoComplete,
	ltr,
}: {
	name: TextName;
	state: FieldState<string>;
	type?: "text" | "url";
	autoComplete?: string;
	ltr?: boolean;
}) {
	const t = useTranslations("profile");
	const message = useErrorMessage();
	return (
		<Field id={name} label={t(`fields.${name}`)} error={message(state.error)}>
			<Input
				id={name}
				type={type}
				dir={direction(ltr)}
				autoComplete={autoComplete}
				value={state.value}
				onChange={(event) => state.onChange(event.target.value)}
				placeholder={t(`placeholders.${name}`)}
				aria-invalid={state.error !== undefined}
				saving={state.saving}
			/>
			<Hint name={name} />
		</Field>
	);
}

function direction(ltr: boolean | undefined): "ltr" | undefined {
	if (ltr === true) return "ltr";
	return undefined;
}

/** What a link field takes, for the ones that can be given more than one way. */
function Hint({ name }: { name: TextName }) {
	const t = useTranslations("profile.hints");
	if (name !== "github" && name !== "linkedin") return null;
	return <p className="text-body-sm text-mute">{t(name)}</p>;
}

/** Their phone number, grouped as it is typed. */
function PhoneField({ state }: { state: FieldState<string> }) {
	const t = useTranslations("profile");
	const message = useErrorMessage();
	return (
		<Field id="phone" label={t("fields.phone")} error={message(state.error)}>
			<PhoneInput
				id="phone"
				autoComplete="tel-national"
				value={state.value}
				onChange={state.onChange}
				placeholder={t("placeholders.phone")}
				aria-invalid={state.error !== undefined}
				saving={state.saving}
			/>
		</Field>
	);
}

/**
 * How many years they have worked in their field, in whole years. Typed as text with a numeric
 * keyboard rather than as a number input, so Arabic digits are accepted (see ExperienceSchema)
 * and the field never steps on a scroll. Narrow: it holds two digits.
 */
function ExperienceField({ state }: { state: FieldState<string> }) {
	const t = useTranslations("profile");
	const message = useErrorMessage();
	return (
		<Field id="experience" label={t("fields.experience")} error={message(state.error)}>
			<div className="max-w-32">
				<Input
					id="experience"
					inputMode="numeric"
					value={state.value}
					onChange={(event) => state.onChange(event.target.value)}
					placeholder={t("placeholders.experience")}
					aria-invalid={state.error !== undefined}
					saving={state.saving}
				/>
			</div>
			<p className="text-body-sm text-mute">{t("hints.experience")}</p>
		</Field>
	);
}

/**
 * What they work with, strongest first, from our catalogue (searchCandidateSkills): the same
 * skills jobs ask for, so the two can be matched.
 */
function SkillsField({ state }: { state: FieldState<ProfileForm["skills"]> }) {
	const t = useTranslations("profile");
	const message = useErrorMessage();
	return (
		<Field id="skills" label={t("fields.skills")} error={message(state.error)}>
			<SkillsInput
				id="skills"
				value={state.value}
				onChange={state.onChange}
				search={searchCandidateSkills}
				placeholder={t("placeholders.skills")}
				invalid={state.error !== undefined}
				saving={state.saving}
			/>
			<p className="text-body-sm text-mute">{t("hints.skills")}</p>
		</Field>
	);
}

/** Where they live, from our list of Egypt's places, as on a job's address. */
function PlaceField({
	state,
}: {
	state: FieldState<{ text: string; picked: ChosenLocation | null }>;
}) {
	const t = useTranslations("profile");
	const message = useErrorMessage();
	return (
		<Field id="location" label={t("fields.location")} error={message(state.error)}>
			<LocationInput
				id="location"
				value={state.value}
				onChange={state.onChange}
				search={searchPlaces}
				placeholder={t("placeholders.location")}
				invalid={state.error !== undefined}
				saving={state.saving}
			/>
		</Field>
	);
}
