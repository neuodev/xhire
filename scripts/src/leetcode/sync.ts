/**
 * Downloads the questions to this machine, as scraped, into tmp/leetcode/raw: the archive of
 * them (questions/leetcode.tar.gz, which leetcode:backup writes), fetched with wrangler from the
 * local bucket, or with --remote from production's, which needs only `wrangler login`. No keys
 * in scripts/.env either way.
 *
 * - Only reads the bucket; uploads nothing, anywhere.
 * - Adds the files tmp/leetcode/raw lacks; never replaces or deletes a file there.
 * - Has the questions as of the bucket's last backup.
 *
 * Usage: pnpm scripts leetcode:sync [-- --remote]
 */
import { ARCHIVE } from "@/leetcode/buckets";
import { FETCHED } from "@/leetcode/copy";
import { downloadArchive } from "@/lib/archive";
import { parseRemote } from "@/lib/args";

/** Whether to sync from production's bucket rather than the local one. */
const remote = parseRemote("pnpm scripts leetcode:sync [-- --remote]");

/**
 * The archive's files tmp/leetcode/raw lacks, added, and what that was:
 *   133 in the archive, 12 new → "the archive has 133 files: added 12 to tmp/leetcode/raw, which
 *   had the other 121"
 */
const synced = await downloadArchive({ dir: FETCHED, key: ARCHIVE, remote });
console.log(
	`the archive has ${synced.total} files: added ${synced.added} to tmp/leetcode/raw, which had the other ${synced.total - synced.added}`,
);
