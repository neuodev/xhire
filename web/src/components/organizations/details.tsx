"use client";

import type { Organization } from "@xhire/db/schemas";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { z } from "zod";

import { track } from "@/analytics/client";
import { Input } from "@/components/common/input";
import { Select } from "@/components/common/select";
import { toSize, useErrorMessage, useSizeOptions } from "@/components/organizations/form";
import { OrganizationFormSchema } from "@/components/organizations/schema";
import { SettingField, SettingRow, SettingsSection } from "@/components/settings";
import { type FieldState, useAutosave } from "@/hooks/autosave";

/** A company's details as its form holds them: { name: "Xhire", website: "", size: "11-50" }. */
type Details = z.input<typeof OrganizationFormSchema>;

/** CompanyDetails' props. */
type Props = {
	/** The company the recruiter works in. */
	company: Organization;
	/** Whether the recruiter is its admin, who edits the details; a member reads them. */
	admin: boolean;
	/** Saves one detail: { name }, { website } or { size } (server/organizations.ts). */
	updateOrganization(detail: unknown): Promise<void>;
};

/**
 * The company's details in settings: its name, website and size, a row each. Its admins edit them
 * as the candidate's profile is edited, each field saving itself (useAutosave); its members read
 * them.
 *
 *   Details
 *   ╭──────────────────────────────────────────────╮
 *   │ Company name       [Xhire                  ] │
 *   │ Website            [https://xhire.net      ] │
 *   │ Company size       [11 to 50 employees   ⌄ ] │
 *   ╰──────────────────────────────────────────────╯
 */
export function CompanyDetails({ company, admin, updateOrganization }: Props) {
	if (!admin) return <DetailsText company={company} />;
	return <DetailsEditor company={company} updateOrganization={updateOrganization} />;
}

/** The details as fields, for an admin, each saving itself. */
function DetailsEditor({ company, updateOrganization }: Omit<Props, "admin">) {
	/** Each detail's field, starting from what the company has: no website is an empty field. */
	const stateByField: StateByField = {
		name: useDetail({ field: "name", initial: company.name, updateOrganization }),
		website: useDetail({ field: "website", initial: toText(company.website), updateOrganization }),
		size: useDetail({ field: "size", initial: company.size, updateOrganization }),
	};
	return <DetailFields fields={stateByField} />;
}

/** Each detail's state, by its field. */
export type StateByField = { [Field in keyof Details]: FieldState<Details[Field]> };

/**
 * StateByField's old name, kept only while details.stories.tsx still imports it.
 * @deprecated Use StateByField.
 */
export type DetailStates = StateByField;

/**
 * The details as fields, drawn from their states: an admin's, or a story's still. All three are a
 * link's width (256px), so a full address fits and their edges line up, and 32px high: the size's
 * select is as tall as the text fields beside it (size "md").
 */
export function DetailFields({
	fields,
}: {
	/** Each detail's value, error and saving state, by its field. */
	fields: StateByField;
}) {
	const t = useTranslations("organization");
	/** The sizes the select offers, each named in the page's language: "11 to 50 employees". */
	const sizes = useSizeOptions();
	return (
		<SettingsSection title={t("details")}>
			<TextField field="name" state={fields.name} autoComplete="organization" />
			<TextField field="website" state={fields.website} type="url" autoComplete="url" />
			<SettingField id="company-size" label={t("fields.size")} width="link" error={undefined}>
				<Select
					id="company-size"
					size="md"
					value={fields.size.value}
					options={sizes}
					onChange={(value) => fields.size.onChange(toSize(value))}
					track="company-size"
				/>
			</SettingField>
		</SettingsSection>
	);
}

/** The name's field, or the website's, its error under it. */
function TextField({
	field,
	state,
	type = "text",
	autoComplete,
}: {
	/** The detail it edits. */
	field: "name" | "website";
	/** Its value, error and saving state. */
	state: FieldState<string>;
	/** The input's type: url for the website, so the browser offers addresses. */
	type?: "text" | "url";
	/** What the browser may fill it with: "organization", "url". */
	autoComplete: string;
}) {
	const t = useTranslations("organization");
	const message = useErrorMessage();
	/** The input's id, which its label points at: "website" → "company-website". */
	const id = `company-${field}`;
	return (
		<SettingField id={id} label={t(`fields.${field}`)} width="link" error={message(state.error)}>
			<Input
				id={id}
				type={type}
				autoComplete={autoComplete}
				value={state.value}
				onChange={(event) => state.onChange(event.target.value)}
				placeholder={t(`placeholders.${field}`)}
				aria-invalid={state.error !== undefined}
				saving={state.saving}
				saved={state.saved}
			/>
		</SettingField>
	);
}

/**
 * One detail saving itself, checked as the company's form checks it, then saved alone. A new name
 * reads the page again, so the sidebar's switcher shows it; nothing else shows the details.
 */
function useDetail<Field extends keyof Details>({
	field,
	initial,
	updateOrganization,
}: {
	/** The detail it saves. */
	field: Field;
	/** What the company has now. */
	initial: Details[Field];
	/** Saves one detail (server/organizations.ts). */
	updateOrganization: Props["updateOrganization"];
}) {
	const t = useTranslations("organization.errors");
	const router = useRouter();
	return useAutosave({
		initial,
		schema: OrganizationFormSchema.shape[field],
		/** Saves the detail alone, { website: "https://xhire.net" }, then a name reads the page again. */
		save: async (value) => {
			await updateOrganization({ [field]: value });
			track("company-updated", { field });
			if (field === "name") router.refresh();
			return null;
		},
		failed: t("failed"),
	});
}

/** A website as its field holds it: none is an empty field. */
function toText(
	/** The company's website; null for none. */
	website: string | null,
): string {
	if (website === null) return "";
	return website;
}

/** The details as text, for a member; no website row when the company has none. */
function DetailsText({
	company,
}: {
	/** The company the member works in. */
	company: Organization;
}) {
	const t = useTranslations("organization");
	return (
		<SettingsSection title={t("details")}>
			<SettingRow label={t("fields.name")}>
				<Value>{company.name}</Value>
			</SettingRow>
			<WebsiteText website={company.website} />
			<SettingRow label={t("fields.size")}>
				<Value>{t(`sizes.${company.size}`)}</Value>
			</SettingRow>
		</SettingsSection>
	);
}

/** The website's row, for a company that gave one. */
function WebsiteText({
	website,
}: {
	/** The company's website; null for none. */
	website: string | null;
}) {
	const t = useTranslations("organization.fields");
	if (website === null) return null;
	return (
		<SettingRow label={t("website")}>
			<Value>{website}</Value>
		</SettingRow>
	);
}

/** A detail's value at its row's end, read in its own direction: "Xhire" reads left to right in Arabic too. */
function Value({
	children,
}: {
	/** The detail's value: "Xhire", "https://xhire.net". */
	children: string;
}) {
	return (
		<span dir="auto" className="min-w-0 truncate text-menu text-body">
			{children}
		</span>
	);
}
