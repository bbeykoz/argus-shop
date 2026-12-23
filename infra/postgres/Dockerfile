# PostgreSQL + pgBackRest (Faz 9i, ADR-0082). WAL segmentleri sürekli yedek deposuna arşivlenir;
# tam ve fark yedeklerini sunucudaki zamanlayıcı alır (infra/backup/backup.sh). age ve rclone kasa
# dökümü içindir (ADR-0083): döküm açık anahtarla şifrelenip kilitli kovaya akar.
FROM postgres:18-alpine
RUN apk add --no-cache pgbackrest age rclone \
  && install -d -o postgres -g postgres -m 750 /var/lib/pgbackrest /var/log/pgbackrest /tmp/pgbackrest
COPY --chmod=755 archive-push.sh /usr/local/bin/pgbackrest-archive-push
