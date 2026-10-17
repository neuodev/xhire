/**
 * NOTE: these criteria live in the engine for now. Move them to @xhire/common once something
 * else needs them, such as web displaying a screening's questions and options.
 */

/**
 * Activity is measured over the last year of the contribution calendar, and again over its
 * last half, so a recent drop shows: daily over the year, rare over the last 6 months.
 */
export const YEAR_DAYS = 365;
export const HALF_YEAR_DAYS = 182;

/**
 * The calendar is cut into weeks and months from its newest day back; a month is 30 days, and
 * a part of a week or month left at the oldest end is not counted.
 */
export const DAYS_PER_WEEK = 7;
export const DAYS_PER_MONTH = 30;

/** Daily: on average, at least this many active days a week. 5 weekdays in 7 is daily. */
export const DAILY_DAYS_PER_WEEK = 4;

/**
 * Weekly and monthly: active in at least this share of the weeks (or months), 3 of every 4.
 * Active in 39 of 52 weeks is weekly; in 38, it falls to monthly if 9 of 12 months were.
 */
export const STEADY_SHARE = 0.75;

/**
 * Open source is regular from this many pull requests merged into others' public
 * repositories, and occasional below it, from 1.
 */
export const REGULAR_MERGED_PULL_REQUESTS = 5;

/**
 * The most repositories we read: Clef picks the ones worth a closer look with one question
 * each, and takes at most 64 questions a request.
 */
export const MAX_REPOSITORIES = 64;

/** The latest pull requests to others' repositories we read; the rest are only counted. */
export const MAX_PULL_REQUESTS = 20;

/** The latest issues on others' repositories we read; the rest are only counted. */
export const MAX_ISSUES = 20;
