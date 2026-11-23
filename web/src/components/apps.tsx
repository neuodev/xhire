"use client";

import type { OAuthClientId } from "@xhire/common";
import type { ConnectedApp } from "@xhire/db/schemas";
import { Unplug } from "lucide-react";
import { useTranslations } from "next-intl";

import { RowAction } from "@/components/common/action";
import { SettingEmpty, SettingRow, SettingsSection } from "@/components/settings";
import { useDaysAgo } from "@/hooks/ago";

/**
 * The apps the user connected through our MCP server, as the settings' Connected apps section:
 * each its name, when it was last used, and the way to disconnect it.
 *
 *   Connected apps
 *   ╭──────────────────────────────────────────╮
 *   │ ChatGPT                               ⏚  │
 *   │ Last used today                          │
 *   ╰──────────────────────────────────────────╯
 */
export function AppList({
	apps,
	disconnect,
}: {
	/** The last used first (models/connections.ts). */
	apps: ConnectedApp[];
	/** Disconnects one (auth/connect.ts). */
	disconnect(clientId: OAuthClientId): Promise<void>;
}) {
	const t = useTranslations("settings.apps");
	return (
		<SettingsSection title={t("title")}>
			<Empty show={apps.length === 0} />
			{apps.map((app) => (
				<App key={app.clientId} app={app} disconnect={() => disconnect(app.clientId)} />
			))}
		</SettingsSection>
	);
}

/** The card's only row while no app is connected. */
function Empty({ show }: { show: boolean }) {
	const t = useTranslations("settings.apps");
	if (!show) return null;
	return <SettingEmpty>{t("none")}</SettingEmpty>;
}

/** One app: its name, and when it was last used under it. */
function App({ app, disconnect }: { app: ConnectedApp; disconnect(): Promise<void> }) {
	const t = useTranslations("settings.apps");
	const when = useDaysAgo(app.usedAt);
	return (
		<SettingRow label={app.clientName} hint={t("used", { when })}>
			<RowAction
				label={t("disconnect")}
				icon={<Unplug className="size-4" aria-hidden />}
				track="disconnect-app"
				failed={t("failed", { app: app.clientName })}
				retry={t("retry")}
				run={disconnect}
			/>
		</SettingRow>
	);
}
