"use client";

/** The onboarding form a recruiter sets up their company with. */

import { useClerk } from "@clerk/nextjs";
import { safe } from "@xhire/common";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/common/button";
import { Field } from "@/components/common/field";
import { Form } from "@/components/common/form";
import { Input } from "@/components/common/input";
import { type Option, Select } from "@/components/common/select";
import {
	COMPANY_SIZES,
	type CompanySize,
	NEW_ORGANIZATION,
	ORGANIZATION_ERRORS,
	OrganizationSchema,
} from "@/components/organizations/schema";
import { useForm } from "@/hooks/form";
import { createOrganization } from "@/server/organizations";

/** The company's form, as each field reads and sets it. */
type CompanyForm = ReturnType<typeof useForm<typeof OrganizationSchema>>;

/**
 * A recruiter's company, at onboarding, as a card of Linear's (DESIGN.md §7): its name, website and
 * size, then its action at the end. The card sets the width, as a form alone shrinks to its fields
 * inside the page's centred column. Submitting creates its workspace (a Clerk organization) on their
 * behalf, makes it their active one, and takes them on to `next`: the page they signed up from, or
 * their jobs, which until launch send everyone without early access on to the waitlist.
 *
 *            Set up your company
 *   ╭─────────────────────────────────╮
 *   │ Company name   [Nile Labs     ] │
 *   │ Website        [https://…     ] │
 *   │ Company size   [11-50       ⌄ ] │
 *   │                       (Continue)│
 *   ╰─────────────────────────────────╯
 */
export function OrganizationForm({ next }: { next: string }) {
	const t = useTranslations("onboarding");
	const { setActive } = useClerk();
	const router = useRouter();
	const [failed, setFailed] = useState(false);

	/** The form, creating the workspace once valid; a failure leaves it to be sent again. */
	const form = useForm({
		schema: OrganizationSchema,
		defaults: NEW_ORGANIZATION,
		onSubmit: async (values) => {
			const created = await safe(async () => {
				const organization = await createOrganization(values);
				await setActive({ organization });
			});
			setFailed(created.errored());
			if (created.errored()) return;
			// `submitting` holds through this, so the form is not sent twice while the next page loads.
			router.replace(next);
		},
	});

	return (
		<div className="w-full max-w-[400px] rounded-[10px] bg-card p-4 shadow-card">
			<Form
				onSubmit={form.handleSubmit}
				noValidate
				busy={form.submitting}
				className="flex flex-col gap-4"
			>
				<NameField form={form} />
				<WebsiteField form={form} />
				<SizeField form={form} />
				<Failed show={failed} />
				<Button
					type="submit"
					track="create-company"
					busy={form.submitting}
					className="mt-2 self-end"
				>
					{t("submit")}
				</Button>
			</Form>
		</div>
	);
}

/** The company's name, as Clerk names its workspace. */
function NameField({ form }: { form: CompanyForm }) {
	const t = useTranslations("onboarding");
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
 * once typed, takes its own direction: "nilelabs.com" reads left to right from the left.
 */
function WebsiteField({ form }: { form: CompanyForm }) {
	const t = useTranslations("onboarding");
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
function SizeField({ form }: { form: CompanyForm }) {
	const t = useTranslations("onboarding");
	const message = useErrorMessage();
	const options: Option[] = COMPANY_SIZES.map((size) => ({
		value: size,
		label: t(`sizes.${size}`),
	}));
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
function toSize(value: string | null): CompanySize | null {
	const size = COMPANY_SIZES.find((candidate) => candidate === value);
	if (size === undefined) return null;
	return size;
}

/** Creating the workspace failed outright: the network, or Clerk. */
function Failed({ show }: { show: boolean }) {
	const t = useTranslations("onboarding.errors");
	if (!show) return null;
	return (
		<p role="alert" className="text-body-sm text-error">
			{t("failed")}
		</p>
	);
}

/** A field's error, as its message in the page's language. */
function useErrorMessage() {
	const t = useTranslations("onboarding.errors");
	return (message: string | undefined) => {
		const key = ORGANIZATION_ERRORS.find((error) => error === message);
		if (key === undefined) return undefined;
		return t(key);
	};
}
