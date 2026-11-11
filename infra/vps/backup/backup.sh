#!/bin/sh
# Backs Temporal's two Postgres databases up into R2, each dump in the custom format pg_restore
# reads, under one folder per backup:
#   xhire/backups/postgres/2026-11-12T03-00-00Z/temporal_history.dump
#   xhire/backups/postgres/2026-11-12T03-00-00Z/temporal_visibility.dump
# then deletes the backups older than KEEP, however many are newer. A dump streams straight to
# R2; nothing is kept here.
#
#   backup once    one backup now (services.tf runs it before each delivery)
#   backup nightly one backup every INTERVAL, the first at once (compose.yaml's backup service)
#
# Postgres is reached as compose's postgres:5432, with PGPASSWORD; R2 through rclone's `r2`
# remote, which compose.yaml configures from the environment.

set -eu
set -o pipefail

# The databases backed up, and where in R2 their backups go: the `xhire` bucket's
# backups/postgres, which packages/common/src/storage.ts names as `storage.backups.postgres`.
DATABASES="temporal_history temporal_visibility"
FOLDER="r2:xhire/backups/postgres"

# How long every backup is kept (30 days, a month back), and how often the nightly loop takes one
# (24 hours).
KEEP=30d
INTERVAL=24h

# One backup: every database dumped into a folder named for the time, in UTC.
#   2026-11-12T03-00-00Z
backup() {
	stamp=$(date -u +%Y-%m-%dT%H-%M-%SZ)
	for database in $DATABASES; do
		pg_dump --host=postgres --username=temporal --format=custom "$database" |
			rclone rcat "$FOLDER/$stamp/$database.dump"
	done
	echo "backed up $DATABASES to $FOLDER/$stamp"
}

# Deletes every dump written more than KEEP ago, then the folders it leaves empty; every backup of
# the last KEEP stays, however many. Run after a backup succeeds, so a failed one never deletes
# anything:
#   backups from 40, 31, 12 and 0 days ago → the 40- and 31-day ones deleted
prune() {
	rclone delete --min-age "$KEEP" "$FOLDER"
	rclone rmdirs --leave-root "$FOLDER"
}

mode="${1:-}"

if [ "$mode" = "once" ]; then
	backup
	prune
	exit 0
fi

if [ "$mode" = "nightly" ]; then
	while :; do
		backup
		prune
		sleep "$INTERVAL"
	done
fi

echo "usage: backup once|nightly" >&2
exit 1
