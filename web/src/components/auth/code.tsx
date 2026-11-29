"use client";

import { OTPField } from "@base-ui/react/otp-field";
import {
	CODE_DIGITS,
	CODE_RESEND_AFTER_MS,
	type EmailCodePurpose,
	safe,
	secondsOf,
} from "@xhire/common";
import { Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type RefObject, type SubmitEvent, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { AuthCard } from "@/components/auth/card";
import { CodeSchema, type ConfirmResult, type SignUpResult } from "@/components/auth/schema";
import { Button } from "@/components/common/button";
import { Tooltip } from "@/components/common/tooltip";
import { useNow } from "@/hooks/now";

/** The emailed code's screen (CodeForm): the six boxes, Confirm, and sending a new code. */

/** How many boxes a group holds: half the code, 3. */
const GROUP_SIZE = CODE_DIGITS / 2;

/** The boxes' indexes, in two groups as the email shows the code (048 213): [0, 1, 2], [3, 4, 5]. */
const GROUPS = [0, GROUP_SIZE].map((start) =>
	Array.from({ length: GROUP_SIZE }, (_, index) => start + index),
);

/**
 * The emailed code's screen, its title and line by what the code is for: the email it went to,
 * with a pencil to change it when there is a form to go back to, the six boxes, and Confirm; under
 * the card, a ghost button that sends a new code, counting down its wait first. The sixth digit
 * checks the code on its own. Every answer about the code is the server's, so it is a toast, and a
 * wrong or expired code also turns the boxes red. The right code goes on to `next`, busy until that
 * page shows.
 *
 *            Confirm your email
 *   ╭──────────────────────────────────╮
 *   │ We sent a code to                │
 *   │ galal@xhire.net ✎                │
 *   │   [0][4][8]   [2][1][3]          │
 *   │ (            Confirm            )│
 *   ╰──────────────────────────────────╯
 *         Send a new code in 54s
 */
export function CodeForm({
	purpose,
	email,
	confirm,
	resend,
	onBack,
}: {
	/** What the code is for, which names the screen's title and line. */
	purpose: EmailCodePurpose;
	/** The email the code went to. */
	email: string;
	/** Checks the code typed (auth/actions.ts). */
	confirm(code: string): Promise<ConfirmResult>;
	/** Emails a new code. */
	resend(): Promise<SignUpResult>;
	/** Back to the form, to change the email; no pencil without it. */
	onBack?(): void;
}) {
	const t = useTranslations("auth");
	const router = useRouter();
	/** The digits typed so far: "048" after three. */
	const [code, setCode] = useState("");
	/** Whether the boxes show red: short of six, or wrong. */
	const [invalid, setInvalid] = useState(false);
	/**
	 * When a new code may be sent, on this page's clock (performance.now): a minute after the last
	 * one, at once for an expired one.
	 */
	const [until, setUntil] = useState(() => performance.now() + CODE_RESEND_AFTER_MS);
	/** Whether the code is being checked, which dims the boxes and busies Confirm. */
	const [checking, startChecking] = useTransition();
	/** Whether a new code is on its way. */
	const [resending, startResending] = useTransition();
	/** The first box, focused for the next code. */
	const first = useRef<HTMLInputElement>(null);

	/**
	 * Checks a whole code; one short of six only marks the boxes. A wrong, expired or locked one
	 * (the day's wrong guesses taken) clears them, red, with its toast, for the next code, which its
	 * sixth digit checks again; an expired one can be replaced at once. Too many guesses this minute
	 * keeps the code as typed, with its toast, to confirm again once the minute is up.
	 */
	function check(value: string) {
		if (!CodeSchema.safeParse(value).success) return setInvalid(true);
		startChecking(async () => {
			const checked = await safe(confirm(value));
			if (checked.errored()) return void toast.error(t("code.failed"));
			/** The server's answer: on to `next`, or too many tries, the code kept as typed. */
			const result = checked.unwrap();
			if (result.status === "accepted") return router.replace(result.next);
			if (result.status === "limited") return void toast.error(t("limited"));

			/** Wrong, expired or locked: the boxes clear, red; an expired one can be replaced now. */
			toast.error(t(`code.${result.status}`));
			restart({ invalid: true });
			if (result.status === "expired") setUntil(performance.now());
		});
	}

	/**
	 * Emails a new code: once sent, the boxes clear and the wait starts again. Too many tries waits
	 * the same minute, as its toast says, rather than offer a button that would only fail again;
	 * so do the hour's codes all sent, and a code sent under a minute ago, as by someone else
	 * asking, whose toast says to type that one, which works here.
	 */
	function sendAgain() {
		startResending(async () => {
			const sent = await safe(resend());
			if (sent.errored()) return void toast.error(t("signUp.errors.failed"));
			/** The server's answer: taken leaves the wait as it was; any other starts it again. */
			const result = sent.unwrap();
			if (result === "taken") return void toast.error(t("signUp.errors.taken"));
			setUntil(performance.now() + CODE_RESEND_AFTER_MS);
			if (result === "limited") return void toast.error(t("limited"));
			if (result === "capped") return void toast.error(t("code.capped"));
			if (result === "waiting") return void toast(t("code.waiting"));

			/** Sent: the boxes clear for it. */
			toast.success(t("code.resent"));
			restart({ invalid: false });
		});
	}

	/** Empties the boxes, red or not, and focuses the first for the next code. */
	function restart({
		invalid,
	}: {
		/** Whether the empty boxes show red, after a wrong code. */
		invalid: boolean;
	}) {
		setCode("");
		setInvalid(invalid);
		first.current?.focus();
	}

	/** Confirm sends the code as typed. */
	function submit(event: SubmitEvent<HTMLFormElement>) {
		event.preventDefault();
		check(code);
	}

	/** A digit typed, pasted or removed, which clears the boxes' red. */
	function change(value: string) {
		setCode(value);
		setInvalid(false);
	}

	return (
		<AuthCard
			title={t(`code.${purpose}.title`)}
			foot={<Resend until={until} busy={resending} onClick={sendAgain} />}
		>
			<form onSubmit={submit} noValidate className="flex flex-col gap-3">
				<Sent
					sentence={t(`code.${purpose}.sent`)}
					email={email}
					disabled={checking}
					onBack={onBack}
				/>
				<OTPField.Root
					length={CODE_DIGITS}
					value={code}
					readOnly={checking}
					onValueChange={change}
					onValueComplete={check}
					dir="ltr"
					className="flex justify-center gap-3"
				>
					{GROUPS.map((group) => (
						<Group key={group.join()} indexes={group} invalid={invalid} first={first} />
					))}
				</OTPField.Root>
				<Button type="submit" track={`confirm-${purpose}`} busy={checking} className="w-full">
					{t("code.confirm")}
				</Button>
			</form>
		</AuthCard>
	);
}

/**
 * Where the code went, on one line: the sentence, then the email with the pencil after it, as one
 * piece. An email too long to fit beside the sentence moves, whole, to the line under it, rather
 * than breaking the sentence; one too long even there is cut, whole on hover.
 *   We sent a code to galal@xhire.net ✎
 *   We sent a code to
 *   mohamed.abdelrahman.elsayed.hassanein@x… ✎
 */
function Sent({
	sentence,
	email,
	disabled,
	onBack,
}: {
	/** The sentence before the email: "We sent a code to". */
	sentence: string;
	/** The email the code went to. */
	email: string;
	/** Whether the pencil is disabled, while the code is checked. */
	disabled: boolean;
	/** Back to the form; no pencil without it. */
	onBack: (() => void) | undefined;
}) {
	return (
		<div className="flex flex-wrap items-center gap-x-1 text-menu">
			<p className="whitespace-nowrap text-tertiary">{sentence}</p>
			<div className="flex min-w-0 max-w-full items-center gap-1">
				<Tooltip content={email}>
					<bdi dir="ltr" className="truncate text-ink">
						{email}
					</bdi>
				</Tooltip>
				<ChangeEmail disabled={disabled} onBack={onBack} />
			</div>
		</div>
	);
}

/** The pencil back to the form, to change the email; its tooltip says so. None without a form. */
function ChangeEmail({
	disabled,
	onBack,
}: {
	/** Whether it is disabled, while the code is checked. */
	disabled: boolean;
	/** Back to the form; none without one. */
	onBack: (() => void) | undefined;
}) {
	const t = useTranslations("auth.code");
	if (onBack === undefined) return null;
	return (
		<Tooltip content={t("changeEmail")}>
			<Button
				variant="ghost"
				size="icon-sm"
				aria-label={t("changeEmail")}
				track="change-email"
				disabled={disabled}
				onClick={onBack}
				className="shrink-0"
			>
				<Pencil className="size-3.5" aria-hidden />
			</Button>
		</Tooltip>
	);
}

/** Three of the boxes; the very first holds `first`, which is focused after a wrong code. */
function Group({
	indexes,
	invalid,
	first,
}: {
	/** Its boxes' places in the code: [0, 1, 2] or [3, 4, 5]. */
	indexes: number[];
	/** Whether the boxes show red. */
	invalid: boolean;
	/** The ref the code's first box holds. */
	first: RefObject<HTMLInputElement | null>;
}) {
	return (
		<div className="flex gap-1.5">
			{indexes.map((index) => (
				<Box key={index} index={index} invalid={invalid} first={first} />
			))}
		</div>
	);
}

/**
 * One digit's box, in DESIGN.md's field: its 0.5px edge, red while the code is wrong. While it is
 * checked (read-only), every box dims alike, the focused one without its ring or selection, so the
 * code reads as sent, not as still being typed. Each tells screen readers which digit it is. The
 * first is focused as the screen opens, so the code can be typed or pasted at once.
 */
function Box({
	index,
	invalid,
	first,
}: {
	/** Its place in the code, from 0. */
	index: number;
	/** Whether it shows red. */
	invalid: boolean;
	/** The ref the code's first box holds. */
	first: RefObject<HTMLInputElement | null>;
}) {
	const t = useTranslations("auth.code");
	/** Only the code's first box holds `first`, and takes the focus as the screen opens. */
	const isFirst = index === 0;
	const ref = isFirst ? first : undefined;
	return (
		<OTPField.Input
			ref={ref}
			autoFocus={isFirst}
			aria-label={t("digit", { n: String(index + 1), total: String(CODE_DIGITS) })}
			aria-invalid={invalid}
			className="h-10 w-9 rounded-[8px] border-[0.5px] border-input-edge bg-raised text-center font-mono text-body-lg text-ink focus-visible:outline-2 focus-visible:outline-link aria-invalid:border-error data-readonly:opacity-50 data-readonly:selection:bg-transparent data-readonly:focus-visible:outline-0"
		/>
	);
}

/**
 * Sends a new code: disabled, counting down, while the last one is under a minute old, then ready;
 * busy while it sends.
 */
function Resend({
	until,
	busy,
	onClick,
}: {
	/** When a new code may be sent, on the page's clock (performance.now), in ms. */
	until: number;
	/** Whether a new code is on its way. */
	busy: boolean;
	/** Sends a new code. */
	onClick(): void;
}) {
	const t = useTranslations("auth.code");
	const now = useNow();
	/** The wait left, in whole seconds: 26.2 s → 27. */
	const seconds = Math.ceil(secondsOf(until - now));
	if (seconds > 0) {
		return (
			<Button variant="ghost" track="resend-code" disabled className="tabular-nums">
				{t("resendIn", { count: seconds, shown: String(seconds) })}
			</Button>
		);
	}
	return (
		<Button variant="ghost" track="resend-code" busy={busy} onClick={onClick}>
			{t("resend")}
		</Button>
	);
}
