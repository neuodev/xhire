"use client";

/** /join's content: the dot matrix over the waitlist's form, or over the place they joined. */
import { safe } from "@xhire/common";
import type { ReceivedInvitation } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { track } from "@/analytics/client";
import { Button } from "@/components/common/button";
import { Field, FieldError } from "@/components/common/field";
import { Form } from "@/components/common/form";
import { Input } from "@/components/common/input";
import { InvitationLines } from "@/components/invitations/line";
import { Matrix } from "@/components/join/matrix";
import { JOIN_ERRORS, JoinSchema, NEW_JOIN } from "@/components/join/schema";
import { useForm } from "@/hooks/form";
import { acceptInvitation } from "@/server/organizations";
import { joinWaitlist } from "@/server/waitlist";

/** The waitlist's form, as each field reads and sets it. */
type JoinForm = ReturnType<typeof useForm<typeof JoinSchema>>;

/**
 * The page's body. It opens `joined` for a recruiter already waiting (see app/join/page.tsx), with
 * the invitations waiting for them under it, and turns joined once their entry is saved. The
 * content keeps the form's height after it, so the art stays put. On phones the art is drawn wider
 * than the screen, its centre in view, so the mark stays large.
 */
export function Join({
	joined: initially,
	invitations,
}: {
	/** Whether the recruiter is already on the waitlist as the page opens. */
	joined: boolean;
	/** The invitations waiting for their email, shown once they joined. */
	invitations: ReceivedInvitation[];
}) {
	/** Whether they are on the waitlist: as the page opened, then true once their entry is saved. */
	const [joined, setJoined] = useState(initially);

	return (
		<main
			data-public
			className="flex flex-1 flex-col items-center justify-center overflow-x-clip px-4 pt-4 pb-12"
		>
			<Matrix
				joined={joined}
				className="mb-2 -mx-[45%] w-[190%] max-w-none sm:mx-0 sm:w-full sm:max-w-270"
			/>
			<div className="flex min-h-72 w-full flex-col items-center text-center">
				<Content joined={joined} invitations={invitations} onJoin={() => setJoined(true)} />
			</div>
		</main>
	);
}

/** The form until they join, then their place on the waitlist. */
function Content({
	joined,
	invitations,
	onJoin,
}: {
	/** Whether they are on the waitlist. */
	joined: boolean;
	/** The invitations waiting for their email, under their place once joined. */
	invitations: ReceivedInvitation[];
	/** Told once their entry is saved. */
	onJoin: () => void;
}) {
	if (joined) return <Joined invitations={invitations} />;
	return <Waitlist onJoin={onJoin} />;
}

/**
 * Why there is a waitlist, and the email and LinkedIn to join it with. Saving them failing (the
 * network, or the database) leaves the form to be sent again.
 */
function Waitlist({
	onJoin,
}: {
	/** Told once their entry is saved. */
	onJoin: () => void;
}) {
	const t = useTranslations();
	/** Whether the last save failed outright, which the form says above its button. */
	const [failed, setFailed] = useState(false);

	/** The form, which saves the entry, then says they joined; a failure keeps it to send again. */
	const form = useForm({
		schema: JoinSchema,
		defaults: NEW_JOIN,
		onSubmit: async (values) => {
			const joined = await safe(joinWaitlist(values));
			setFailed(joined.errored());
			if (joined.errored()) return;
			track("waitlist-joined", {});
			onJoin();
		},
	});

	return (
		<>
			<Heading title={t("join.title")} description={t("join.description")} />
			<div className="mt-8 w-full max-w-sm">
				<Form
					onSubmit={form.handleSubmit}
					noValidate
					busy={form.submitting}
					className="flex flex-col gap-3"
				>
					<EmailField form={form} />
					<LinkedinField form={form} />
					<Failed show={failed} />
					<Button
						type="submit"
						size="lg"
						track="join-waitlist"
						busy={form.submitting}
						className="mt-1"
					>
						{t("home.cta")}
					</Button>
				</Form>
			</div>
		</>
	);
}

/**
 * Their work email. Its sample, galal@xhire.net, says what goes in, so its label is for screen
 * readers alone, as LinkedIn's is.
 */
function EmailField({
	form,
}: {
	/** The waitlist's form, which the field reads and sets. */
	form: JoinForm;
}) {
	const t = useTranslations("join");
	const message = useErrorMessage("email");
	return (
		<Field id="email" label={t("fields.email")} hideLabel error={message(form.errors.email)}>
			<Input
				id="email"
				look="pill"
				aria-label={t("fields.email")}
				type="email"
				autoComplete="email"
				value={form.state.email}
				onChange={(event) => form.set("email", event.target.value)}
				placeholder={t("placeholders.email")}
				aria-invalid={form.errors.email !== undefined}
			/>
		</Field>
	);
}

/** Their LinkedIn profile, as its link or its username. */
function LinkedinField({
	form,
}: {
	/** The waitlist's form, which the field reads and sets. */
	form: JoinForm;
}) {
	const t = useTranslations("join");
	const message = useErrorMessage("linkedin");
	return (
		<Field
			id="linkedin"
			label={t("fields.linkedin")}
			hideLabel
			error={message(form.errors.linkedin)}
		>
			<Input
				id="linkedin"
				look="pill"
				aria-label={t("fields.linkedin")}
				type="url"
				value={form.state.linkedin}
				onChange={(event) => form.set("linkedin", event.target.value)}
				placeholder={t("placeholders.linkedin")}
				aria-invalid={form.errors.linkedin !== undefined}
			/>
		</Field>
	);
}

/** Saving them failed outright: the network, or the database. */
function Failed({
	show,
}: {
	/** Whether the last save failed; nothing shows when not. */
	show: boolean;
}) {
	const t = useTranslations("join.errors");
	if (!show) return null;
	return <FieldError message={t("failed")} />;
}

/**
 * A field's error, as its message in the page's language, from the key the form keeps; none for a
 * key that is not one of JOIN_ERRORS:
 *   ("email", "required") → join.errors.email.required, "Enter your work email."
 *   ("email", "too-long") → undefined, as JOIN_ERRORS has no such key
 *   ("email", undefined)  → undefined
 */
function useErrorMessage(field: "email" | "linkedin") {
	const t = useTranslations("join.errors");
	return (message: string | undefined) => {
		/** The key, when it is one of JOIN_ERRORS: "required" → "required"; "too-long" → undefined. */
		const key = JOIN_ERRORS.find((error) => error === message);
		if (key === undefined) return undefined;
		return t(`${field}.${key}`);
	};
}

/**
 * Their place on the waitlist, rising into focus as the last ripple rolls out, and the invitations
 * waiting for them under it.
 */
function Joined({
	invitations,
}: {
	/** The invitations waiting for their email, a line each. */
	invitations: ReceivedInvitation[];
}) {
	const t = useTranslations("join.joined");
	return (
		<div className="flex max-w-full animate-arrive flex-col items-center motion-reduce:animate-none">
			<Heading title={t("title")} description={t("description")} />
			<InvitationLines invitations={invitations} acceptInvitation={acceptInvitation} />
		</div>
	);
}

/** The page's title, and the line under it. */
function Heading({
	title,
	description,
}: {
	/** The page's title. */
	title: string;
	/** The line under it. */
	description: string;
}) {
	return (
		<>
			<h1 className="text-balance text-heading-lg text-ink sm:text-display-xl sm:leading-[1.2]">
				{title}
			</h1>
			<p className="mt-4 max-w-md text-balance text-body-lg text-body">{description}</p>
		</>
	);
}
