"use client";

import { Dialog } from "@base-ui/react/dialog";
import { ChevronRight, X } from "lucide-react";
import { useTranslations } from "next-intl";
import {
	type FormEvent,
	type KeyboardEvent,
	type ReactNode,
	type RefObject,
	useLayoutEffect,
} from "react";

import { Button } from "@/components/common/button";
import { Form } from "@/components/common/form";

/**
 * A dialog as Linear opens one, high on the page: where it acts, as a chip of crumbs, and the way
 * to close it; what it holds; then its actions, at the end of a footer under a hairline. Its
 * opener keeps it open or closed (open, onOpenChange); Escape, a click outside and the close
 * button all ask it to close. Base UI runs the focus trap, the scroll lock and its role, named by
 * its title.
 *
 *   ┌───────────────────────────────────────────────┐
 *   │ [Blog › New publishing token]             [×] │
 *   │ Xsocial                                        │  ← children
 *   │ It acts as you, …                              │
 *   ├───────────────────────────────────────────────┤
 *   │                              (Cancel) (Create) │  ← footer
 *   └───────────────────────────────────────────────┘
 */
export function Modal({
	open,
	onOpenChange,
	crumbs,
	children,
	footer,
	onSubmit,
	busy,
	initialFocus,
}: {
	open: boolean;
	onOpenChange(open: boolean): void;
	/** Where it acts, the last crumb its title: ["Blog", "New publishing token"]. */
	crumbs: readonly string[];
	children: ReactNode;
	/** Its actions, at the footer's end. */
	footer: ReactNode;
	/** Given, it is a form: what it holds and its actions, the footer's submit button sending it. */
	onSubmit?(event: FormEvent<HTMLFormElement>): void;
	/** While the form sends, which disables it (Form). */
	busy?: boolean;
	/** What it focuses as it opens (its title field); its first button otherwise. */
	initialFocus?: RefObject<HTMLElement | null>;
}) {
	const t = useTranslations("modal");
	return (
		<Dialog.Root open={open} onOpenChange={onOpenChange}>
			<Dialog.Portal>
				<Dialog.Backdrop className="fixed inset-0 z-50 bg-black/40" />
				<Dialog.Popup
					initialFocus={initialFocus}
					className="fixed inset-x-0 top-[14vh] z-50 mx-auto flex w-[calc(100%-2rem)] max-w-xl flex-col rounded-md border border-hairline bg-canvas-elevated text-ink shadow-float outline-none"
				>
					<header className="flex items-center justify-between gap-3 px-4 pt-3">
						<Crumbs crumbs={crumbs} />
						<Dialog.Close
							aria-label={t("close")}
							render={<Button variant="ghost" size="icon" track="close-modal" className="-me-2" />}
						>
							<X className="size-4" aria-hidden />
						</Dialog.Close>
					</header>
					<Content onSubmit={onSubmit} busy={busy === true}>
						<div className="flex flex-col gap-2 px-4 pt-3 pb-4">{children}</div>
						<footer className="flex justify-end gap-2 border-t border-hairline px-4 py-3">
							{footer}
						</footer>
					</Content>
				</Dialog.Popup>
			</Dialog.Portal>
		</Dialog.Root>
	);
}

/** What the dialog holds and its footer: a form when it sends one, else as they are. */
function Content({
	onSubmit,
	busy,
	children,
}: {
	onSubmit: ((event: FormEvent<HTMLFormElement>) => void) | undefined;
	busy: boolean;
	children: ReactNode;
}) {
	if (onSubmit === undefined) return children;
	return (
		<Form onSubmit={onSubmit} noValidate busy={busy} className="flex flex-col">
			{children}
		</Form>
	);
}

/**
 * Where the dialog acts, as one chip: each crumb after a chevron, the last, its title, in ink.
 *   ["Blog", "New publishing token"] → [Blog › New publishing token]
 */
function Crumbs({ crumbs }: { crumbs: readonly string[] }) {
	return (
		<Dialog.Title className="flex h-6 min-w-0 items-center gap-1 rounded-sm border border-hairline px-2 text-label-sm text-mute">
			{crumbs.map((crumb, index) => (
				<Crumb key={crumb} label={crumb} first={index === 0} last={index === crumbs.length - 1} />
			))}
		</Dialog.Title>
	);
}

/** A crumb of the chip: after a chevron unless it is the first, in ink when it is the last. */
function Crumb({ label, first, last }: { label: string; first: boolean; last: boolean }) {
	return (
		<>
			<Chevron hidden={first} />
			<span data-last={last} className="truncate data-[last=true]:text-ink">
				{label}
			</span>
		</>
	);
}

/** The chevron before a crumb; none before the first. */
function Chevron({ hidden }: { hidden: boolean }) {
	if (hidden) return null;
	return <ChevronRight className="size-3 shrink-0 rtl:rotate-180" aria-hidden />;
}

/**
 * The title field Linear opens a dialog on: as large as a heading, with no box around it, on one
 * line. It is an editable line of text, not an <input>, as Linear's titles are: password managers
 * scan inputs, and offer saved passwords on one that reads to them as a login's (a "token name"),
 * which nothing on an input stops for all of them (iCloud Passwords heeds no attribute). Enter
 * sends its form; a line break pasted is dropped. The dialog focuses it as it opens
 * (Modal's initialFocus, given the same ref).
 *   <ModalTitleInput ref={field} value={name} onValue={setName} placeholder="Xsocial" label="Token name" />
 */
export function ModalTitleInput({
	ref,
	value,
	onValue,
	placeholder,
	label,
	invalid,
}: {
	ref: RefObject<HTMLDivElement | null>;
	value: string;
	onValue(value: string): void;
	placeholder: string;
	/** What it is, for screen readers, as nothing labels it on screen. */
	label: string;
	invalid: boolean;
}) {
	/**
	 * The text the field shows, put there only when it is not what it shows already (a reset to
	 * empty), so typing keeps its caret where it is.
	 */
	useLayoutEffect(() => {
		const field = ref.current;
		if (field !== null && field.innerText !== value) field.innerText = value;
	}, [ref, value]);

	return (
		// biome-ignore lint/a11y/useSemanticElements: an <input> is what password managers offer to fill.
		<div
			ref={ref}
			role="textbox"
			tabIndex={0}
			contentEditable="plaintext-only"
			suppressContentEditableWarning
			aria-label={label}
			aria-invalid={invalid}
			aria-multiline={false}
			aria-placeholder={placeholder}
			data-placeholder={placeholder}
			data-empty={value === ""}
			spellCheck={false}
			dir="auto"
			onInput={(event) => onValue(oneLine(event.currentTarget.innerText))}
			onKeyDown={submitOnEnter}
			className="w-full overflow-hidden whitespace-nowrap text-heading-md text-ink outline-none data-[empty=true]:before:text-faint data-[empty=true]:before:content-[attr(data-placeholder)]"
		/>
	);
}

/**
 * A field's text on one line: its line breaks dropped, as a title has none.
 *   "Xsocial\n" → "Xsocial";  "Xso\ncial" → "Xsocial"
 */
function oneLine(text: string): string {
	return text.replace(/[\r\n]+/gu, "");
}

/**
 * Enter in the title field sends its form, as Enter in an input would; not while an input method
 * is still composing (Arabic or Japanese keyboards confirm a word with Enter).
 */
function submitOnEnter(event: KeyboardEvent<HTMLDivElement>) {
	if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
	event.preventDefault();
	event.currentTarget.closest("form")?.requestSubmit();
}

/** A line of grey text under the title field: what it is for, or why it is wrong (in red). */
export function ModalNote({
	text,
	tone = "mute",
}: {
	text: string | null;
	tone?: "mute" | "error";
}) {
	if (text === null) return null;
	return (
		<p data-tone={tone} className="text-body-sm text-mute data-[tone=error]:text-error">
			{text}
		</p>
	);
}
