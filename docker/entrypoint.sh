#!/bin/sh
set -e

# The server runs as the unprivileged "bun" user (uid 1000) that ships with
# the oven/bun image, not root. Installs from before that have a data
# directory owned by root, so when the container starts as root this hands
# the data directory to that user first (only when something in it isn't
# already theirs), then drops privileges. Starting the container as some
# other user (compose `user:`) skips all of this.
if [ "$(id -u)" = "0" ]; then
	DATA="${DATA_DIR:-/data}"
	mkdir -p "$DATA"
	if [ -n "$(find "$DATA" -xdev ! -user bun -print -quit 2>/dev/null)" ]; then
		echo "[entrypoint] giving $DATA to the bun user (one-time ownership fix)"
		chown -R bun:bun "$DATA"
	fi
	exec su-exec bun "$@"
fi

exec "$@"
