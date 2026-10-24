"use server";

import { OrgIdSchema, route, toPiastres } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";

import { requireManagement } from "@/auth/management";
import { GrantFormSchema } from "@/components/admin/schema";
import { isCompany } from "@/server/companies";

/**
 * Management's server actions. Every export of a "use server" file is a public endpoint the
 * browser can call, so each re-checks the caller is in management, and nothing else is exported
 * from here.
 */

/**
 * Gives the company free credit, as the member signed in, for the reason they gave, and shows
 * it on the company's page at once. A company that does not exist is a 404. The form checks the
 * values before sending them, so values that do not check out here came from elsewhere, and are
 * an error.
 *
 *   { amount: "5000", note: "Pilot" } → +500,000 piastres, from the member, "Pilot"
 */
export async function grantCredit({
	companyId,
	form,
}: {
	companyId: string;
	form: unknown;
}): Promise<null> {
	const actorId = await requireManagement();
	const orgId = OrgIdSchema.parse(companyId);
	if (!(await isCompany(orgId))) notFound();
	const { amount, note } = GrantFormSchema.parse(form);
	await models.transactions.grant({ orgId, actorId, amount: toPiastres(Number(amount)), note });
	revalidatePath(route("adminCompany", { id: orgId }));
	return null;
}
