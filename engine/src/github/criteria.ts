/**
 * NOTE: these criteria live in the engine for now. Move them to @xhire/common once something
 * else needs them, such as web displaying a screening's questions and options.
 */

/**
 * The most repositories we read: Clef picks the ones worth a closer look with one question
 * each, and takes at most 64 questions a request.
 */
export const MAX_REPOSITORIES = 64;

/** The latest pull requests to others' repositories we read; the rest are only counted. */
export const MAX_PULL_REQUESTS = 20;

/** The latest issues on others' repositories we read; the rest are only counted. */
export const MAX_ISSUES = 20;
