"use client";

/** A recruiter's name, onboarding's first step: the card, and the form that saves it. */

import { safe } from "@xhire/common";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { AuthCard } from "@/components/auth/card";
import { Button } from "@/components/common/button";
import { Field } from "@/components/common/field";
import { Form } from "@/components/common/form";
import { Input } from "@/components/common/input";
import { ToastAction } from "@/components/common/toaster";
import { NAME_ERRORS, NameFormSchema, NO_NAME } from "@/components/recruiters/schema";
import { useForm } from "@/hooks/form";

/** What the card draws the form from: its values, each field's error, and how it changes and sends. */
export type NameFormState = Pick<
	ReturnType<typeof useForm<typeof NameFormSchema>>,
	"state" | "errors" | "set" | "handleSubmit"
>;

/** A name part's field, by the form's key. */
type NamePart = "firstName" | "lastName";

/** What the browser fills each part with, by the part: firstName → "given-name". */
const AUTOCOMPLETE_BY_PART: Record<NamePart, string> = {
	firstName: "given-name",
	lastName: "family-name",
};

/** The form's id, which the failure toast's Try again sends it by. */
const FORM_ID = "name-form";

/** The id of the toast a failed save shows, so there is one at a time, gone once sent again. */
const FAILED_TOAST_ID = "save-name-failed";

/**
 * The recruiter's name, saving itself: once valid it saves it, then shows onboarding's next step
 * (the page again, now with a name). A field's error shows under it; the server failing shows as
 * a toast whose Try again sends the form again, its values kept. The action comes from the page
 * (server/recruiters.ts), so stories can stand in for it.
 */
export function NameForm({
	saveName,
}: {
	/** Saves the recruiter's name (server/recruiters.ts). */
	saveName(form: unknown): Promise<void>;
}) {
	const t = useTranslations("onboarding.name");
	const router = useRouter();

	const form = useForm({
		schema: NameFormSchema,
		defaults: NO_NAME,
		/**
		 * Saves the name once valid, then reads the page again, which shows the next step; a failure
		 * is a toast whose Try again sends the form again.
		 */
		onSubmit: async (values) => {
			toast.dismiss(FAILED_TOAST_ID);
			const saved = await safe(saveName(values));
			if (saved.errored()) {
				const retryButton = (
					<ToastAction form={FORM_ID} track="retry-save-name">
						{t("retry")}
					</ToastAction>
				);
				toast.error(t("errors.failed"), { id: FAILED_TOAST_ID, action: retryButton });
				return;
			}
			router.refresh();
		},
	});

	return <NameCard form={form} busy={form.submitting} />;
}

/**
 * The name as a card of Linear's (DESIGN.md §7), drawn from what it is handed: the first and last
 * names side by side, each with its error under it, then the button across the card.
 *
 *          Set up your account
 *       Your team sees this name.
 *   ╭─────────────────────────────────╮
 *   │ First name       Last name      │
 *   │ [Galal       ]   [Mohamed     ] │
 *   │ (            Continue          )│
 *   ╰─────────────────────────────────╯
 */
export function NameCard({
	form,
	busy,
}: {
	/** The form's values and errors, and how it changes and sends. */
	form: NameFormState;
	/** Saving, the button spinning. */
	busy: boolean;
}) {
	const t = useTranslations("onboarding.name");
	return (
		<AuthCard title={t("title")} description={t("description")}>
			<Form
				id={FORM_ID}
				onSubmit={form.handleSubmit}
				noValidate
				busy={busy}
				className="flex flex-col gap-4"
			>
				<div className="grid grid-cols-2 gap-2">
					<NamePartField form={form} part="firstName" />
					<NamePartField form={form} part="lastName" />
				</div>
				<Button type="submit" track="save-name" busy={busy} className="w-full">
					{t("submit")}
				</Button>
			</Form>
		</AuthCard>
	);
}

/** One part of the name: its label, its field, and its error under it. */
function NamePartField({
	form,
	part,
}: {
	/** The form the field is part of. */
	form: NameFormState;
	/** The part it edits, whose autocomplete is the browser's: given-name, family-name. */
	part: NamePart;
}) {
	const t = useTranslations("onboarding.name");
	const message = useErrorMessage();
	return (
		<Field id={part} label={t(`fields.${part}`)} error={message(form.errors[part])}>
			<Input
				id={part}
				autoComplete={AUTOCOMPLETE_BY_PART[part]}
				value={form.state[part]}
				onChange={(event) => form.set(part, event.target.value)}
				placeholder={t(`placeholders.${part}`)}
				aria-invalid={form.errors[part] !== undefined}
			/>
		</Field>
	);
}

/** A field's error, as its message in the page's language. */
function useErrorMessage() {
	const t = useTranslations("onboarding.name.errors");
	/** The message of a known error's key, none for no error or an unknown one: "tooLong" → "…". */
	return (message: string | undefined) => {
		const key = NAME_ERRORS.find((error) => error === message);
		if (key === undefined) return undefined;
		return t(key);
	};
}
