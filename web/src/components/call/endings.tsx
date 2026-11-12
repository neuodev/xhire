import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Button, ButtonLink } from "@/components/common/button";

/**
 * The screens a call leaves the candidate on, out of the room (call.tsx): one it cannot go on
 * from, with the way back to the application (Over), or one it can, with the button that joins
 * again (Notice); both centred, as the lobby and a closed interview are (Centered).
 *
 *   finished, filled          → Over: "The interview is over…" (Back to my application)
 *   paused                    → Notice: why (Rejoin)
 *   failed, unavailable       → Notice: why (Try again)
 */

/** Nothing more can happen here, the interview finished or no seat left: why, and the way back. */
export function Over({ message, back }: { message: string; back: string }) {
	const t = useTranslations("call");
	return (
		<Centered>
			<p role="status" className="max-w-sm text-body-lg text-body">
				{message}
			</p>
			<ButtonLink href={back} variant="secondary" track="back-to-application">
				{t("backToApplication")}
			</ButtonLink>
		</Centered>
	);
}

/** Why the user is out of the call, and the button that joins again. */
export function Notice({
	message,
	action,
	onAction,
}: {
	message: string;
	action: string;
	onAction: () => void;
}) {
	return (
		<Centered>
			<p role="status" className="max-w-sm text-body-lg text-body">
				{message}
			</p>
			<Button variant="secondary" track="rejoin-call" onClick={onAction}>
				{action}
			</Button>
		</Centered>
	);
}

/** A screen's content, centred: the lobby, a notice, or a call that cannot be held (closed.tsx). */
export function Centered({ children }: { children: ReactNode }) {
	return (
		<main className="flex flex-1 flex-col items-center justify-center gap-6 px-6 text-center">
			{children}
		</main>
	);
}
