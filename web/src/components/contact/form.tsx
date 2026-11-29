"use client";

/** /contact's form: the card until its message is sent, then where the reply goes. */

import { safe } from "@xhire/common";
import { MAX_USER_NAME_LENGTH } from "@xhire/db/schemas";
import { cva } from "class-variance-authority";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { track } from "@/analytics/client";
import { AuthButton, AuthCard } from "@/components/auth/card";
import { EmailField } from "@/components/auth/email";
import { Button } from "@/components/common/button";
import { Field } from "@/components/common/field";
import { Form } from "@/components/common/form";
import { control, Input, textDirection } from "@/components/common/input";
import { StatusIcon } from "@/components/common/status";
import { ToastAction } from "@/components/common/toaster";
import {
	CONTACT_ERRORS,
	type ContactForm,
	type ContactResult,
	ContactSchema,
	MAX_MESSAGE_LENGTH,
} from "@/components/contact/schema";
import { useForm } from "@/hooks/form";

/** What the card draws the form from: its values, each field's error, and how it changes and sends. */
export type ContactFormState = Pick<
	ReturnType<typeof useForm<typeof ContactSchema>>,
	"state" | "errors" | "set" | "handleSubmit"
>;

/** The form's id, which the failure toast's Try again sends it by. */
const FORM_ID = "contact-form";

/** The id of the toast a failed send shows, so there is one at a time, gone once sent again. */
const FAILED_TOAST_ID = "send-message-failed";

/**
 * The contact form, sending itself (server/contact.ts, from the page, so stories can stand in for
 * it). A field's error shows under it; the server failing or limiting shows as a toast, the values
 * kept. Once sent, it says where the reply goes, and Send another clears the message alone.
 */
export function Contact({
	defaults,
	sendMessage,
}: {
	/** Empty, or the name and email of whoever is signed in. */
	defaults: ContactForm;
	sendMessage(form: unknown): Promise<ContactResult>;
}) {
	const t = useTranslations("contact");
	/** The email the reply goes to, as sent; null until it is. */
	const [sentTo, setSentTo] = useState<string | null>(null);

	const form = useForm({
		schema: ContactSchema,
		defaults,
		onSubmit: async (values) => {
			toast.dismiss(FAILED_TOAST_ID);
			const sending = await safe(sendMessage(values));
			if (sending.errored()) {
				const retryButton = (
					<ToastAction form={FORM_ID} track="retry-send-message">
						{t("retry")}
					</ToastAction>
				);
				toast.error(t("errors.failed"), { id: FAILED_TOAST_ID, action: retryButton });
				return;
			}
			if (sending.unwrap() === "limited") return void toast.error(t("errors.limited"));
			track("message-sent", {});
			setSentTo(values.email);
		},
	});

	/** Back to the form for another message, from the same name and email. */
	function writeAnother() {
		form.reset({ ...form.state, message: "" });
		setSentTo(null);
	}

	if (sentTo !== null) return <Sent email={sentTo} onAnother={writeAnother} />;
	return <ContactCard form={form} busy={form.submitting} />;
}

/**
 * The form as a card of Linear's (DESIGN.md §7), drawn from what it is handed, as sign-in's:
 *
 *                 Contact us
 *    We read every message and reply by email.
 *   ╭──────────────────────────────────────╮
 *   │ Name                                 │
 *   │ [Galal Mohamed                     ] │
 *   │ Email                                │
 *   │ [galal@xhire.net                   ] │
 *   │ Message                              │
 *   │ [We're hiring 3 Backend engineers… ] │
 *   │                           80 / 2,000 │
 *   │ (               Send               ) │
 *   ╰──────────────────────────────────────╯
 */
export function ContactCard({
	form,
	busy,
}: {
	form: ContactFormState;
	/** Sending, the button spinning. */
	busy: boolean;
}) {
	const t = useTranslations("contact");
	return (
		<AuthCard title={t("title")} description={t("description")}>
			<Form
				id={FORM_ID}
				onSubmit={form.handleSubmit}
				noValidate
				busy={busy}
				className="flex flex-col gap-3"
			>
				<NameField form={form} />
				<EmailField
					value={form.state.email}
					error={form.errors.email}
					focused={false}
					onChange={(email) => form.set("email", email)}
				/>
				<MessageField form={form} />
				<Website form={form} />
				<Button type="submit" track="send-message" busy={busy} className="w-full">
					{t("send")}
				</Button>
			</Form>
		</AuthCard>
	);
}

/** Their name; the input stops at the longest one we keep. */
function NameField({ form }: { form: ContactFormState }) {
	const t = useTranslations("contact");
	const message = useErrorMessage();
	return (
		<Field id="name" label={t("fields.name")} error={message(form.errors.name)}>
			<Input
				id="name"
				autoComplete="name"
				maxLength={MAX_USER_NAME_LENGTH}
				value={form.state.name}
				onChange={(event) => form.set("name", event.target.value)}
				placeholder={t("placeholders.name")}
				aria-invalid={form.errors.name !== undefined}
			/>
		</Field>
	);
}

/**
 * The message, growing with what is typed up to 200px, then scrolling. Its count shows once
 * something is typed; it may go past the limit, so what is too much stays in view to cut.
 */
function MessageField({ form }: { form: ContactFormState }) {
	const t = useTranslations("contact");
	const message = useErrorMessage();
	const value = form.state.message;
	return (
		<Field id="message" label={t("fields.message")} error={message(form.errors.message)}>
			<textarea
				id="message"
				dir={textDirection(value)}
				value={value}
				onChange={(event) => form.set("message", event.target.value)}
				placeholder={t("placeholders.message")}
				aria-invalid={form.errors.message !== undefined}
				className={control({
					className: "field-sizing-content max-h-50 min-h-28 resize-none py-1.5",
				})}
			/>
			<Count length={value.trim().length} />
		</Field>
	);
}

/** A count's colour: grey within the limit, red past it. */
const count = cva("self-end text-body-sm tabular-nums", {
	variants: { over: { true: "text-error", false: "text-mute" } },
});

/**
 * The message's length against the limit, as it is sent, trimmed, in Western digits:
 * "2,140 / 2,000"; none while empty.
 */
function Count({ length }: { length: number }) {
	const format = useFormatter();
	if (length === 0) return null;
	const number = (value: number) => format.number(value, { numberingSystem: "latn" });
	return (
		<p dir="ltr" className={count({ over: length > MAX_MESSAGE_LENGTH })}>
			{number(length)} / {number(MAX_MESSAGE_LENGTH)}
		</p>
	);
}

/**
 * A field people never see or reach, which only bots fill (ContactSchema), named as a real one
 * would be, as a bot fills the fields it finds by their names.
 */
function Website({ form }: { form: ContactFormState }) {
	return (
		<input
			name="website"
			aria-hidden
			tabIndex={-1}
			autoComplete="off"
			value={form.state.website}
			onChange={(event) => form.set("website", event.target.value)}
			className="sr-only"
		/>
	);
}

/**
 * The name's or the message's error, as its message in the page's language; only the message can
 * be too long: "tooLong" → "2,000 characters at most."
 */
function useErrorMessage() {
	const t = useTranslations("contact.errors");
	const format = useFormatter();
	return (message: string | undefined) => {
		const key = CONTACT_ERRORS.find((error) => error === message);
		if (key === undefined) return undefined;
		return t(key, { max: format.number(MAX_MESSAGE_LENGTH, { numberingSystem: "latn" }) });
	};
}

/** The message went: where the reply goes, and the way to write another. */
export function Sent({ email, onAnother }: { email: string; onAnother(): void }) {
	const t = useTranslations("contact.sent");
	return (
		<div className="flex max-w-[360px] flex-col items-center gap-4 text-center">
			<StatusIcon status="done" size="md" />
			<header className="flex flex-col gap-1">
				<h1 className="text-title text-ink">{t("title")}</h1>
				<p className="text-menu text-tertiary wrap-anywhere">{t("description", { email })}</p>
			</header>
			<AuthButton track="send-another" onClick={onAnother}>
				{t("another")}
			</AuthButton>
		</div>
	);
}
