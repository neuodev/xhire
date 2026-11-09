"use server";

import { batch, egp, type JobId, OrgIdSchema, type RetryPolicy, route, safe } from "@xhire/common";
import type { Page, Transaction } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";

import { requireManagement } from "@/auth/management";
import { GrantFormSchema } from "@/components/admin/schema";
import {
	type CompanyPage,
	isCompany,
	listCompanies,
	listMembers,
	listTransactions,
	type MemberPage,
} from "@/server/companies";
import { workflows } from "@/server/workflows";

/**
 * Management's server actions. Every export of a "use server" file is a public endpoint the
 * browser can call, so each re-checks the caller is in management, and nothing else is exported
 * from here.
 */

/** Where a page of companies or members starts, as the last page's `next` said: "20" → 20. */
const CompanyCursorSchema = z.coerce.number().int().nonnegative();

/**
 * The next page of the company's members, as its list scrolls to its end. `from` is the page before's
 * `next`, and anything else is an error.
 */
export async function loadMembers({
	companyId,
	from,
}: {
	companyId: string;
	from: string;
}): Promise<MemberPage> {
	await requireManagement();
	return listMembers({
		orgId: OrgIdSchema.parse(companyId),
		from: CompanyCursorSchema.parse(from),
	});
}

/** The next page of the company's transactions, after the page before's `next`. */
export async function loadTransactions({
	companyId,
	after,
}: {
	companyId: string;
	after: string;
}): Promise<Page<Transaction>> {
	await requireManagement();
	return listTransactions({ orgId: OrgIdSchema.parse(companyId), after });
}

/**
 * The next page of the companies the search finds, as /admin's list scrolls to its end. `from` is the
 * page before's `next`, and anything else is an error.
 *
 *   { query: "nile", from: "20" } → the 21st match on, and where the page after it starts
 */
export async function loadCompanies({
	query,
	from,
}: {
	query: string;
	from: string;
}): Promise<CompanyPage> {
	await requireManagement();
	return listCompanies({ query: z.string().parse(query), from: CompanyCursorSchema.parse(from) });
}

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

	/** Read before the grant, so a failed read cannot look like a grant that never happened. */
	const jobIds = await models.jobs.listOpenIds(orgId);
	await models.transactions.grant({
		orgId,
		actorId,
		amount: egp(Number(amount)).units,
		note,
	});

	/** After the response, so the member never waits on Temporal for credit already saved. */
	after(() => signalCreditAdded(jobIds));

	/** Its layout, so each of the company's tabs reads the credit afresh, not only the one open. */
	revalidatePath(route("adminCompany", { id: orgId }), "layout");
	return null;
}

/** How many jobs are signalled at once: 120 open jobs → 12 batches. */
const SIGNAL_BATCH = 10;

/** Each job's signal, tried 5 times: waiting 500 ms, then 1 s, 2 s and 4 s, about 7.5 s at most. */
const SIGNAL_RETRY: RetryPolicy = {
	maximumAttempts: 5,
	initialInterval: "500ms",
	backoffCoefficient: 2,
	maximumInterval: "4s",
};

/**
 * Tells each open job its organisation has more credit, a batch at a time, so it can run a round. Each
 * signal is tried again alone, so one failing never resends the others. One that still fails is logged
 * and never thrown: the credit is already granted, and an error here would invite granting it twice.
 * That job sees the credit at its next round, which any candidate's report starts.
 */
async function signalCreditAdded(jobIds: readonly JobId[]): Promise<void> {
	for (const jobs of batch(jobIds, SIGNAL_BATCH)) await Promise.all(jobs.map(signalJobCreditAdded));
}

/** Sends one job its signal, as `signalCreditAdded` says. */
async function signalJobCreditAdded(jobId: JobId): Promise<void> {
	const signalled = await safe(
		() => workflows().job.signal(jobId, "credit-added", {}),
		SIGNAL_RETRY,
	);
	if (signalled.errored()) console.error(`could not signal job ${jobId}`, signalled.error());
}
