import type { ComponentProps } from "react";

/**
 * A form that is disabled while it submits (`busy`): its fields and buttons sit in one fieldset,
 * which the browser disables at once, so nothing changes under a submit in flight and it is not
 * sent twice. Its submit button shows the wait itself (Button's `busy`). The layout classes go
 * on the fieldset, which holds the form's children:
 *   <Form onSubmit={submit} busy={busy} className="flex flex-col gap-4">…</Form>
 */
export function Form({
	busy,
	className,
	children,
	...props
}: { busy: boolean; className: string } & Omit<ComponentProps<"form">, "className">) {
	return (
		<form {...props}>
			<fieldset disabled={busy} className={`min-w-0 ${className}`}>
				{children}
			</fieldset>
		</form>
	);
}
