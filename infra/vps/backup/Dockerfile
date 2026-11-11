# What backs Postgres up into R2: Postgres's own image, for a pg_dump of the server's version,
# with rclone beside it to stream the dumps to R2. Built on the droplet by compose; both pinned.
FROM rclone/rclone:1.76.0 AS rclone

FROM postgres:17.11-alpine
COPY --from=rclone /usr/local/bin/rclone /usr/local/bin/rclone
COPY backup.sh /usr/local/bin/backup
RUN chmod 0755 /usr/local/bin/backup
ENTRYPOINT ["backup"]
