"use client";

import { type OrgId, safeAsync } from "@xhire/common";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { GRANT_ERRORS, GrantFormSchema, MAX_GRANT_EGP, NEW_GRANT } from "@/components/admin/schema";
import { AmountInput } from "@/components/common/amount";
import { Button } from "@/components/common/button";
import { Field } from "@/components/common/field";
import { Form } from "@/components/common/form";
import { Input } from "@/components/common/input";
import { useForm } from "@/hooks/form";
import { grantCredit } from "@/server/admin";

type GrantForm = ReturnType<typeof useForm<typeof GrantFormSchema>>;

/**
 * Gives a company free credit: an amount in whole pounds and why. Once granted, the page
 * reloads its data, so the credit and the transaction show at once, and a fresh, empty form
 * takes this one's place (a new key), ready for the next grant.
 */
export function GrantForm({ companyId }: { companyId: OrgId }) {
	const router = useRouter();
	const [granted, setGranted] = useState(0);

	function onGranted() {
		setGranted((count) => count + 1);
		router.refresh();
	}

	return <Grant key={granted} companyId={companyId} onGranted={onGranted} />;
}

function Grant({ companyId, onGranted }: { companyId: OrgId; onGranted: () => void }) {
	const t = useTranslations("admin.grant");
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);

	const form = useForm({
		schema: GrantFormSchema,
		defaults: NEW_GRANT,
		onSubmit: async (values) => {
			setBusy(true);
			const granted = await safeAsync(() => grantCredit({ companyId, form: values }));
			setFailed(granted.errored());
			setBusy(false);
			if (granted.succeeded()) onGranted();
		},
	});

	return (
		<Form onSubmit={form.handleSubmit} noValidate busy={busy} className="flex flex-col gap-4">
			<AmountField form={form} />
			<NoteField form={form} />
			<Failed show={failed} />
			<Button type="submit" track="grant-credit" busy={busy} className="self-start">
				{t("submit")}
			</Button>
		</Form>
	);
}

function AmountField({ form }: { form: GrantForm }) {
	const t = useTranslations("admin.grant");
	const message = useErrorMessage();
	return (
		<Field id="amount" label={t("amount")} error={message(form.errors.amount)}>
			<AmountInput
				id="amount"
				value={form.state.amount}
				onChange={(value) => form.set("amount", value)}
				placeholder={t("amountPlaceholder")}
				aria-invalid={form.errors.amount !== undefined}
			/>
		</Field>
	);
}

function NoteField({ form }: { form: GrantForm }) {
	const t = useTranslations("admin.grant");
	const message = useErrorMessage();
	return (
		<Field id="note" label={t("note")} error={message(form.errors.note)}>
			<Input
				id="note"
				value={form.state.note}
				onChange={(event) => form.set("note", event.target.value)}
				placeholder={t("notePlaceholder")}
				aria-invalid={form.errors.note !== undefined}
			/>
		</Field>
	);
}

/** Granting failed outright: the network, or the server. */
function Failed({ show }: { show: boolean }) {
	const t = useTranslations("admin.grant.errors");
	if (!show) return null;
	return (
		<p role="alert" className="text-body-sm text-error">
			{t("failed")}
		</p>
	);
}

/** A field's error, as its message in the page's language. */
function useErrorMessage() {
	const t = useTranslations("admin.grant.errors");
	return (message: string | undefined) => {
		const key = GRANT_ERRORS.find((error) => error === message);
		if (key === undefined) return undefined;
		return t(key, { max: MAX_GRANT_EGP.toLocaleString("en-US") });
	};
}
