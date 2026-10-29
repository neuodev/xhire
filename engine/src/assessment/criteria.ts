/**
 * The version of the assessment's evaluation, which every saved evaluation records. Bump it with
 * any change to a question, an option, or what is read.
 */
export const VERSION = 1;

/**
 * The most of a submission Clef reads in one request, in characters. Clef counts about 2.5
 * characters a token on code (github/criteria.ts), so 140,000 come to some 56K tokens, leaving
 * the rest of its 64K-token context to the questions. Read whole, in this order:
 *
 *   instructions   up to 20,000 characters (MAX_INSTRUCTIONS_LENGTH)       ~8K tokens
 *   rubric         up to 25 checks of 300 (MAX_CHECKS, MAX_CHECK_LENGTH)   ~3K tokens
 *   tree           300 paths, the shallowest first (MAX_TREE_PATHS)       ~5K tokens
 *   files          what is left, the most important first                 ~40K tokens or more
 *
 * The history is cut as GitHub screening's (github/criteria.ts): the latest 50 commits, bodies of
 * 300 characters (~8K tokens), and 20 pull requests and 20 issues, descriptions of 1,500 (~12K
 * tokens each).
 */
export const STATE_CHARACTERS = 140_000;

/**
 * What a file read adds to the text around its path and contents, in characters, as GitHub
 * screening's `file` section renders it (github/state.ts): "## " 3 + "\n\n" 2 + "```\n" 4 +
 * "\n```" 4 + "\n\n" between files 2 = 15.
 */
export const FILE_OVERHEAD_CHARACTERS = 15;
