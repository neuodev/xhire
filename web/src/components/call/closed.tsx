import type { InterviewKind } from "@xhire/common";
import { useFormatter, useTranslations } from "next-intl";

import type { CallProgress } from "@/components/applications/timeline";
import { Centered } from "@/components/call/call";
import { ButtonLink } from "@/components/common/button";

/** A call that cannot be held now: not invited yet, its invitation over, or already done. */
type Over = Exclude<CallProgress, { standing: "open" }>;

/**
 * An interview's page when its call cannot be held: its title, why, in a line, and the way back
 * to the application, where it stands. It fills the screen itself, as Centered centres within its
 * parent's height and this page, unlike a call's screens, has no parent giving it one.
 *
 *   not invited → "Your interview is not ready yet. We invite you as soon as we have read your
 *                  application." (the screening interview's)
 *   expired     → "The invitation to this interview ended on Oct 25, 2026, 3:00 PM."
 *   completed   → "You finished this interview on Oct 21, 2026, 11:30 AM."
 */
export function Closed({ kind, call, back }: { kind: InterviewKind; call: Over; back: string }) {
	const t = useTranslations("interviews");
	return (
		<div className="flex h-dvh flex-col bg-canvas text-ink">
			<Centered>
				<h1 className="text-heading-md text-ink">{t(kind)}</h1>
				<Reason kind={kind} call={call} />
				<ButtonLink href={back} variant="secondary" track="back-to-application">
					{t("back")}
				</ButtonLink>
			</Centered>
		</div>
	);
}

/** Why the call cannot be held, with its date once there is one. */
function Reason({ kind, call }: { kind: InterviewKind; call: Over }) {
	const t = useTranslations("interviews.closed");
	const format = useFormatter();
	/** A moment as the candidate reads it: "Oct 21, 2026, 11:30 AM". */
	const when = (at: number) => format.dateTime(at, { dateStyle: "medium", timeStyle: "short" });
	/** The line for how the call stands, with its date once it has one. */
	function describe(over: Over): string {
		switch (over.standing) {
			case "not-invited":
				return t(`notInvited.${kind}`);
			case "expired":
				return t("expired", { date: when(over.expiresAt) });
			case "completed":
				return t("completed", { date: when(over.endedAt) });
		}
	}
	return <p className="max-w-sm text-body-md text-body">{describe(call)}</p>;
}
