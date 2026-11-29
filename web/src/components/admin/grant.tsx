"use client";

import { type OrgId, safe } from "@xhire/common";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { GRANT_ERRORS, GrantFormSchema, MAX_GRANT_EGP, NEW_GRANT } from "@/components/admin/schema";
import { AmountInput } from "@/components/common/amount";
import { Button } from "@/components/common/button";
import { Field } from "@/components/common/field";
import { Input } from "@/components/common/input";
import { Modal, ModalNote } from "@/components/common/modal";
import { useForm } from "@/hooks/form";
import { grantCredit } from "@/server/admin";

/** Giving a company free credit from /admin (GrantCredit): a button, and the dialog it opens. */

/** The grant form, as the fields read and write it. */
type GrantFormState = ReturnType<typeof useForm<typeof GrantFormSchema>>;

/** What opens the dialog, and which company it gives credit to. */
type GrantCreditProps = {
	/** The company given the credit. */
	companyId: OrgId;
	/** Its name, the dialog's first crumb. */
	name: string;
};

/**
 * Gives a company free credit: a button in the navbar, at its size (sm, 24px), opening Linear's
 * narrow dialog, an amount in whole pounds and why. Once granted, the dialog closes and the page
 * reloads its data, so the credit and the transaction show at once, and a fresh, empty form takes
 * this one's place (a new key).
 *
 *   (Xhire) › Add credit                                ×
 *   Credit to add (EGP)   [5,000                     ]
 *   Why                   [Pilot: their first two jobs]
 *                                          (Add credit)
 */
export function GrantCredit({ companyId, name }: GrantCreditProps) {
	const t = useTranslations("admin.grant");
	const router = useRouter();
	/** Whether the dialog shows. */
	const [open, setOpen] = useState(false);
	/** How many grants were made here, the dialog's key, so each opens on a fresh form. */
	const [granted, setGranted] = useState(0);

	/** Closes on the new form, and reads the page again. */
	function onGranted() {
		setOpen(false);
		setGranted((count) => count + 1);
		router.refresh();
	}

	return (
		<>
			<Button variant="secondary" size="sm" track="open-grant-credit" onClick={() => setOpen(true)}>
				{t("submit")}
			</Button>
			<GrantDialog
				key={granted}
				companyId={companyId}
				name={name}
				open={open}
				onOpenChange={setOpen}
				onGranted={onGranted}
			/>
		</>
	);
}

/** The dialog's props. */
type GrantDialogProps = GrantCreditProps & {
	/** Whether it shows. */
	open: boolean;
	/** Told when it asks to open or close. */
	onOpenChange(open: boolean): void;
	/** Told once the credit is granted. */
	onGranted(): void;
};

/**
 * The dialog and its form: its two fields, why granting failed, and the way to send it, spinning while
 * it sends. The wait is the form's own (`submitting`): useForm sends inside a React transition, which
 * holds back any state set in it, so a flag of this dialog's would only show once it was over.
 */
function GrantDialog({ companyId, name, open, onOpenChange, onGranted }: GrantDialogProps) {
	const t = useTranslations("admin.grant");
	/** Whether the last grant failed outright, which the dialog says under its fields. */
	const [failed, setFailed] = useState(false);

	/** The form: grants once its values parse, and says whether that failed. */
	const form = useForm({
		schema: GrantFormSchema,
		defaults: NEW_GRANT,
		onSubmit: async (values) => {
			const granted = await safe(grantCredit({ companyId, form: values }));
			setFailed(granted.errored());
			if (granted.succeeded()) onGranted();
		},
	});

	return (
		<Modal
			open={open}
			onOpenChange={onOpenChange}
			crumbs={[name, t("submit")]}
			onSubmit={form.handleSubmit}
			busy={form.submitting}
			size="narrow"
			footer={
				<Button type="submit" track="grant-credit" busy={form.submitting}>
					{t("submit")}
				</Button>
			}
		>
			<div className="flex flex-col gap-4">
				<AmountField form={form} />
				<NoteField form={form} />
				<Failed show={failed} />
			</div>
		</Modal>
	);
}

/** How much to add, formatted as it is typed. */
function AmountField({
	form,
}: {
	/** The grant form the field reads and writes. */
	form: GrantFormState;
}) {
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

/** Why it is given, kept on the transaction. */
function NoteField({
	form,
}: {
	/** The grant form the field reads and writes. */
	form: GrantFormState;
}) {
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
function Failed({
	show,
}: {
	/** Whether the last grant failed. */
	show: boolean;
}) {
	const t = useTranslations("admin.grant.errors");
	if (!show) return null;
	return <ModalNote text={t("failed")} tone="error" />;
}

/**
 * A field's error, as its message in the page's language, the most a grant may be in Western
 * digits; none for a field without one:
 *   "tooLarge" → "Add at most 100,000 EGP at a time.";  undefined → undefined
 */
function useErrorMessage() {
	const t = useTranslations("admin.grant.errors");
	return (message: string | undefined) => {
		/** The schema's error, as one of the messages' keys; none for no error or an unknown one. */
		const key = GRANT_ERRORS.find((error) => error === message);
		if (key === undefined) return undefined;
		return t(key, { max: MAX_GRANT_EGP.toLocaleString("en-US") });
	};
}
