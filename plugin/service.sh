#!/system/bin/sh
# NEXUS GAME OPTIMIZER - background Auto-Apply daemon
# Runs as an AxManager plugin process (AXERON_PLUGIN is inherited, never clear it).

case "$0" in
    */*) MODDIR=${0%/*} ;;
    *) MODDIR=. ;;
esac
MODDIR=$(cd "$MODDIR" 2>/dev/null && pwd || echo "$MODDIR")

if [ -n "$TMPDIR" ]; then
    STATE_DIR="$TMPDIR/nexus_game_optimizer"
elif [ -n "$AXERONDIR" ]; then
    STATE_DIR="$AXERONDIR/cache/nexus_game_optimizer"
else
    STATE_DIR="/data/local/tmp/nexus_game_optimizer"
fi

AUTO_FLAG="$STATE_DIR/auto_enabled"
PIDFILE="$STATE_DIR/auto_pid"
AUTO_LAST_FILE="$STATE_DIR/auto_last"
STATE_FILE="$STATE_DIR/anim_backup"
AUTO_APPLIED_FILE="$STATE_DIR/auto_applied"
AUTO_TARGET_FILE="$STATE_DIR/auto_target"
POLL_INTERVAL="${NEXUS_POLL_INTERVAL:-10}"

# Auto-Apply is off by default: exit quietly when AxManager starts the plugin.
[ -f "$AUTO_FLAG" ] || exit 0

pid_alive() {
    case "$1" in
        ''|*[!0-9]*) return 1 ;;
    esac
    kill -0 "$1" 2>/dev/null
}

if [ -f "$PIDFILE" ]; then
    old_pid=$(tr -d '\r\n ' < "$PIDFILE" 2>/dev/null)
    if [ "$old_pid" != "$$" ] && pid_alive "$old_pid"; then
        exit 0
    fi
fi

mkdir -p "$STATE_DIR" 2>/dev/null
printf '%s\n' "$$" > "$PIDFILE" 2>/dev/null

SLEEP_PID=""
cleanup() {
    if [ -n "$SLEEP_PID" ]; then
        kill "$SLEEP_PID" 2>/dev/null
    fi
    sh "$MODDIR/nexus.sh" auto-restore >/dev/null 2>&1
    if [ -f "$PIDFILE" ]; then
        current=$(tr -d '\r\n ' < "$PIDFILE" 2>/dev/null)
        if [ "$current" = "$$" ]; then
            rm -f "$PIDFILE"
        fi
    fi
    exit 0
}
trap cleanup TERM INT

last=""
while [ -f "$AUTO_FLAG" ]; do
    pkg=$(sh "$MODDIR/nexus.sh" foreground-pkg 2>/dev/null | tr -d '\r\n ')
    if [ -n "$pkg" ] && [ "$pkg" != "$last" ]; then
        last="$pkg"
        printf '%s\n' "$pkg" > "$AUTO_LAST_FILE" 2>/dev/null
    fi

    target=$(tr -d '\r\n ' < "$AUTO_TARGET_FILE" 2>/dev/null)
    if [ -z "$pkg" ]; then
        # Transient foreground read failure: keep current state.
        :
    elif [ -f "$STATE_FILE" ]; then
        # Manual Gaming Mode is active: keep the daemon paused.
        :
    elif [ -n "$target" ] && [ "$pkg" = "$target" ]; then
        sh "$MODDIR/nexus.sh" auto-apply "$pkg" >/dev/null 2>&1
    else
        if [ -f "$AUTO_APPLIED_FILE" ]; then
            sh "$MODDIR/nexus.sh" auto-restore >/dev/null 2>&1
        fi
    fi

    sleep "$POLL_INTERVAL" &
    SLEEP_PID=$!
    wait "$SLEEP_PID" 2>/dev/null
    SLEEP_PID=""
done

cleanup
