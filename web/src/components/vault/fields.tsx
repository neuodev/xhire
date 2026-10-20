"use client";

import { useTranslations } from "next-intl";
import type { ComponentProps } from "react";

import { Button } from "@/components/common/button";
import { Field } from "@/components/common/field";
import { Input } from "@/components/common/input";
import { VAULT_ERRORS } from "@/components/vault/schema";

/**
 * The parts the vault's forms share: a text field with its label, error and a hint, the line
 * saying why saving failed, and the form's buttons.
 */

/** A field's error, from its schema, as its message in the page's language. */
export function useErrorMessage() {
	const t = useTranslations("admin.vault.errors");
	return (message: string | undefined) => {
		const key = VAULT_ERRORS.find((error) => error === message);
		if (key === undefined) return undefined;
		return t(key);
	};
}

/**
 * A labelled text field. `code` sets it in mono, left to right, for what goes in an env file (a
 * name, a value), whatever the page's direction.
 */
export function TextField({
	id,
	label,
	error,
	hint,
	code,
	onValue,
	...input
}: Omit<ComponentProps<"input">, "onChange"> & {
	id: string;
	label: string;
	error: string | undefined;
	hint?: string;
	code?: boolean;
	onValue(value: string): void;
}) {
	return (
		<Field id={id} label={label} error={error}>
			<Input
				id={id}
				dir={code === true ? "ltr" : undefined}
				className={code === true ? "font-mono" : undefined}
				autoComplete="off"
				spellCheck={false}
				aria-invalid={error !== undefined}
				onChange={(event) => onValue(event.target.value)}
				{...input}
			/>
			<Hint text={hint} />
		</Field>
	);
}

function Hint({ text }: { text: string | undefined }) {
	if (text === undefined) return null;
	return <p className="text-body-sm text-mute">{text}</p>;
}

/** Why the form could not be saved, when it could not; nothing otherwise. */
export function Failure({ message }: { message: string | null }) {
	if (message === null) return null;
	return (
		<p role="alert" className="text-body-sm text-error">
			{message}
		</p>
	);
}

/**
 * The form's buttons, at its end: cancel, then the one sending it, spinning while it sends
 * (`busy`). `disabled` holds the send while the form is not ready to go.
 */
export function FormActions({
	label,
	track,
	busy,
	disabled,
	onCancel,
	danger,
}: {
	label: string;
	track: string;
	busy: boolean;
	disabled?: boolean;
	onCancel(): void;
	danger?: boolean;
}) {
	const t = useTranslations("admin.vault");
	return (
		<div className="flex justify-end gap-2">
			<Button variant="ghost" track={`cancel-${track}`} onClick={onCancel}>
				{t("cancel")}
			</Button>
			<Button
				type="submit"
				variant={danger === true ? "danger" : "primary"}
				track={track}
				busy={busy}
				disabled={disabled}
			>
				{label}
			</Button>
		</div>
	);
}
