"use client";

import type { AuthSessionId } from "@xhire/common";
import type { Page, Session } from "@xhire/db/schemas";
import { LogOut } from "lucide-react";
import { useTranslations } from "next-intl";

import {
	BROWSER_NAME_BY_BROWSER,
	describeDevice,
	SYSTEM_NAME_BY_SYSTEM,
	type System,
} from "@/auth/device";
import { RowAction } from "@/components/common/action";
import { MoreRows } from "@/components/common/more";
import { Skeleton } from "@/components/common/skeleton";
import { SettingRow, SettingsSection } from "@/components/settings";
import { useDaysAgo } from "@/hooks/ago";
import { usePages } from "@/hooks/pages";

/** The settings' list of browsers the user is signed in on (BrowserList), each signed out here. */

/** BrowserList's props. */
type Props = {
	/** The user's sessions, the most recently used first. */
	sessions: Session[];
	/** This browser's session. */
	current: AuthSessionId;
	/** Signs one out, this one included (auth/actions.ts). */
	signOutOf(id: AuthSessionId): Promise<void>;
	/** Signs out every one but this. */
	signOutOthers(): Promise<void>;
};

/**
 * The browsers the user is signed in on, as the settings' Sessions section: each its browser and
 * system, this one marked, the others when last used; each with the way to sign it out, and,
 * when there are others, a last row signing them all out.
 *
 *   Sessions
 *   ╭──────────────────────────────────────────╮
 *   │ Chrome on macOS                       ⎋  │
 *   │ This browser                             │
 *   │ Safari on iOS                         ⎋  │
 *   │ Last used yesterday                      │
 *   │ Other browsers                        ⎋  │
 *   ╰──────────────────────────────────────────╯
 */
export function BrowserList({ sessions, current, signOutOf, signOutOthers }: Props) {
	const t = useTranslations("settings.sessions");
	return (
		<SettingsSection title={t("title")}>
			<BrowserRows sessions={sessions} current={current} signOutOf={signOutOf} />
			<Others show={sessions.length > 1} signOutOthers={signOutOthers} />
		</SettingsSection>
	);
}

/** PagedBrowserList's props: BrowserList's, its sessions read a page at a time. */
type PagedProps = Omit<Props, "sessions"> & {
	/** The first page of the user's sessions, read on the server (auth/actions.ts, loadSessions). */
	first: Page<Session>;
	/** Reads the page after a cursor, null for the first (auth/actions.ts). */
	loadSessions(after: string | null): Promise<Page<Session>>;
};

/**
 * BrowserList, its sessions read a page at a time, as every sign-in adds one: the first page from
 * the server, each next one as the list's end scrolls into view (usePages, MoreRows). Signing one
 * out reads the page afresh, which hands a new first page: the list starts again from it, keyed
 * by its sessions, as the pages after it moved.
 *   first page [9b1e…, 4fad…] → key "9b1e…,4fad…"; 4fad… signed out → key "9b1e…", a new list
 */
export function PagedBrowserList({ first, ...props }: PagedProps) {
	const version = first.items.map((session) => session.id).join(",");
	return <BrowserPages key={version} first={first} {...props} />;
}

/** The pages of sessions read so far, as one BrowserList, then the next page on its way. */
function BrowserPages({ first, loadSessions, current, signOutOf, signOutOthers }: PagedProps) {
	const pages = usePages({ load: loadSessions, first });
	return (
		<>
			<BrowserList
				sessions={pages.items}
				current={current}
				signOutOf={signOutOf}
				signOutOthers={signOutOthers}
			/>
			<MoreRows pages={pages}>
				<Skeleton className="h-15 w-full rounded-[10px]" />
			</MoreRows>
		</>
	);
}

/** Each browser's row, this one marked. */
function BrowserRows({
	sessions,
	current,
	signOutOf,
}: Pick<Props, "sessions" | "current" | "signOutOf">) {
	return sessions.map((session) => (
		<Browser
			key={session.id}
			session={session}
			current={session.id === current}
			signOut={() => signOutOf(session.id)}
		/>
	));
}

/**
 * One browser: its browser and system, then this one marked, or when another was last used.
 * Signing this one out opens sign-in, as every way out does; another leaves the list.
 */
function Browser({
	session,
	current,
	signOut,
}: {
	/** The browser's session. */
	session: Session;
	/** Whether it is this browser's. */
	current: boolean;
	/** Signs it out. */
	signOut(): Promise<void>;
}) {
	const t = useTranslations("settings.sessions");
	/** When it was last used, to the day: "yesterday". */
	const when = useDaysAgo(session.lastSeenAt);
	/** Under it, "This browser" on this one, when it was last used on another. */
	const hint = current ? t("current") : t("used", { when });
	const label = useDeviceName(session.device);
	return (
		<SettingRow label={label} hint={hint}>
			<SignOut label={t("signOut")} track="sign-out-session" signOut={signOut} />
		</SettingRow>
	);
}

/** The row signing out every other browser; none while this is the only one. */
function Others({
	show,
	signOutOthers,
}: {
	/** Whether there are other browsers. */
	show: boolean;
	/** Signs every other browser out. */
	signOutOthers(): Promise<void>;
}) {
	const t = useTranslations("settings.sessions");
	if (!show) return null;
	return (
		<SettingRow label={t("others")}>
			<SignOut label={t("signOutOthers")} track="sign-out-other-sessions" signOut={signOutOthers} />
		</SettingRow>
	);
}

/**
 * A row's sign-out (RowAction): signing this browser out opens sign-in instead (auth/actions.ts),
 * the button staying disabled until the page goes. A failure is told in a toast whose Try again
 * signs out again, and the browser stays in the list.
 */
function SignOut({
	label,
	track,
	signOut,
}: {
	/** What it does, in its tooltip and for screen readers. */
	label: string;
	/** Its analytics id (data-track). */
	track: string;
	/** Signs the row's browsers out. */
	signOut(): Promise<void>;
}) {
	const t = useTranslations("settings.sessions");
	return (
		<RowAction
			label={label}
			icon={<LogOut className="size-4 rtl:-scale-x-100" aria-hidden />}
			track={track}
			failed={t("failed")}
			retry={t("retry")}
			run={signOut}
		/>
	);
}

/**
 * The browser and system the session's user agent names (auth/device.ts), in the page's
 * language; either alone when only it is known, and an unknown device when neither is:
 *   Chrome's agent on a Mac → "Chrome on macOS";  only Linux known → "Linux";  curl → "Unknown device"
 */
function useDeviceName(agent: string | null): string {
	const t = useTranslations("settings.sessions");
	const device = describeDevice(agent);
	if (device.browser === null) return nameSystem(device.system, t("unknown"));
	if (device.system === null) return BROWSER_NAME_BY_BROWSER[device.browser];
	return t("device", {
		browser: BROWSER_NAME_BY_BROWSER[device.browser],
		system: SYSTEM_NAME_BY_SYSTEM[device.system],
	});
}

/** The system's name, or `unknown` when the agent names none: "macos" → "macOS". */
function nameSystem(system: System | null, unknown: string): string {
	if (system === null) return unknown;
	return SYSTEM_NAME_BY_SYSTEM[system];
}
