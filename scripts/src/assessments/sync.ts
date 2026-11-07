/**
 * Downloads the assessments to this machine, into tmp/assessments, then indexes them in the local
 * D1 `pnpm web dev` uses: the archive of them (assessments/curated.tar.gz, which
 * assessments:backup writes), fetched with wrangler from the local bucket, or with --remote from
 * production's, which needs only `wrangler login`. No keys in scripts/.env either way.
 *
 * - Only reads the bucket; uploads nothing, anywhere.
 * - Adds the files tmp/assessments lacks; never replaces or deletes a file there.
 * - Has the assessments as of the bucket's last backup.
 *
 * Usage: pnpm scripts assessments:sync [-- --remote]
 */

import { ARCHIVE } from "@/assessments/buckets";
import { LIBRARY } from "@/assessments/copy";
import { downloadArchive } from "@/lib/archive";
import { parseRemote } from "@/lib/args";

/** Whether to sync from production's bucket rather than the local one. */
const remote = parseRemote("pnpm scripts assessments:sync [-- --remote]");

/**
 * The archive's files tmp/assessments lacks, added, and what that was:
 *   40 in the archive, 3 new → "the archive has 40 files: added 3 to tmp/assessments, which had
 *   the other 37"
 */
const { added, total } = await downloadArchive({ dir: LIBRARY, key: ARCHIVE, remote });

console.log(
	`the archive has ${total} files: added ${added} to tmp/assessments, which had the other ${total - added}`,
);
