"use client";

/**
 * A candidate's profile as settings rows (ProfileFields), the same on onboarding and on their
 * profile page: their photo, who they are, their experience and skills, and their work online.
 */
import type { ChosenLocation } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";
import type { ChangeEvent, ReactNode } from "react";

import { Photo } from "@/components/candidates/photo";
import { PROFILE_ERRORS, type ProfileForm } from "@/components/candidates/schema";
import { Input, PrefixedInput } from "@/components/common/input";
import { LocationInput } from "@/components/common/location";
import { PhoneInput } from "@/components/common/phone";
import { SkillsProperty } from "@/components/common/skills";
import { SettingField, SettingRow, SettingsRows, SettingsSection } from "@/components/settings";
import type { FieldState } from "@/hooks/autosave";
import { searchCandidateSkills, searchPlaces } from "@/server/candidates";

/**
 * Every field of the profile, each with its state. Onboarding binds them all to one form, saved
 * at once (see OnboardingForm); the profile page gives each its own autosave (see ProfileEditor).
 */
export type ProfileFieldStates = { [K in keyof ProfileForm]: FieldState<ProfileForm[K]> };

/** The profile's text fields. */
type TextName = "firstName" | "lastName" | "github" | "linkedin" | "portfolio";

/**
 * Every field is the same row on onboarding and the profile page, as Linear's account profile
 * (components/settings.tsx): its name and hint at the start, its control at the end. Only what is
 * around the rows differs:
 *   step     → a step of onboarding: a card of rows with no heading, as the step's title says what
 *              they are;
 *   settings → the profile page: each part a heading over its card of rows.
 */
export type FieldsLayout = "step" | "settings";

/**
 * A candidate's profile, as fields: their photo, who they are and where they live, their
 * experience and skills, then their work online, laid out as `layout` says. The photo (`photo`,
 * its key, null for none) saves on its own.
 */
export function ProfileFields({
	fields,
	photo,
	layout = "step",
}: {
	/** Every field's state. */
	fields: ProfileFieldStates;
	/** The photo's key: "photos/3f9a…/8c2e….jpg"; null for none. */
	photo: string | null;
	/** How the rows lay out (FieldsLayout); a step of onboarding's when not given. */
	layout?: FieldsLayout;
}) {
	return (
		<>
			<AboutFields fields={fields} photo={photo} layout={layout} />
			<ExperienceFields fields={fields} layout={layout} />
			<LinksFields fields={fields} layout={layout} />
		</>
	);
}

/** What a part of the profile is given: its own fields' states, and how they lay themselves out. */
type PartProps<Field extends keyof ProfileForm> = {
	/** The part's own fields' states. */
	fields: Pick<ProfileFieldStates, Field>;
	/** How the rows lay out (FieldsLayout); a step of onboarding's when not given. */
	layout?: FieldsLayout;
};

/** Their photo (its key, null for none), who they are and where they live. */
export function AboutFields({
	fields,
	photo,
	layout = "step",
}: PartProps<"firstName" | "lastName" | "phone" | "location"> & {
	/** The photo's key: "photos/3f9a…/8c2e….jpg"; null for none. */
	photo: string | null;
}) {
	const t = useTranslations("profile");
	return (
		<Group layout={layout} title={t("about")}>
			<PhotoField photo={photo} />
			<TextField name="firstName" state={fields.firstName} autoComplete="given-name" />
			<TextField name="lastName" state={fields.lastName} autoComplete="family-name" />
			<PhoneField state={fields.phone} />
			<PlaceField state={fields.location} />
		</Group>
	);
}

/** Their years of experience and their skills. */
export function ExperienceFields({ fields, layout = "step" }: PartProps<"experience" | "skills">) {
	const t = useTranslations("profile");
	return (
		<Group layout={layout} title={t("experience")}>
			<ExperienceField state={fields.experience} />
			<SkillsField state={fields.skills} />
		</Group>
	);
}

/** Their work online. */
export function LinksFields({
	fields,
	layout = "step",
}: PartProps<"github" | "linkedin" | "portfolio">) {
	const t = useTranslations("profile");
	return (
		<Group layout={layout} title={t("links")}>
			<TextField name="github" state={fields.github} />
			<TextField name="linkedin" state={fields.linkedin} />
			<TextField name="portfolio" state={fields.portfolio} type="url" ltr optional />
		</Group>
	);
}

/**
 * A part of the fields: a settings section on the profile page; in a step of onboarding a card of
 * rows alone, as the step's own title says what they are.
 */
function Group({
	layout,
	title,
	children,
}: {
	/** How the rows lay out (FieldsLayout). */
	layout: FieldsLayout;
	/** The part's heading, shown on the profile page only. */
	title: string;
	/** The part's rows. */
	children: ReactNode;
}) {
	if (layout === "settings") return <SettingsSection title={title}>{children}</SettingsSection>;
	return <SettingsRows>{children}</SettingsRows>;
}

/** The candidate's photo, a row of its own: its hint under its name, the photo and buttons at the end. */
function PhotoField({
	photo,
}: {
	/** The photo's key; null for none. */
	photo: string | null;
}) {
	const t = useTranslations("profile.photo");
	return (
		<SettingRow label={t("label")} hint={t("hint")}>
			<Photo photo={photo} />
		</SettingRow>
	);
}

/**
 * A field's error, as its message in the page's language, from the key the form keeps; none for a
 * key that is not one of PROFILE_ERRORS, or no error:
 *   "required" → profile.errors.required;  "nope" → undefined;  undefined → undefined
 */
export function useErrorMessage() {
	const t = useTranslations("profile.errors");
	return (message: string | undefined) => {
		/** The key, when it is one of PROFILE_ERRORS. */
		const key = PROFILE_ERRORS.find((error) => error === message);
		if (key === undefined) return undefined;
		return t(key);
	};
}

/**
 * A text field, the same on onboarding and the profile page. A username's shows its fixed part, which
 * says what to type, so it needs no hint. Usernames and URLs read left to right in Arabic too.
 */
function TextField({
	name,
	state,
	type = "text",
	autoComplete,
	ltr,
	optional = false,
}: {
	/** The field. */
	name: TextName;
	/** Its value, error and saving state. */
	state: FieldState<string>;
	/** The input's type: a URL's field is wider; text when not given. */
	type?: "text" | "url";
	/** What the browser may fill it with: "given-name". */
	autoComplete?: string;
	/** Whether it reads left to right whatever the page's language. */
	ltr?: boolean;
	/** Whether it may stay empty, which its hint says. */
	optional?: boolean;
}) {
	const t = useTranslations("profile");
	const message = useErrorMessage();
	/** A username's fixed part, "github.com/"; undefined for any other field. */
	const prefix = PREFIXES[name];
	const label = t(`fields.${name}`);
	/** "Optional" under an optional field's name; no hint otherwise. */
	const hint = optional ? t("optional") : undefined;
	/** What either input takes, plain or prefixed. */
	const shared = {
		id: name,
		type,
		autoComplete,
		value: state.value,
		onChange: (event: ChangeEvent<HTMLInputElement>) => state.onChange(event.target.value),
		placeholder: t(`placeholders.${name}`),
		"aria-invalid": state.error !== undefined,
		saving: state.saving,
		saved: state.saved,
	};
	/** A username's field: its fixed part before what is typed, as wide as a link's. */
	if (prefix !== undefined)
		return (
			<SettingField id={name} label={label} hint={hint} width="link" error={message(state.error)}>
				<PrefixedInput prefix={prefix} {...shared} />
			</SettingField>
		);
	return (
		<SettingField
			id={name}
			label={label}
			hint={hint}
			width={type === "url" ? "link" : "text"}
			error={message(state.error)}
		>
			<Input {...shared} dir={direction(ltr)} />
		</SettingField>
	);
}

/** The part of a username's field that never changes: github.com/ahmed-ali. */
const PREFIXES: Partial<Record<TextName, string>> = {
	github: "github.com/",
	linkedin: "linkedin.com/in/",
};

/** "ltr" for a field read left to right whatever the page's language; the page's otherwise. */
function direction(ltr: boolean | undefined): "ltr" | undefined {
	if (ltr === true) return "ltr";
	return undefined;
}

/** Their phone number, grouped as it is typed. */
function PhoneField({
	state,
}: {
	/** Its value, error and saving state. */
	state: FieldState<string>;
}) {
	const t = useTranslations("profile");
	const message = useErrorMessage();
	return (
		<SettingField id="phone" label={t("fields.phone")} error={message(state.error)}>
			<PhoneInput
				id="phone"
				autoComplete="tel-national"
				value={state.value}
				onChange={state.onChange}
				placeholder={t("placeholders.phone")}
				aria-invalid={state.error !== undefined}
				saving={state.saving}
				saved={state.saved}
			/>
		</SettingField>
	);
}

/**
 * How many years they have worked in their field, in whole years. Typed as text with a numeric
 * keyboard rather than as a number input, so Arabic digits are accepted (see ExperienceSchema)
 * and the field never steps on a scroll. Narrow: it holds two digits.
 */
function ExperienceField({
	state,
}: {
	/** Its value as typed, in Western or Arabic-Indic digits, its error and saving state. */
	state: FieldState<string>;
}) {
	const t = useTranslations("profile");
	const message = useErrorMessage();
	return (
		<SettingField
			id="experience"
			label={t("fields.experience")}
			hint={t("hints.experience")}
			error={message(state.error)}
		>
			<Input
				id="experience"
				inputMode="numeric"
				value={state.value}
				onChange={(event) => state.onChange(event.target.value)}
				placeholder={t("placeholders.experience")}
				aria-invalid={state.error !== undefined}
				saving={state.saving}
				saved={state.saved}
			/>
		</SettingField>
	);
}

/**
 * What they work with, strongest first, from our catalogue (searchCandidateSkills): the same
 * skills jobs ask for, so the two can be matched.
 */
function SkillsField({
	state,
}: {
	/** The skills picked, strongest first, its error and saving state. */
	state: FieldState<ProfileForm["skills"]>;
}) {
	const t = useTranslations("profile");
	const message = useErrorMessage();
	return (
		<SettingField
			id="skills"
			label={t("fields.skills")}
			hint={t("hints.skills")}
			error={message(state.error)}
			width="list"
		>
			<SkillsProperty
				id="skills"
				value={state.value}
				onChange={state.onChange}
				search={searchCandidateSkills}
				placeholder={t("placeholders.skills")}
				invalid={state.error !== undefined}
				end
			/>
		</SettingField>
	);
}

/** Where they live, from our list of Egypt's places, as on a job's address. */
function PlaceField({
	state,
}: {
	/** What is typed and the place picked (null until one is), its error and saving state. */
	state: FieldState<{ text: string; picked: ChosenLocation | null }>;
}) {
	const t = useTranslations("profile");
	const message = useErrorMessage();
	return (
		<SettingField id="location" label={t("fields.location")} error={message(state.error)}>
			<LocationInput
				id="location"
				value={state.value}
				onChange={state.onChange}
				search={searchPlaces}
				placeholder={t("placeholders.location")}
				invalid={state.error !== undefined}
				saving={state.saving}
				saved={state.saved}
			/>
		</SettingField>
	);
}
