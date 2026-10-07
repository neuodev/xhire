// The market: jobs posted in Egypt per month, narrowed step by step to the jobs we can
// win. We hire for every kind of role, not only tech.
//
// Every number below is an assumption: edit it here, run `pnpm scripts cost`, and the
// report recomputes.

export const market = {
	// TAM: every job posted in Egypt in a month, all sectors, online and offline.
	jobsPostedPerMonth: 8_000,
	// SAM: jobs posted on online job boards. Their employers already take applications
	// online and screen them at volume: the hiring we fit. Wuzzuf, the largest board,
	// carries ~2,700 a month; we take it as the measurable part of this market.
	onlineJobsPerMonth: 2_700,
	// SOM: the share of online jobs we win. Sets how many jobs share the fixed monthly
	// bills.
	captureShare: 0.02,
	// Share of jobs that are tech roles. Only their candidates have a GitHub for screening
	// to read. Assumed: we found no public breakdown of Egyptian job posts by sector.
	techShare: 0.15,
};

// SOM: the jobs we run per month.
export const jobsPerMonth = market.onlineJobsPerMonth * market.captureShare;
