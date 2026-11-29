"use client";

/** A company's form, at onboarding and New company: the card, and the form that sends it. */

import { safe } from "@xhire/common";
import { COMPANY_SIZES, type CompanySize } from "@xhire/db/schemas";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { toast } from "sonner";

import { track } from "@/analytics/client";
import { AuthCard } from "@/components/auth/card";
import { Button } from "@/components/common/button";
import { Field } from "@/components/common/field";
import { Form } from "@/components/common/form";
import { Input } from "@/components/common/input";
import { type Option, Select } from "@/components/common/select";
import { ToastAction } from "@/components/common/toaster";
import {
	NEW_ORGANIZATION,
	ORGANIZATION_ERRORS,
	OrganizationFormSchema,
} from "@/components/organizations/schema";
import { useForm } from "@/hooks/form";

/** What the card draws the form from: its values, each field's error, and how it changes and sends. */
export type OrganizationFormState = Pick<
	ReturnType<typeof useForm<typeof OrganizationFormSchema>>,
	"state" | "errors" | "set" | "handleSubmit"
>;

/**
 * What the page says the form is for: its title, the line under it, and its button; and what goes
 * under the card, such as onboarding's way back to its invitations.
 */
type Copy = {
	/** The card's title: "Set up your company". */
	title: string;
	/** The line under it; none for no line. */
	description?: string;
	/** The button's label: "Save and continue". */
	submit: string;
	/** What goes under the card; none for nothing. */
	foot?: ReactNode;
};

/** The form's id, which the failure toast's Try again sends it by. */
const FORM_ID = "company-form";

/** The id of the toast a failed save shows, so there is one at a time, gone once sent again. */
const FAILED_TOAST_ID = "save-company-failed";

/**
 * The company's form, sending itself: once valid it sets the company up with the recruiter as its
 * admin, moves this browser into it, and goes on to `next`. A field's error shows under it; the
 * server failing shows as a toast whose Try again sends the form again, its values kept. The
 * action comes from the page (server/organizations.ts), so stories can stand in for it.
 */
export function OrganizationForm({
	next,
	createOrganization,
	...copy
}: Copy & {
	/** Where the recruiter goes once the company is set up: their jobs, or the page they came from. */
	next: string;
	/** Sets the company up, with the recruiter its admin (server/organizations.ts). */
	createOrganization(form: unknown): Promise<void>;
}) {
	const t = useTranslations("organization");
	const router = useRouter();

	const form = useForm({
		schema: OrganizationFormSchema,
		defaults: NEW_ORGANIZATION,
		/**
		 * Sets the company up once valid, then goes on; a failure is a toast whose Try again sends
		 * the form again.
		 */
		onSubmit: async (values) => {
			toast.dismiss(FAILED_TOAST_ID);
			const created = await safe(createOrganization(values));
			if (created.errored()) {
				const retryButton = (
					<ToastAction form={FORM_ID} track="retry-create-company">
						{t("retry")}
					</ToastAction>
				);
				toast.error(t("errors.failed"), { id: FAILED_TOAST_ID, action: retryButton });
				return;
			}
			track("company-created", {});
			// `submitting` holds through this, so the form is not sent twice while the next page loads.
			router.replace(next);
		},
	});

	return <OrganizationCard {...copy} form={form} busy={form.submitting} />;
}

/**
 * The company's form as a card of Linear's (DESIGN.md §7), drawn from what it is handed: its name,
 * website and size, each with its error under it, then the button across the card, as sign-in's
 * and the name step's.
 *
 *            Set up your company
 *   ╭─────────────────────────────────╮
 *   │ Company name                    │
 *   │ [Xhire                        ] │
 *   │ Website                         │
 *   │ [https://xhire.net            ] │
 *   │ Company size                    │
 *   │ [11 to 50 employees         ⌄ ] │
 *   │ (       Save and continue     ) │
 *   ╰─────────────────────────────────╯
 */
export function OrganizationCard({
	title,
	description,
	submit,
	foot,
	form,
	busy,
}: Copy & {
	/** The form's values and errors, and how it changes and sends. */
	form: OrganizationFormState;
	/** Sending, the button spinning. */
	busy: boolean;
}) {
	return (
		<AuthCard title={title} description={description} foot={foot}>
			<Form
				id={FORM_ID}
				onSubmit={form.handleSubmit}
				noValidate
				busy={busy}
				className="flex flex-col gap-4"
			>
				<NameField form={form} />
				<WebsiteField form={form} />
				<SizeField form={form} />
				<Button type="submit" track="create-company" busy={busy} className="w-full">
					{submit}
				</Button>
			</Form>
		</AuthCard>
	);
}

/** The company's name. */
function NameField({
	form,
}: {
	/** The form the field is part of. */
	form: OrganizationFormState;
}) {
	const t = useTranslations("organization");
	const message = useErrorMessage();
	return (
		<Field id="name" label={t("fields.name")} error={message(form.errors.name)}>
			<Input
				id="name"
				autoComplete="organization"
				value={form.state.name}
				onChange={(event) => form.set("name", event.target.value)}
				placeholder={t("placeholders.name")}
				aria-invalid={form.errors.name !== undefined}
			/>
		</Field>
	);
}

/**
 * Like every Input, the placeholder follows the page (on the right in Arabic) and the website,
 * once typed, takes its own direction: "xhire.net" reads left to right from the left.
 */
function WebsiteField({
	form,
}: {
	/** The form the field is part of. */
	form: OrganizationFormState;
}) {
	const t = useTranslations("organization");
	const message = useErrorMessage();
	return (
		<Field id="website" label={t("fields.website")} error={message(form.errors.website)}>
			<Input
				id="website"
				type="url"
				autoComplete="url"
				value={form.state.website}
				onChange={(event) => form.set("website", event.target.value)}
				placeholder={t("placeholders.website")}
				aria-invalid={form.errors.website !== undefined}
			/>
		</Field>
	);
}

/** The company's size, picked from its ranges; 11-50 as the sample. */
function SizeField({
	form,
}: {
	/** The form the field is part of. */
	form: OrganizationFormState;
}) {
	const t = useTranslations("organization");
	const message = useErrorMessage();
	const options = useSizeOptions();
	return (
		<Field id="size" label={t("fields.size")} error={message(form.errors.size)}>
			<Select
				id="size"
				size="md"
				value={form.state.size}
				options={options}
				placeholder={options.find((option) => option.value === "11-50")}
				onChange={(value) => form.set("size", toSize(value))}
				invalid={form.errors.size !== undefined}
			/>
		</Field>
	);
}

/** The size a picked option stands for; null while none is picked. */
export function toSize(
	/** The option's value: "11-50"; null for none. */
	value: string | null,
): CompanySize | null {
	const size = COMPANY_SIZES.find((candidate) => candidate === value);
	if (size === undefined) return null;
	return size;
}

/** A company's sizes as a select lists them, in the page's language: "11 to 50 employees". */
export function useSizeOptions(): Option[] {
	const t = useTranslations("organization.sizes");
	return COMPANY_SIZES.map((size) => ({ value: size, label: t(size) }));
}

/** A field's error, as its message in the page's language. */
export function useErrorMessage() {
	const t = useTranslations("organization.errors");
	/** The message of a known error's key, none for no error or an unknown one: "url" → "…". */
	return (message: string | undefined) => {
		const key = ORGANIZATION_ERRORS.find((error) => error === message);
		if (key === undefined) return undefined;
		return t(key);
	};
}
