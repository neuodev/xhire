import { requireManagement } from "@/auth/management";
import { UsageList } from "@/components/admin/usage";
import { readRecentUsage } from "@/server/billing";
import { requireParams } from "@/server/params";

/** What a company spent lately, for management, per job and stage, up to this moment. */
export default async function CompanyUsagePage({ params }: { params: Promise<{ id: string }> }) {
	await requireManagement();
	const { id } = await requireParams("adminCompanyUsage", params);
	const usage = await readRecentUsage(id, Date.now());
	return <UsageList usage={usage} />;
}
