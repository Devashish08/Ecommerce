# The nightly database copy, run as a Cloud Run job. Build from the repository
# root:  docker build -f deploy/backup/Dockerfile .
#
# pg_dump must not be older than the database server. A copy that this image
# makes needs pg_restore of this major version, or a newer one, to restore.
FROM postgres:18-alpine

RUN apk add --no-cache curl jq

COPY backend/scripts/backup_postgres.sh backend/scripts/backup_to_bucket.sh /usr/local/bin/

USER nobody:nobody

ENTRYPOINT ["/usr/local/bin/backup_to_bucket.sh"]
