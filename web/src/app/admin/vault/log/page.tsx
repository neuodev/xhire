import { route } from "@xhire/common";
import { LOG_RETENTION_DAYS } from "@xhire/db/worker";
import { getTranslations } from "next-intl/server";

import { requireManagement } from "@/auth/management";
import { Navbar } from "@/components/navbar";
import { LogFilters } from "@/components/vault/filters";
import { AccessLog } from "@/components/vault/log";
import { LogQuerySchema } from "@/components/vault/query";
import { readLog } from "@/vault/read";

/**
 * Every access to the vault in the last LOG_RETENTION_DAYS, the newest first, a page at a time:
 * who, what, to which setting, from where. Filtered by environment and action from the URL. The
 * days count is passed as text, so it keeps Western digits in Arabic.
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
		<>
			<Navbar
				crumbs={[{ label: t("title"), href: route("adminVault") }, { label: t("log.title") }]}
			/>
			<section className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-8 py-8">
				<header className="flex flex-wrap items-center justify-between gap-4">
					<div className="flex flex-col gap-1">
						<h1 className="text-heading-lg text-ink">{t("log.title")}</h1>
						<p className="text-body-md text-body">
							{t("log.retention", { days: String(LOG_RETENTION_DAYS) })}
						</p>
					</div>
					<LogFilters filter={filter} />
				</header>
				<AccessLog log={log} filter={filter} page={page} />
			</section>
		</>
	);
}
