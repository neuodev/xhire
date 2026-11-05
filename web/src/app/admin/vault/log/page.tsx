import { route } from "@xhire/common";
import { LOG_RETENTION_DAYS } from "@xhire/db/worker";
import { getTranslations } from "next-intl/server";

import { requireManagement } from "@/auth/management";
import { ListSummary } from "@/components/common/list";
import { Navbar } from "@/components/navbar";
import { AccessLog } from "@/components/vault/log";
import { LogQuerySchema } from "@/components/vault/query";
import { readLog } from "@/vault/read";

/**
 * Every access to the vault in the last LOG_RETENTION_DAYS, the newest first, a page at a time,
 * under the vault in the sidebar, as a Linear list across the page: who, what, to which setting,
 * from where. Filtered by environment and action from the URL. The days count is passed as text,
 * so it keeps Western digits in Arabic.
 */
export default async function VaultLogPage({
	searchParams,
}: {
	searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
	await requireManagement();
	const t = await getTranslations("admin.vault");
	const { env, action, page } = LogQuerySchema.parse(await searchParams);
	const filter = { env, action };
	const log = await readLog({ filter, page });

	return (
		<div className="flex min-h-full shrink-0 flex-col">
			<Navbar
				crumbs={[{ label: t("title"), href: route("adminVault") }, { label: t("log.title") }]}
			>
				<ListSummary
					count={t("log.page", { page })}
					detail={t("log.retention", { days: String(LOG_RETENTION_DAYS) })}
				/>
			</Navbar>
			<AccessLog log={log} filter={filter} page={page} />
		</div>
	);
}
