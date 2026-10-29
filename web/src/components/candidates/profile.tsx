"use client";

import type { ChosenLocation } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Photo } from "@/components/candidates/photo";
import { PROFILE_ERRORS, type ProfileForm } from "@/components/candidates/schema";
import { Field, FieldError } from "@/components/common/field";
import { Input } from "@/components/common/input";
import { LocationInput } from "@/components/common/location";
import { PhoneInput } from "@/components/common/phone";
import { Section } from "@/components/common/section";
import { SkillsInput } from "@/components/common/skills";
import { SettingRow, SettingsSection } from "@/components/settings";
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
 * How the fields lay themselves out:
 *   form     → onboarding's form: each section a titled card, each field its label over its
 *              control, the names and the phone and place two by two;
 *   settings → the profile page, as Linear's account profile (components/settings.tsx): each
 *              section a heading over a card of rows, a field per row, its name and hint at the
 *              start and its control at the end.
 */
export type FieldsLayout = "form" | "settings";

/**
 * A candidate's profile, as fields: their photo, who they are and where they live, their
 * experience and skills, then their work online, laid out as `layout` says. The photo saves on
 * its own, straight to Clerk.
 */
export function ProfileFields({
	fields,
	layout = "form",
}: {
	fields: ProfileFieldStates;
	layout?: FieldsLayout;
}) {
	const t = useTranslations("profile");
	return (
		<>
			<Group layout={layout} title={t("about")}>
				<PhotoField layout={layout} />
				<Pair layout={layout}>
					<TextField
						layout={layout}
						name="firstName"
						state={fields.firstName}
						autoComplete="given-name"
					/>
					<TextField
						layout={layout}
						name="lastName"
						state={fields.lastName}
						autoComplete="family-name"
					/>
				</Pair>
				<Pair layout={layout}>
					<PhoneField layout={layout} state={fields.phone} />
					<PlaceField layout={layout} state={fields.location} />
				</Pair>
			</Group>
			<Group layout={layout} title={t("experience")}>
				<ExperienceField layout={layout} state={fields.experience} />
				<SkillsField layout={layout} state={fields.skills} />
			</Group>
			<Group layout={layout} title={t("links")}>
				<TextField layout={layout} name="github" state={fields.github} ltr />
				<TextField layout={layout} name="linkedin" state={fields.linkedin} ltr />
				<TextField layout={layout} name="portfolio" state={fields.portfolio} type="url" ltr />
			</Group>
		</>
	);
}

/** A section of the fields: a titled card in the form, a settings section on the profile page. */
function Group({
	layout,
	title,
	children,
}: {
	layout: FieldsLayout;
	title: string;
	children: ReactNode;
}) {
	if (layout === "settings") return <SettingsSection title={title}>{children}</SettingsSection>;
	return <Section title={title}>{children}</Section>;
}

/** Two fields side by side from md up in the form; on the profile page, two rows of their own. */
function Pair({ layout, children }: { layout: FieldsLayout; children: ReactNode }) {
	if (layout === "settings") return children;
	return <div className="grid gap-4 md:grid-cols-2">{children}</div>;
}

/** The width of a control at a settings row's end: 256px from sm up, the row's width below. */
const ROW_CONTROL = "flex w-full flex-col gap-1 sm:w-64";

/**
 * A field in its layout: in the form, its label over its control, then its hint and its error;
 * on the profile page, a settings row, its label and hint at the start, its control and its
 * error at the end.
 */
function FieldFrame({
	layout,
	id,
	label,
	hint,
	error,
	children,
}: {
	layout: FieldsLayout;
	id: string;
	label: string;
	hint?: string;
	error: string | undefined;
	children: ReactNode;
}) {
	if (layout === "settings")
		return (
			<SettingRow id={id} label={label} hint={hint}>
				<div className={ROW_CONTROL}>
					{children}
					<FieldError message={error} />
				</div>
			</SettingRow>
		);
	return (
		<Field id={id} label={label} error={error}>
			{children}
			<FormHint hint={hint} />
		</Field>
	);
}

/** A field's hint under its control in the form; nothing for a field without one. */
function FormHint({ hint }: { hint: string | undefined }) {
	if (hint === undefined) return null;
	return <p className="text-body-sm text-mute">{hint}</p>;
}

/**
 * The candidate's photo: over the form's fields; a row of its own on the profile page, its hint
 * under its name and the photo with its buttons at the end.
 */
function PhotoField({ layout }: { layout: FieldsLayout }) {
	const t = useTranslations("profile.photo");
	if (layout === "settings")
		return (
			<SettingRow label={t("label")} hint={t("hint")}>
				<Photo look="row" />
			</SettingRow>
		);
	return <Photo look="form" />;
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
	layout,
	name,
	state,
	type = "text",
	autoComplete,
	ltr,
}: {
	layout: FieldsLayout;
	name: TextName;
	state: FieldState<string>;
	type?: "text" | "url";
	autoComplete?: string;
	ltr?: boolean;
}) {
	const t = useTranslations("profile");
	const message = useErrorMessage();
	return (
		<FieldFrame
			layout={layout}
			id={name}
			label={t(`fields.${name}`)}
			hint={useHint(name)}
			error={message(state.error)}
		>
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
				saved={state.saved}
			/>
		</FieldFrame>
	);
}

/** "ltr" for a field read left to right whatever the page's language; the page's otherwise. */
function direction(ltr: boolean | undefined): "ltr" | undefined {
	if (ltr === true) return "ltr";
	return undefined;
}

/** What a link field takes, for the ones that can be given more than one way; none otherwise. */
function useHint(name: TextName): string | undefined {
	const t = useTranslations("profile.hints");
	if (name !== "github" && name !== "linkedin") return undefined;
	return t(name);
}

/** Their phone number, grouped as it is typed. */
function PhoneField({ layout, state }: { layout: FieldsLayout; state: FieldState<string> }) {
	const t = useTranslations("profile");
	const message = useErrorMessage();
	return (
		<FieldFrame layout={layout} id="phone" label={t("fields.phone")} error={message(state.error)}>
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
		</FieldFrame>
	);
}

/**
 * How many years they have worked in their field, in whole years. Typed as text with a numeric
 * keyboard rather than as a number input, so Arabic digits are accepted (see ExperienceSchema)
 * and the field never steps on a scroll. Narrow: it holds two digits.
 */
function ExperienceField({ layout, state }: { layout: FieldsLayout; state: FieldState<string> }) {
	const t = useTranslations("profile");
	const message = useErrorMessage();
	return (
		<FieldFrame
			layout={layout}
			id="experience"
			label={t("fields.experience")}
			hint={t("hints.experience")}
			error={message(state.error)}
		>
			<div className="max-w-32">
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
			</div>
		</FieldFrame>
	);
}

/**
 * What they work with, strongest first, from our catalogue (searchCandidateSkills): the same
 * skills jobs ask for, so the two can be matched.
 */
function SkillsField({
	layout,
	state,
}: {
	layout: FieldsLayout;
	state: FieldState<ProfileForm["skills"]>;
}) {
	const t = useTranslations("profile");
	const message = useErrorMessage();
	return (
		<FieldFrame
			layout={layout}
			id="skills"
			label={t("fields.skills")}
			hint={t("hints.skills")}
			error={message(state.error)}
		>
			<SkillsInput
				id="skills"
				value={state.value}
				onChange={state.onChange}
				search={searchCandidateSkills}
				placeholder={t("placeholders.skills")}
				invalid={state.error !== undefined}
				saving={state.saving}
				saved={state.saved}
			/>
		</FieldFrame>
	);
}

/** Where they live, from our list of Egypt's places, as on a job's address. */
function PlaceField({
	layout,
	state,
}: {
	layout: FieldsLayout;
	state: FieldState<{ text: string; picked: ChosenLocation | null }>;
}) {
	const t = useTranslations("profile");
	const message = useErrorMessage();
	return (
		<FieldFrame
			layout={layout}
			id="location"
			label={t("fields.location")}
			error={message(state.error)}
		>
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
		</FieldFrame>
	);
}
