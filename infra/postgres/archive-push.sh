#!/bin/sh
# PostgreSQL archive_command (ADR-0082; pgBackRest adda "pgbackrest" arar): WAL segmentini pgBackRest deposuna gönderir.
# Depo bölümü (stanza) henüz yoksa oluşturup bir kez daha dener; yeni kurulumda elle adım gerekmez.
# Sıfır dışı çıkış kodunda PostgreSQL segmenti saklar ve daha sonra yeniden dener.
pgbackrest archive-push "$1" && exit 0
pgbackrest stanza-create && pgbackrest archive-push "$1"
