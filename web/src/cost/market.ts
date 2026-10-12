/**
 * The market: how many jobs are posted in Egypt each month, and how many of them we would
 * run at our goal. We hire for every kind of role, not only tech.
 *
 * market         = the jobs posted on each job board, added up
 * jobs per month = market × our goal share
 *
 * Every number below is an assumption: edit it here, and the simulator at
 * /dev/pricing recomputes.
 */

/** Jobs posted in Egypt per month, by job board, all sectors. */
export const boards = [
	{ name: "LinkedIn", jobsPerMonth: 8_000 },
	{ name: "Wuzzuf", jobsPerMonth: 2_700 },
];

/**
 * The share of the market we are heading for: an aspiration, not a forecast of what we
 * will win soon.
 */
export const goalShare = 0.25;

/**
 * Share of jobs that are tech roles. Only their candidates have a GitHub for screening to
 * read. Assumed: we found no public breakdown of Egyptian job posts by sector.
 */
export const techShare = 0.15;

// ---------------------------------------------------------------------------------------
// Derived values: nothing to tune below this line, only the parameters above combined.

export const jobsPostedPerMonth = boards.reduce((sum, board) => sum + board.jobsPerMonth, 0);
/** The jobs we would run per month at our goal. They share the fixed monthly bills. */
export const jobsPerMonth = jobsPostedPerMonth * goalShare;
