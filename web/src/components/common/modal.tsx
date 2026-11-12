"use client";

import { Dialog } from "@base-ui/react/dialog";
import { cva, type VariantProps } from "class-variance-authority";
import { ChevronRight, X } from "lucide-react";
import { useTranslations } from "next-intl";
import {
	type KeyboardEvent,
	type ReactNode,
	type RefObject,
	type SubmitEvent,
	useLayoutEffect,
	useRef,
} from "react";

import { Button } from "@/components/common/button";
import { dialogBackdrop, dialogSurface } from "@/components/common/dialog";
import { Form } from "@/components/common/form";
import { useGrow } from "@/hooks/grow";

/**
 * A dialog as Linear opens one, 126px down the page (DESIGN.md §7, Modal): where it acts, its
 * crumbs as chips and its title after them, and the way to close it; what it holds; then its
 * actions at the end of its foot, with no line above them, when it has any. Its opener keeps it open or closed
 * (open, onOpenChange); Escape, a click outside and the close button all ask it to close. Base UI
 * runs the focus trap, the scroll lock and its role, named by its title.
 *
 *   ╭───────────────────────────────────────────────╮
 *   │ (Blog) › New publishing token             ×   │
 *   │  Xsocial                                      │  ← children
 *   │  It acts as you, …                            │
 *   │                                     (Create)  │  ← footer
 *   ╰───────────────────────────────────────────────╯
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
	size,
}: {
	open: boolean;
	onOpenChange(open: boolean): void;
	/** Where it acts, the last crumb its title: ["Blog", "New publishing token"]. */
	crumbs: readonly string[];
	children: ReactNode;
	/** Its actions, at the footer's end; none for a dialog with nothing to do but close (a video). */
	footer?: ReactNode;
	/** Given, it is a form: what it holds and its actions, the footer's submit button sending it. */
	onSubmit?(event: SubmitEvent<HTMLFormElement>): void;
	/** While the form sends, which disables it (Form). */
	busy?: boolean;
	/** What it focuses as it opens (its title field); its first button otherwise. */
	initialFocus?: RefObject<HTMLElement | null>;
} & VariantProps<typeof popup>) {
	const t = useTranslations("modal");
	return (
		<Dialog.Root open={open} onOpenChange={onOpenChange}>
			<Dialog.Portal>
				<Dialog.Backdrop className={dialogBackdrop} />
				<Dialog.Popup initialFocus={initialFocus} className={popup({ size })}>
					<header className="flex items-center justify-between gap-3 ps-3 pe-2 pt-3">
						<Crumbs crumbs={crumbs} />
						<Dialog.Close
							aria-label={t("close")}
							render={<Button variant="ghost" size="icon" track="close-modal" />}
						>
							<X className="size-4" aria-hidden />
						</Dialog.Close>
					</header>
					<Content onSubmit={onSubmit} busy={busy === true}>
						<div className={body({ footed: footer !== undefined })}>{children}</div>
						<Footer footer={footer} />
					</Content>
				</Dialog.Popup>
			</Dialog.Portal>
		</Dialog.Root>
	);
}

/**
 * The dialog's surface as Linear's modal: 126px down the page, with 21px corners, never past the
 * page's edges less 1rem each side. Its header's chips and its footer's buttons sit 12px in from
 * its edges, its text 18px in, as Linear's. What it holds scrolls past 60% of the page's height.
 * The size picks its width (DESIGN.md §7):
 *   wide   — Linear's modal, 750px: a form of several parts (a CV and a salary).
 *   narrow — Linear's confirm, 480px: a short form of a field or two (a repository's link).
 */
const popup = cva(`${dialogSurface} top-[126px] rounded-[21px]`, {
	variants: {
		size: { wide: "max-w-[750px]", narrow: "max-w-[480px]" },
	},
	defaultVariants: { size: "wide" },
});

/**
 * What the dialog holds, 18px in from its sides and scrolling past 60% of the page's height: 8px
 * over its footer when it has one, 18px over its foot otherwise, as from its sides.
 */
const body = cva("flex max-h-[60vh] flex-col gap-2 overflow-y-auto px-4.5 pt-4", {
	variants: { footed: { true: "pb-2", false: "pb-4.5" } },
});

/** The dialog's actions at its foot's end; nothing for a dialog with none. */
function Footer({ footer }: { footer: ReactNode | undefined }) {
	if (footer === undefined) return null;
	return <footer className="flex items-center justify-end gap-2 p-3">{footer}</footer>;
}

/** What the dialog holds and its footer: a form when it sends one, else as they are. */
function Content({
	onSubmit,
	busy,
	children,
}: {
	onSubmit: ((event: SubmitEvent<HTMLFormElement>) => void) | undefined;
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
 * Where the dialog acts, as Linear's "(NEO) › New issue": each crumb but the last a chip, the
 * last, its title, as plain text in ink; a chevron between each.
 *   ["Blog", "New publishing token"] → (Blog) › New publishing token
 */
function Crumbs({ crumbs }: { crumbs: readonly string[] }) {
	return (
		<Dialog.Title className="flex min-w-0 items-center gap-1.5 text-ui-label">
			{crumbs.map((crumb, index) => (
				<Crumb key={crumb} label={crumb} first={index === 0} last={index === crumbs.length - 1} />
			))}
		</Dialog.Title>
	);
}

/** A crumb: after a chevron unless it is the first; the title when it is the last, else a chip. */
function Crumb({ label, first, last }: { label: string; first: boolean; last: boolean }) {
	return (
		<>
			<Chevron hidden={first} />
			<CrumbLabel label={label} last={last} />
		</>
	);
}

/**
 * A crumb's label: the last as plain text in ink, the others as Linear's chip in a dialog, 24px
 * high and fully rounded, a step above the dialog and ringed, its words 12px meta text inset 8px
 * (DESIGN.md §7, Property chip), not the title's 13px it would inherit.
 */
function CrumbLabel({ label, last }: { label: string; last: boolean }) {
	if (last) return <span className="truncate text-ink">{label}</span>;
	return (
		<span className="flex h-6 min-w-0 items-center rounded-pill bg-chip px-2 text-meta text-mute shadow-chip">
			<span className="truncate">{label}</span>
		</span>
	);
}

/** The chevron before a crumb; none before the first. */
function Chevron({ hidden }: { hidden: boolean }) {
	if (hidden) return null;
	return <ChevronRight className="size-3.5 shrink-0 text-mute rtl:rotate-180" aria-hidden />;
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
	mono = false,
}: {
	ref: RefObject<HTMLDivElement | null>;
	value: string;
	onValue(value: string): void;
	placeholder: string;
	/** What it is, for screen readers, as nothing labels it on screen. */
	label: string;
	invalid: boolean;
	/** Set in mono, left to right, for a name from code (a setting's, a workspace's). */
	mono?: boolean;
}) {
	/**
	 * The text the field shows, put there only when it is not what it shows already (a reset to
	 * empty, or what was typed changed by its owner, as a setting's name is upper-cased), so plain
	 * typing keeps its caret where it is. Changed while typed in, the caret goes back to its end.
	 *   typing "app_u" in a setting's name → value "APP_U" → the field shows APP_U, caret after U
	 */
	useLayoutEffect(() => {
		const field = ref.current;
		if (field === null || field.innerText === value) return;
		field.innerText = value;
		if (document.activeElement === field) caretToEnd(field);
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
			dir={mono ? "ltr" : "auto"}
			data-mono={mono}
			onInput={(event) => onValue(oneLine(event.currentTarget.innerText))}
			onKeyDown={submitOnEnter}
			className="w-full overflow-hidden whitespace-nowrap text-start text-heading-md text-ink outline-none data-[mono=true]:font-mono data-[empty=true]:before:text-faint data-[empty=true]:before:content-[attr(data-placeholder)]"
		/>
	);
}

/**
 * A line under the title field, as Linear's description sits under an issue's title: no box, no
 * label on screen (`label` names it for screen readers), its placeholder saying what goes there.
 * `mono` sets it left to right in mono, for a value from an env file; `secret` hides what is
 * typed. Enter sends its form, as an input's does.
 *   <ModalLine label="Value" value={value} onValue={setValue} placeholder="https://xhire.net" mono />
 *
 * A secret is still a text input, its characters drawn as dots by CSS (-webkit-text-security),
 * never type="password": password managers offer themselves on any password field, and iCloud
 * Passwords heeds no attribute that says not to (autocomplete, data-1p-ignore, data-lpignore).
 * Firefox draws no dots: a secret shows there as it is typed.
 */
export function ModalLine({
	label,
	value,
	onValue,
	placeholder,
	invalid,
	mono = false,
	secret = false,
}: {
	label: string;
	value: string;
	onValue(value: string): void;
	placeholder: string;
	invalid: boolean;
	mono?: boolean;
	secret?: boolean;
}) {
	return (
		<input
			type="text"
			aria-label={label}
			aria-invalid={invalid}
			value={value}
			onChange={(event) => onValue(event.target.value)}
			placeholder={placeholder}
			autoComplete="off"
			spellCheck={false}
			data-1p-ignore
			data-lpignore="true"
			dir={mono ? "ltr" : "auto"}
			data-mono={mono}
			data-secret={secret}
			className="w-full bg-transparent text-start text-body-md text-ink outline-none placeholder:text-faint data-[mono=true]:font-mono data-[secret=true]:[-webkit-text-security:disc]"
		/>
	);
}

/**
 * ModalLine for a text that runs over several lines, a PEM key or a JWKS: a text area with no
 * box, which grows a line at a time as it is written up to max-h-48 (about eight lines), then
 * scrolls. Enter adds a line, as in any text area; ⌘Enter (Ctrl+Enter) sends its form. `mono` and
 * `secret` are ModalLine's, a secret's characters drawn as dots the same way.
 *   <ModalText label="Value" value={pem} onValue={setPem} placeholder="-----BEGIN KEY-----" mono />
 */
export function ModalText({
	label,
	value,
	onValue,
	placeholder,
	invalid,
	mono = false,
	secret = false,
}: {
	label: string;
	value: string;
	onValue(value: string): void;
	placeholder: string;
	invalid: boolean;
	mono?: boolean;
	secret?: boolean;
}) {
	/** The text area, which grows with its text. */
	const area = useRef<HTMLTextAreaElement>(null);
	useGrow(area, value);

	return (
		<textarea
			ref={area}
			rows={1}
			aria-label={label}
			aria-invalid={invalid}
			value={value}
			onChange={(event) => onValue(event.target.value)}
			onKeyDown={sendOnModEnter}
			placeholder={placeholder}
			autoComplete="off"
			spellCheck={false}
			data-1p-ignore
			data-lpignore="true"
			dir={mono ? "ltr" : "auto"}
			data-mono={mono}
			data-secret={secret}
			className="max-h-48 w-full resize-none overflow-y-auto bg-transparent text-start text-body-md text-ink outline-none placeholder:text-faint data-[mono=true]:font-mono data-[secret=true]:[-webkit-text-security:disc]"
		/>
	);
}

/** Sends the text area's form on ⌘Enter (Ctrl+Enter elsewhere); a plain Enter adds a line. */
function sendOnModEnter(event: KeyboardEvent<HTMLTextAreaElement>) {
	const modified = event.metaKey || event.ctrlKey;
	if (event.key !== "Enter" || !modified) return;
	event.preventDefault();
	event.currentTarget.form?.requestSubmit();
}

/** The row of property chips under a dialog's fields, as Linear's sit under an issue's text. */
export function ModalProperties({ children }: { children: ReactNode }) {
	return <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pt-2">{children}</div>;
}

/**
 * A form dialog's footer: the button sending it, spinning while it sends, as Linear's "Create
 * issue", the × at its top the way out; `disabled` while the form is not ready to go. One that
 * cannot be undone (`danger`) is red, and offers "Cancel" before it, as Linear's confirm does.
 *   <ModalActions label="Create" track="confirm-create-vault-token" busy={busy} onCancel={close} />
 *     → (Create)
 *   <ModalActions label="Remove" track="remove-vault-entry" busy={busy} onCancel={close} danger />
 *     → (Cancel) (Remove)
 */
export function ModalActions({
	label,
	track,
	busy,
	onCancel,
	disabled = false,
	danger = false,
}: {
	label: string;
	/** The send button's analytics id; the cancel button's is it, after "cancel-". */
	track: string;
	busy: boolean;
	onCancel(): void;
	disabled?: boolean;
	danger?: boolean;
}) {
	const variant = danger ? "danger" : "primary";
	return (
		<>
			<Cancel show={danger} track={track} onCancel={onCancel} />
			<Button type="submit" variant={variant} track={track} busy={busy} disabled={disabled}>
				{label}
			</Button>
		</>
	);
}

/** "Cancel", before a red action's button; nothing before any other. */
function Cancel({ show, track, onCancel }: { show: boolean; track: string; onCancel(): void }) {
	const t = useTranslations("modal");
	if (!show) return null;
	return (
		<Button variant="secondary" track={`cancel-${track}`} onClick={onCancel}>
			{t("cancel")}
		</Button>
	);
}

/** The line under a dialog's fields, and its tone. */
export type Note = { text: string; tone: "mute" | "error" };

/**
 * The line under a dialog's fields: the first field's error, else why saving failed, both in red,
 * else what the form does, in grey.
 *   ({ errors: [undefined, "Fill this in."] }) → { text: "Fill this in.", tone: "error" }
 *   ({ errors: [], failed: null, hint: "It pulls…" }) → { text: "It pulls…", tone: "mute" }
 */
export function noteOf({
	errors,
	failed,
	hint,
}: {
	errors: readonly (string | undefined)[];
	failed: string | null;
	hint: string;
}): Note {
	const error = errors.find((each) => each !== undefined);
	if (error !== undefined) return { text: error, tone: "error" };
	if (failed !== null) return { text: failed, tone: "error" };
	return { text: hint, tone: "mute" };
}

/** Puts the caret at the end of the field's text. */
function caretToEnd(field: HTMLElement) {
	const range = document.createRange();
	range.selectNodeContents(field);
	range.collapse(false);
	const selection = window.getSelection();
	selection?.removeAllRanges();
	selection?.addRange(range);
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
