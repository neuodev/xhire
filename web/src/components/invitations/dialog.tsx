"use client";

import { safe } from "@xhire/common";
import { MAX_PENDING_INVITATIONS } from "@xhire/db/schemas";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { track } from "@/analytics/client";
import { useFieldError } from "@/components/auth/errors";
import { Button } from "@/components/common/button";
import { FieldError } from "@/components/common/field";
import { Input } from "@/components/common/input";
import { Modal } from "@/components/common/modal";
import { type InviteForm, type InviteResult, InviteSchema } from "@/components/invitations/schema";
import { RolePicker } from "@/components/members/role";
import { useForm } from "@/hooks/form";

/** The dialog's form as it opens: no email yet, joining as a member. */
const NEW_INVITE: InviteForm = { email: "", role: "member" };

/** The most invitations waiting at once, as the toast says it: "50". */
const MAX_PENDING = MAX_PENDING_INVITATIONS.toLocaleString("en-US");

/** The invite action, as the page hands it down (server/invitations.ts). */
type Invite = (form: InviteForm) => Promise<InviteResult>;

/** What the dialog draws from the form, as useForm gives it. */
export type InviteFormState = Pick<
	ReturnType<typeof useForm<typeof InviteSchema>>,
	"state" | "errors" | "submitting" | "set" | "handleSubmit"
>;

/**
 * Invites someone to the company, for its admins: the Invite button beside Members, and its
 * dialog. Once sent, the dialog closes, a toast says so, the page reads the new row, and a fresh
 * form takes this one's place (a new key).
 */
export function InviteMember({
	show,
	company,
	invite,
}: {
	/** Whether the viewer is an admin, who invites. */
	show: boolean;
	company: string;
	invite: Invite;
}) {
	const t = useTranslations("settings.company.invitations");
	const router = useRouter();
	const [open, setOpen] = useState(false);
	const [sent, setSent] = useState(0);
	if (!show) return null;

	/** Closes on a fresh form, and reads the page again. */
	function onSent() {
		setOpen(false);
		setSent((count) => count + 1);
		router.refresh();
	}

	return (
		<>
			<Button size="sm" track="invite" onClick={() => setOpen(true)}>
				{t("invite")}
			</Button>
			<InviteSender
				key={sent}
				open={open}
				onOpenChange={setOpen}
				company={company}
				invite={invite}
				onSent={onSent}
			/>
		</>
	);
}

/**
 * Sends the dialog's invitation. An email of the company's members is marked under its field; the
 * server failing is a toast, the dialog staying open with what was typed, Send invite trying again.
 */
function InviteSender({
	open,
	onOpenChange,
	company,
	invite,
	onSent,
}: {
	open: boolean;
	onOpenChange(open: boolean): void;
	company: string;
	invite: Invite;
	onSent(): void;
}) {
	const t = useTranslations("settings.company.invitations");
	const auth = useTranslations("auth");
	const form = useForm({ schema: InviteSchema, defaults: NEW_INVITE, onSubmit: send });

	/** Sends it, then closes; any refusal stays in the dialog, to correct and send again. */
	async function send(values: InviteForm): Promise<void> {
		const invitation = InviteSchema.parse(values);
		const sending = await safe(invite(invitation));
		if (sending.errored()) return void toast.error(t("sendFailed"));
		const result = sending.unwrap();
		if (result === "already-member") return form.fail({ email: result });
		if (result === "limited") return void toast.error(auth("limited"));
		if (result === "full") return void toast.error(t("full", { max: MAX_PENDING }));
		track("invitation-sent", { role: invitation.role });
		toast.success(t("sent", { email: invitation.email }));
		onSent();
	}

	return <InviteDialog open={open} onOpenChange={onOpenChange} company={company} form={form} />;
}

/**
 * The dialog, drawn from the form it is handed, so a story can draw each state as it is: Linear's
 * narrow modal, its crumbs naming it, then one row of the email and its role, the email's error
 * under it, and Send invite. The crumbs and the sample say what goes in, so neither is labelled on
 * screen.
 *
 *   (Xhire) › Invite member                         ×
 *   [omar@xhire.net                      ]  Member ⌄
 *                                        (Send invite)
 */
export function InviteDialog({
	open,
	onOpenChange,
	company,
	form,
}: {
	open: boolean;
	onOpenChange(open: boolean): void;
	company: string;
	form: InviteFormState;
}) {
	const t = useTranslations("settings.company.invitations");
	const auth = useTranslations("auth");
	const email = useRef<HTMLInputElement>(null);
	const message = useEmailError(company);
	return (
		<Modal
			open={open}
			onOpenChange={onOpenChange}
			crumbs={[company, t("title")]}
			onSubmit={form.handleSubmit}
			busy={form.submitting}
			initialFocus={email}
			size="narrow"
			footer={
				<Button type="submit" track="send-invite" busy={form.submitting}>
					{t("send")}
				</Button>
			}
		>
			<div className="flex items-center gap-2">
				<Input
					ref={email}
					type="email"
					autoComplete="off"
					aria-label={auth("email")}
					value={form.state.email}
					onChange={(event) => form.set("email", event.target.value)}
					placeholder={auth("emailSample")}
					aria-invalid={form.errors.email !== undefined}
				/>
				<RolePicker
					role={form.state.role}
					onPick={(role) => form.set("role", role)}
					track="invite-role"
				/>
			</div>
			<FieldError message={message(form.errors.email)} />
		</Modal>
	);
}

/** The email's error as its message: one of the company's members, or sign-up's own. */
function useEmailError(company: string) {
	const t = useTranslations("settings.company.invitations");
	const fieldError = useFieldError();
	return (key: string | undefined) => {
		if (key === "already-member") return t("already", { company });
		return fieldError(key);
	};
}
