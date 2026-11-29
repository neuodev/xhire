"use client";

import { route } from "@xhire/common";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";

import { ChipLink } from "@/components/common/list";
import { type SettingsTab, SettingsTabSchema } from "@/components/recruiters/tab";
import {
	SETTINGS_SECTIONS,
	type SectionSkeleton,
	SettingsSectionSkeleton,
} from "@/components/settings";

/** The analytics id of each of the tabs' chips. */
const TRACK = "settings-tab";

/** The Company tab's shape while it loads: the details' three rows, three members, then Leave. */
const COMPANY_SECTIONS: readonly SectionSkeleton[] = [
	{ id: "details", rows: ["name", "website", "size"] },
	{ id: "members", rows: ["one", "two", "three"] },
	{ id: "leave", rows: ["leave"] },
];

/**
 * The recruiter's settings tabs under the page's title, as admin's company tabs are chips: a tab
 * is a query on the page, so only what is under them changes.
 *   /r/settings             → Account
 *   /r/settings?tab=company → Company
 */
export function SettingsTabs() {
	const t = useTranslations("settings.tabs");
	/** The open tab, from the address: ?tab=company → "company"; none, or another → "account". */
	const tab = SettingsTabSchema.parse(useSearchParams().get("tab"));
	return (
		<nav className="flex gap-1">
			<ChipLink
				href={route("rSettings")}
				label={t("account")}
				active={tab === "account"}
				track={TRACK}
			/>
			<ChipLink
				href={route("rSettings", {}, { query: { tab: "company" } })}
				label={t("company")}
				active={tab === "company"}
				track={TRACK}
			/>
		</nav>
	);
}

/** A tab on its way, in its shape, under the page's title and tabs, which stay. */
export function SettingsTabSkeleton({
	tab,
}: {
	/** The tab on its way. */
	tab: SettingsTab;
}) {
	const t = useTranslations("settings");
	/** Its sections' shape: the company's details and members, or the account's preferences. */
	const sections = tab === "company" ? COMPANY_SECTIONS : SETTINGS_SECTIONS;
	return (
		<>
			<span className="sr-only" role="status">
				{t("loading")}
			</span>
			{sections.map((section) => (
				<SettingsSectionSkeleton key={section.id} section={section} />
			))}
		</>
	);
}
