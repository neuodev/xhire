"use client";

import { Menu } from "@base-ui/react/menu";
import { safe } from "@xhire/common";
import { LogOut } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { Avatar } from "@/components/applicants/avatar";
import { displayName, type Person } from "@/components/applicants/person";
import { fittedPopup, MENU_OFFSET_PX, menuItem, menuList } from "@/components/common/select";
import { Shimmer } from "@/components/common/shimmer";
import { ToastAction } from "@/components/common/toaster";
import { isNavigation } from "@/navigation";

/**
 * The signed-in user's account (AccountMenu): their photo and name, opening a menu that says who
 * is signed in and signs them out.
 */

/** The id of the toast a failed sign-out shows, so there is one at a time, gone once tried again. */
const FAILED_TOAST_ID = "sign-out-failed";

/** The photo's size, in px: a 20px avatar in a 28px sidebar row. */
const PHOTO_PX = 20;

/**
 * Where the menu opens by where the account sits: above it at the sidebar's foot, its start lined
 * up with the account's; below it at a page's head (the waitlist's, join/header.tsx), where the
 * account sits at the end, so the menu's end lines up with it and stays on the screen.
 */
const POSITION_BY_PLACE = {
	foot: { side: "top", align: "start" },
	head: { side: "bottom", align: "end" },
} as const;

/** AccountMenu's props, which the layout passes, so stories can stand in for the action. */
export type AccountProps = {
	/** Who is signed in: their name (or email while they have none), email and photo. */
	person: Person;
	/** Ends this browser's session (auth/actions.ts). */
	signOut(): Promise<void>;
	/** Where it sits: the sidebar's foot, unless told (POSITION_BY_PLACE). */
	place?: keyof typeof POSITION_BY_PLACE;
	/** Whether the menu is open as it first draws, for a story's still; closed in the app. */
	defaultOpen?: boolean;
};

/**
 * The account at the sidebar's foot, as Linear's is: a sidebar link's size and
 * states, the user's photo then their name. It opens a menu above it (below it at a page's head):
 * who is signed in, then Sign out, which says "Signing out…" and then opens sign-in. A failure
 * keeps the session and says so in a toast that tries again.
 *
 *   ┌──────────────────────────┐
 *   │ galal@xhire.net          │
 *   │──────────────────────────│
 *   │ ⎋ Sign out               │
 *   └──────────────────────────┘
 *   ◉ Galal Qassas
 */
export function AccountMenu({
	person,
	signOut,
	place = "foot",
	defaultOpen = false,
}: AccountProps) {
	const t = useTranslations("account");
	/** Whether signing out is on its way: Sign out waits, disabled, until the page goes. */
	const [busy, setBusy] = useState(false);

	/**
	 * Signs out, which opens sign-in (auth/actions.ts); "Signing out…" stays until the page goes, and
	 * only a failure of the sign-out itself is told.
	 */
	async function leave() {
		toast.dismiss(FAILED_TOAST_ID);
		setBusy(true);
		const done = await safe(signOut());
		/** Signed out, or on the way to sign-in (Next's redirect throws): the page is going. */
		if (done.succeeded() || isNavigation(done.error())) return;
		setBusy(false);
		/** A failure: the toast's Try again signs out again. */
		const retryButton = (
			<ToastAction track="retry-sign-out" onClick={leave}>
				{t("retry")}
			</ToastAction>
		);
		toast.error(t("failed"), { id: FAILED_TOAST_ID, action: retryButton });
	}

	return (
		<Menu.Root defaultOpen={defaultOpen}>
			<Menu.Trigger
				data-track="account"
				className="flex h-7 w-full min-w-0 cursor-pointer items-center gap-2 rounded-[8px] ps-1.5 pe-[9px] text-ui-label text-sidebar-text transition-colors duration-150 hover:bg-nav-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-link data-popup-open:bg-nav-active data-popup-open:text-ink"
			>
				<Avatar person={person} size={PHOTO_PX} />
				<span dir="auto" className="truncate">
					{displayName(person, t("label"))}
				</span>
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner {...POSITION_BY_PLACE[place]} sideOffset={MENU_OFFSET_PX} className="z-50">
					<Menu.Popup className={fittedPopup}>
						<Email email={person.email} />
						<div className={menuList}>
							<Menu.Item
								closeOnClick={false}
								disabled={busy}
								onClick={leave}
								data-track="sign-out"
								className={menuItem()}
							>
								<LogOut className="size-3.5 text-mute rtl:-scale-x-100" aria-hidden />
								<SignOutLabel busy={busy} />
							</Menu.Item>
						</div>
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}

/** Who is signed in, in grey over a divider; nothing for no email, which a signed-in user has. */
function Email({
	email,
}: {
	/** The signed-in user's email; null for none. */
	email: string | null;
}) {
	if (email === null) return null;
	return (
		<>
			<div className={menuList}>
				<p className="h-7 truncate px-2 text-body-sm text-mute leading-7">
					<span dir="ltr">{email}</span>
				</p>
			</div>
			<Menu.Separator className="border-hairline border-t" />
		</>
	);
}

/**
 * What Sign out says: "Sign out", then, while signing out, "Signing out…" shimmering, DESIGN.md's
 * loading verb in place of a spinner, until the page goes.
 */
function SignOutLabel({
	busy,
}: {
	/** Whether signing out is on its way. */
	busy: boolean;
}) {
	const t = useTranslations("account");
	if (busy) return <Shimmer key="busy">{t("signingOut")}</Shimmer>;
	return t("signOut");
}
