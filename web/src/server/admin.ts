"use server";

import { batch, egp, type JobId, OrgIdSchema, type RetryPolicy, route, safe } from "@xhire/common";
import { CursorSchema, type Member, type Page, type Transaction } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";

import { requireManagement } from "@/auth/management";
import { GrantFormSchema } from "@/components/admin/schema";
import { type CompanyPage, listCompanies, listMembers, listTransactions } from "@/server/companies";
import { workflows } from "@/server/workflows";

/**
 * Management's server actions. Every export of a "use server" file is a public endpoint the
 * browser can call, so each re-checks the caller is in management, and nothing else is exported
 * from here.
 */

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

/** A page of the company's members, after the page before's `next`; the first with null. */
export async function loadCompanyMembers({
	companyId,
	after,
}: {
	/** The company whose members are listed, as the browser sent it. */
	companyId: string;
	/** Where the page starts, the cursor the page before gave; null for the first. */
	after: string | null;
}): Promise<Page<Member>> {
	await requireManagement();
	return listMembers({
		orgId: OrgIdSchema.parse(companyId),
		after: CursorSchema.nullable().parse(after),
	});
}

/**
 * The next page of the companies the search finds, as /admin's list scrolls to its end. `after` is
 * the page before's `next`, and anything else is an error.
 */
export async function loadCompanies({
	query,
	after,
}: {
	query: string;
	after: string;
}): Promise<CompanyPage> {
	await requireManagement();
	return listCompanies({ query: z.string().parse(query), after: CursorSchema.parse(after) });
}

/**
 * Lets the company in from the waitlist, or puts it back, its whole team with it, from its page.
 * Its layout reads it afresh, so each tab shows it.
 */
export async function setEarlyAccess({
	companyId,
	on,
}: {
	companyId: string;
	on: boolean;
}): Promise<void> {
	await requireManagement();
	const id = OrgIdSchema.parse(companyId);
	await models.organizations.setEarlyAccess({ id, on: z.boolean().parse(on) });
	revalidatePath(route("adminCompany", { id }), "layout");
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
	const company = await models.organizations.read(orgId);
	if (company === null) notFound();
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
