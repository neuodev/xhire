import type { ReactNode } from "react";

type Props = {
	/** The id of the control the label names. */
	id: string;
	label: string;
	/** For a control that labels itself (e.g. a list of rows under a section title). */
	hideLabel?: boolean;
	error?: string;
	children: ReactNode;
};

/** One form field: its label, its control, then anything about it (notices, its error). */
export function Field({ id, label, hideLabel, error, children }: Props) {
	return (
		<div className="flex min-w-0 flex-col gap-1.5">
			<Label htmlFor={id} hidden={hideLabel === true}>
				{label}
			</Label>
			{children}
			<FieldError message={error} />
		</div>
	);
}

function Label({
	htmlFor,
	hidden,
	children,
}: {
	htmlFor: string;
	hidden: boolean;
	children: string;
}) {
	if (hidden) return null;
	return (
		<label htmlFor={htmlFor} className="text-label-sm text-ink">
			{children}
		</label>
	);
}

function FieldError({ message }: { message: string | undefined }) {
	if (message === undefined) return null;
	return (
		<p role="alert" className="text-body-sm text-error">
			{message}
		</p>
	);
}
