# Scheduled SQLite backup sidecar: takes a consistent online snapshot of the DB
# and uploads it to a cloud remote (Google Drive) via rclone. See ../BACKUP.md.
FROM alpine:3.20
RUN apk add --no-cache sqlite rclone tzdata
COPY backup.sh /usr/local/bin/backup.sh
RUN chmod +x /usr/local/bin/backup.sh
ENTRYPOINT ["/usr/local/bin/backup.sh"]
