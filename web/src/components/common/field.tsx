import type { ReactNode } from "react";

/** A form field's parts: its label, the control's id, and its error. */
type Props = {
	/** The id of the control the label names. */
	id: string;
	/** What the field holds, named above it. */
	label: string;
	/** For a control that labels itself (e.g. a list of rows under a section title). */
	hideLabel?: boolean;
	/** What the label leaves out, shown on request beside it (a `Hint`). */
	hint?: ReactNode;
	/** Why its value is wrong, under it; none while it is fine. */
	error?: string;
	/** The control, and anything about it (notices). */
	children: ReactNode;
};

/** One form field: its label, its control, then anything about it (notices, its error). */
export function Field({ id, label, hideLabel, hint, error, children }: Props) {
	return (
		<div className="flex min-w-0 flex-col gap-1.5">
			<Label htmlFor={id} hidden={hideLabel === true} hint={hint}>
				{label}
			</Label>
			{children}
			<FieldError message={error} />
		</div>
	);
}

/** The field's label with its hint beside it, unless the control labels itself. */
function Label({
	htmlFor,
	hidden,
	hint,
	children,
}: {
	htmlFor: string;
	hidden: boolean;
	hint: ReactNode;
	children: string;
}) {
	if (hidden) return null;
	return (
		<div className="flex items-center gap-1">
			<label htmlFor={htmlFor} className="text-label-sm text-ink">
				{children}
			</label>
			{hint}
		</div>
	);
}

/** A field's error, in red under it; nothing while it is fine. */
export function FieldError({ message }: { message: string | undefined }) {
	if (message === undefined) return null;
	return (
		<p role="alert" className="text-body-sm text-error">
			{message}
		</p>
	);
}
