#!/system/bin/sh
# NEXUS GAME OPTIMIZER - helper script (BusyBox ash / AxManager)

case "$0" in
    */*) SCRIPT_DIR=${0%/*} ;;
    *) SCRIPT_DIR=. ;;
esac
SCRIPT_DIR=$(cd "$SCRIPT_DIR" 2>/dev/null && pwd || echo "$SCRIPT_DIR")

if [ -n "$TMPDIR" ]; then
    STATE_DIR="$TMPDIR/nexus_game_optimizer"
elif [ -n "$AXERONDIR" ]; then
    STATE_DIR="$AXERONDIR/cache/nexus_game_optimizer"
else
    STATE_DIR="/data/local/tmp/nexus_game_optimizer"
fi
STATE_FILE="$STATE_DIR/anim_backup"
GAME_FILE="$STATE_DIR/game_pkg"
GAME_RESULT_FILE="$STATE_DIR/game_mode_result"
AUTO_FLAG="$STATE_DIR/auto_enabled"
AUTO_TARGET_FILE="$STATE_DIR/auto_target"
AUTO_APPLIED_FILE="$STATE_DIR/auto_applied"
AUTO_ANIM_BACKUP="$STATE_DIR/auto_anim_backup"
AUTO_RESULT_FILE="$STATE_DIR/auto_result"
AUTO_LAST_FILE="$STATE_DIR/auto_last"
OVERLAY_PKG_FILE="$STATE_DIR/game_overlay_pkg"
LEGACY_OVERLAY_CONFIG="mode=2,downscaleFactor=0.9"
PIDFILE="$STATE_DIR/auto_pid"
LOCK_DIR="$STATE_DIR/lock"
LOCKED=0
REFRESH_BACKUP="$STATE_DIR/refresh_backup"
DND_BACKUP="$STATE_DIR/dnd_backup"
PROFILE_DIR="$STATE_DIR/profiles"
GOV_BACKUP="$STATE_DIR/governor_backup"
FPS_OVERLAY_FLAG="$STATE_DIR/fps_overlay_on"
FPS_LOOP_PID="$STATE_DIR/fps_loop.pid"
FPS_FILE_PATH="/sdcard/Android/data/com.nexus.fpsoverlay/files/fps.txt"
MEMINFO_FILE="${NEXUS_MEMINFO:-/proc/meminfo}"
CPU_ROOT="${NEXUS_CPU_ROOT:-/sys/devices/system/cpu}"


# --- NEXUS PRO license ---
if [ -n "$AXERONDIR" ]; then
    LICENSE_DIR="$AXERONDIR/nexus_game_optimizer"
else
    _axdir=$(dirname "$(dirname "$SCRIPT_DIR")")
    if [ -d "$_axdir/plugins" ]; then
        LICENSE_DIR="$_axdir/nexus_game_optimizer"
    else
        LICENSE_DIR="$STATE_DIR"
    fi
fi
LICENSE_FILE="$LICENSE_DIR/license.key"
LICENSE_FILE_OLD="$SCRIPT_DIR/license.key"
device_code() {
    _aid=$(settings get secure android_id 2>/dev/null)
    if [ -z "$_aid" ] || [ "$_aid" = "null" ] || [ "$_aid" = "None" ]; then
        _aid=$(getprop ro.serialno 2>/dev/null)
    fi
    _model=$(getprop ro.product.model 2>/dev/null)
    printf '%s|%s' "$_aid" "$_model" | sha256sum | cut -c1-8
}
valid_license() {
    if [ ! -f "$LICENSE_FILE" ] && [ -f "$LICENSE_FILE_OLD" ]; then
        mkdir -p "$LICENSE_DIR" 2>/dev/null
        cp "$LICENSE_FILE_OLD" "$LICENSE_FILE" 2>/dev/null
    fi
    [ -f "$LICENSE_FILE" ] || return 1
    _key=$(tr -d ' 
' < "$LICENSE_FILE")
    case "$_key" in
        NEXUS-????????-*) ;;
        *) return 1 ;;
    esac
    _id=$(printf '%s' "$_key" | cut -d- -f2 | tr 'A-Z' 'a-z')
    [ "$_id" = "$(device_code)" ] || return 1
    _bin=$(command -v nexusverify 2>/dev/null)
    [ -n "$_bin" ] || _bin="$SCRIPT_DIR/system/bin/nexusverify"
    [ -x "$_bin" ] || return 1
    "$_bin" "$_id" "$_key" >/dev/null 2>&1
}
require_pro() {
    if ! valid_license; then
        echo "PRO_REQUIRED: Fitur PRO. Aktifkan license key NEXUS-xxxx-xxxx dulu."
        exit 42
    fi
}
license_set() {
    [ -n "$1" ] || { echo "LICENSE_EMPTY"; exit 1; }
    mkdir -p "$LICENSE_DIR" 2>/dev/null
    printf '%s' "$1" > "$LICENSE_FILE"
    chmod 600 "$LICENSE_FILE" 2>/dev/null
    if valid_license; then echo "LICENSE_OK"; else echo "LICENSE_INVALID"; exit 1; fi
}
license_status() {
    if valid_license; then echo "PRO_ACTIVE"; else echo "PRO_INACTIVE"; fi
}


profile_file() { printf '%s/%s' "$PROFILE_DIR" "$1"; }
get_profile_val() {
    _pf=$(profile_file "$1")
    _v=""
    if [ -f "$_pf" ]; then
        _v=$(grep "^$2=" "$_pf" 2>/dev/null | head -n 1 | cut -d= -f2 | tr -d '\r')
    fi
    if [ "$_v" != "0" ] && [ "$_v" != "1" ]; then _v="$3"; fi
    printf '%s' "$_v"
}
profile_set() {
    if ! valid_pkg "$1"; then echo "PROFILE=INVALID"; return 0; fi
    [ -d "$PROFILE_DIR" ] || mkdir -p "$PROFILE_DIR" 2>/dev/null
    _r=$(printf '%s' "$2" | cut -c1)
    _d=$(printf '%s' "$2" | cut -c2)
    [ "$_r" = "1" ] || _r=0
    [ "$_d" = "1" ] || _d=0
    printf 'refresh=%s\ndnd=%s\n' "$_r" "$_d" > "$(profile_file "$1")"
    echo "PROFILE=OK"
}
max_refresh_rate() {
    _rates=$(dumpsys display 2>/dev/null | grep -oE 'fps=[0-9.]+' | cut -d= -f2 | sort -n | tail -n 1)
    if [ -z "$_rates" ] || [ "$_rates" = "null" ]; then
        _rates=$(settings get system peak_refresh_rate 2>/dev/null | tr -d '\r')
    fi
    if [ -z "$_rates" ] || [ "$_rates" = "null" ]; then _rates=90; fi
    printf '%s' "$_rates"
}
apply_refresh_max() {
    [ -d "$STATE_DIR" ] || mkdir -p "$STATE_DIR" 2>/dev/null
    if [ ! -f "$REFRESH_BACKUP" ]; then
        {
            echo "peak=$(settings get system peak_refresh_rate 2>/dev/null | tr -d '\r')"
            echo "minv=$(settings get system min_refresh_rate 2>/dev/null | tr -d '\r')"
        } > "$REFRESH_BACKUP"
    fi
    _max=$(max_refresh_rate)
    settings put system peak_refresh_rate "$_max" >/dev/null 2>&1 || settings put secure peak_refresh_rate "$_max" >/dev/null 2>&1
    settings put system min_refresh_rate "$_max" >/dev/null 2>&1 || settings put secure min_refresh_rate "$_max" >/dev/null 2>&1
    echo "REFRESH_MAX=$_max"
}
restore_sys_setting() {
    if [ -z "$2" ] || [ "$2" = "null" ]; then
        settings delete system "$1" >/dev/null 2>&1
        settings delete secure "$1" >/dev/null 2>&1
    else
        settings put system "$1" "$2" >/dev/null 2>&1
    fi
}
restore_refresh() {
    [ -f "$REFRESH_BACKUP" ] || return 0
    peak=""; minv=""
    . "$REFRESH_BACKUP"
    restore_sys_setting peak_refresh_rate "$peak"
    restore_sys_setting min_refresh_rate "$minv"
    rm -f "$REFRESH_BACKUP"
}
apply_dnd() {
    [ -d "$STATE_DIR" ] || mkdir -p "$STATE_DIR" 2>/dev/null
    if [ ! -f "$DND_BACKUP" ]; then
        echo "zen=$(settings get global zen_mode 2>/dev/null | tr -d '\r')" > "$DND_BACKUP"
    fi
    settings put global zen_mode 3 >/dev/null 2>&1
    echo "DND=ON"
}
restore_dnd() {
    [ -f "$DND_BACKUP" ] || return 0
    zen=""
    . "$DND_BACKUP"
    restore_one zen_mode "$zen"
    rm -f "$DND_BACKUP"
}
apply_governor_perf() {
    _uid=$(id -u 2>/dev/null)
    if [ "$_uid" != "0" ]; then echo "GOVERNOR=SKIPPED_NO_ROOT"; return 0; fi
    [ -d "$STATE_DIR" ] || mkdir -p "$STATE_DIR" 2>/dev/null
    for _g in "$CPU_ROOT"/cpu[0-9]*/cpufreq/scaling_governor; do
        [ -f "$_g" ] || continue
        _avail=$(cat "$(dirname "$_g")/scaling_available_governors" 2>/dev/null)
        case " $_avail " in *" performance "*) ;; *) continue ;; esac
        if [ ! -f "$GOV_BACKUP" ] || ! grep -q "^$_g=" "$GOV_BACKUP" 2>/dev/null; then
            echo "$_g=$(cat "$_g" 2>/dev/null)" >> "$GOV_BACKUP"
        fi
        echo performance > "$_g" 2>/dev/null
    done
    echo "GOVERNOR=PERFORMANCE"
}
restore_governor() {
    [ -f "$GOV_BACKUP" ] || return 0
    while IFS='=' read -r _path _val; do
        [ -n "$_path" ] && [ -n "$_val" ] && echo "$_val" > "$_path" 2>/dev/null
    done < "$GOV_BACKUP"
    rm -f "$GOV_BACKUP"
}
apply_gaming_extras() {
    _pkg="$1"
    _r=0; _d=0
    if [ -n "$_pkg" ] && valid_pkg "$_pkg" && [ -f "$(profile_file "$_pkg")" ]; then
        _r=$(get_profile_val "$_pkg" refresh 0)
        _d=$(get_profile_val "$_pkg" dnd 0)
    fi
    [ "$_r" = "1" ] && apply_refresh_max
    [ "$_d" = "1" ] && apply_dnd
    if valid_license; then
        apply_governor_perf
        fps_overlay_on
    fi
}
restore_gaming_extras() {
    fps_overlay_off >/dev/null 2>&1
    restore_refresh
    restore_dnd
    restore_governor
}

compute_fps_value() {
    _pkg="$1"
    _sf_layer=$(dumpsys SurfaceFlinger --list 2>/dev/null | grep "SurfaceView\[$_pkg/" | grep "(BLAST)" | tail -n 1)
    if [ -z "$_sf_layer" ]; then
        _sf_layer=$(dumpsys SurfaceFlinger --list 2>/dev/null | grep "SurfaceView\[$_pkg/" | tail -n 1)
    fi
    if [ -n "$_sf_layer" ]; then
        _sf_fps=$(dumpsys SurfaceFlinger --latency "$_sf_layer" 2>/dev/null | awk '
NR==1 { next }
NF==3 && $2>0 && $2<9223372036854775807 {
    if (n==0) first=$2
    last=$2
    n++
}
END {
    if (n>2 && last>first) printf "%.1f", (n-1)/((last-first)/1000000000)
    else print "0"
}')
        if [ -n "$_sf_fps" ] && [ "$_sf_fps" != "0" ]; then
            printf '%s' "$_sf_fps"
            return 0
        fi
    fi
    _out=$(dumpsys gfxinfo "$_pkg" framestats 2>/dev/null)
    printf '%s\n' "$_out" | awk -F, '/^Flags,/ { for (i=1;i<=NF;i++) if ($i=="IntendedVsync") col=i; next } /^[0-9]+,/ && col && $col+0>0 { if (n==0) first=$col; last=$col; n++ } END { if (n>2 && last>first) printf "%.1f", (n-1)/((last-first)/1000000000); else print "0" }'
}
run_fps_loop() {
    [ -d "$STATE_DIR" ] || mkdir -p "$STATE_DIR" 2>/dev/null
    printf '%s\n' "$$" > "$FPS_LOOP_PID"
    touch "$FPS_OVERLAY_FLAG"
    while [ -f "$FPS_OVERLAY_FLAG" ]; do
        mkdir -p "$(dirname "$FPS_FILE_PATH")" 2>/dev/null
        _fp=$(foreground_pkg)
        if valid_pkg "$_fp"; then
            _fv=$(compute_fps_value "$_fp")
        else
            _fv="--"
        fi
        printf '%s FPS' "$_fv" > "$FPS_FILE_PATH.tmp" 2>/dev/null && chmod 644 "$FPS_FILE_PATH.tmp" 2>/dev/null && mv "$FPS_FILE_PATH.tmp" "$FPS_FILE_PATH" 2>/dev/null
        sleep 1
    done
    rm -f "$FPS_LOOP_PID"
}
fps_overlay_on() {
    [ -d "$STATE_DIR" ] || mkdir -p "$STATE_DIR" 2>/dev/null
    if ! pm list packages 2>/dev/null | grep -q '^package:com\.nexus\.fpsoverlay$'; then
        _inst=$(pm install -r "$SCRIPT_DIR/system/bin/fpsoverlay.apk" 2>&1)
        if ! pm list packages 2>/dev/null | grep -q '^package:com\.nexus\.fpsoverlay$'; then
            rm -f "$FPS_OVERLAY_FLAG"
            echo "FPS_OVERLAY=INSTALL_FAILED:$(printf '%s' "$_inst" | tr '\n' ' ' | cut -c1-120)"
            return 1
        fi
    fi
    printf '1\n' > "$FPS_OVERLAY_FLAG"
    appops set --uid com.nexus.fpsoverlay SYSTEM_ALERT_WINDOW allow >/dev/null 2>&1
    appops set com.nexus.fpsoverlay SYSTEM_ALERT_WINDOW allow >/dev/null 2>&1
    mkdir -p "$(dirname "$FPS_FILE_PATH")" 2>/dev/null
    printf '%s' "-- FPS" > "$FPS_FILE_PATH" 2>/dev/null
    chmod 644 "$FPS_FILE_PATH" 2>/dev/null
    _alive=0
    if [ -f "$FPS_LOOP_PID" ]; then
        _old=$(cat "$FPS_LOOP_PID" 2>/dev/null)
        if [ -n "$_old" ] && kill -0 "$_old" 2>/dev/null; then
            _alive=1
        fi
    fi
    if [ "$_alive" = "0" ]; then
        if command -v nohup >/dev/null 2>&1; then
            nohup sh "$SCRIPT_DIR/nexus.sh" fps-loop >/dev/null 2>&1 </dev/null &
            printf '%s\n' "$!" > "$FPS_LOOP_PID"
        else
            setsid sh "$SCRIPT_DIR/nexus.sh" fps-loop >/dev/null 2>&1 </dev/null &
            printf '%s\n' "$!" > "$FPS_LOOP_PID"
        fi
    fi
    _st=$(am start -n com.nexus.fpsoverlay/.MainActivity 2>&1)
    if printf '%s' "$_st" | grep -qiE 'Error:|Exception'; then
        echo "FPS_OVERLAY=START_FAILED:$(printf '%s' "$_st" | tr '\n' ' ' | cut -c1-120)"
        return 1
    fi
    echo "FPS_OVERLAY=ON"
}
fps_overlay_off() {
    rm -f "$FPS_OVERLAY_FLAG"
    if [ -f "$FPS_LOOP_PID" ]; then
        _pid=$(cat "$FPS_LOOP_PID" 2>/dev/null)
        [ -n "$_pid" ] && kill "$_pid" >/dev/null 2>&1
        rm -f "$FPS_LOOP_PID"
    fi
    am force-stop com.nexus.fpsoverlay >/dev/null 2>&1
    echo "FPS_OVERLAY=OFF"
}

extras_status() {
    if [ -f "$REFRESH_BACKUP" ]; then echo "REFRESH=ON"; else echo "REFRESH=OFF"; fi
    if [ -f "$DND_BACKUP" ]; then echo "DND=ON"; else echo "DND=OFF"; fi
    if [ -f "$FPS_OVERLAY_FLAG" ]; then echo "FPS_OVERLAY=ON"; else echo "FPS_OVERLAY=OFF"; fi
}

run_trimcache() {
    out=$(pm trim-caches 1G 2>&1); rc=$?
    if [ $rc -eq 0 ]; then
        echo "TRIMCACHE=OK"
    else
        echo "TRIMCACHE=FAILED|$(printf '%s' "$out" | tr '\r\n' '  ' | cut -c1-160)"
    fi
}
run_fps() {
    pkg="$1"
    if ! valid_pkg "$pkg"; then echo "FPS=INVALID"; return 0; fi
    fpsv=$(compute_fps_value "$pkg")
    frames=$(dumpsys gfxinfo "$pkg" framestats 2>/dev/null | awk -F, '/^Flags,/ { for (i=1;i<=NF;i++) if ($i=="IntendedVsync") col=i; next } /^[0-9]+,/ && col && $col+0>0 { n++ } END { print (n>0 ? n-1 : 0) }')
    echo "FPSPKG=$pkg"
    echo "FPS=${fpsv:-0}"
    echo "FRAMES=${frames:-0}"
}
run_thermal() {
    dumpsys thermalservice 2>/dev/null | awk -F'[=,{}]+' '{ name=""; val=""; for(i=1;i<=NF;i++){ if($i=="mName") name=$(i+1); if($i=="mValue") val=$(i+1) } if(name!="" && val!="") print name, val }' | while read -r tn tv; do
        case "$tn" in
            *battery*) echo "BATTERY_TEMP=$tv" ;;
            *cpu*|*soc*|*skin*) echo "CPU_TEMP=$tv" ;;
        esac
    done
}
run_ultra() {
    backup_settings
    run_boost
    run_trimcache
    if apply_animation; then echo "ANIMATION=ON"; else echo "ANIMATION=FAILED"; fi
    apply_refresh_max
    apply_dnd
    apply_governor_perf
    echo "ULTRA=OK"
}

get_setting() {
    settings get global "$1" 2>/dev/null | tr -d '\r'
}

put_setting() {
    settings put global "$1" "$2" >/dev/null 2>&1
}

backup_settings() {
    [ -d "$STATE_DIR" ] || mkdir -p "$STATE_DIR" 2>/dev/null
    if [ ! -f "$STATE_FILE" ]; then
        {
            echo "window=$(get_setting window_animation_scale)"
            echo "transition=$(get_setting transition_animation_scale)"
            echo "animator=$(get_setting animator_duration_scale)"
        } > "$STATE_FILE"
    fi
}

apply_animation() {
    if ! put_setting window_animation_scale 0.5; then
        return 1
    fi
    if ! put_setting transition_animation_scale 0.5; then
        return 1
    fi
    if ! put_setting animator_duration_scale 0.5; then
        return 1
    fi
    return 0
}

restore_one() {
    name="$1"
    value="$2"
    if [ -z "$value" ] || [ "$value" = "null" ]; then
        settings delete global "$name" >/dev/null 2>&1
    else
        put_setting "$name" "$value"
    fi
}

restore_animation() {
    if [ ! -f "$STATE_FILE" ]; then
        return 0
    fi

    window=""
    transition=""
    animator=""
    . "$STATE_FILE"

    restore_one window_animation_scale "$window"
    restore_one transition_animation_scale "$transition"
    restore_one animator_duration_scale "$animator"

    rm -f "$STATE_FILE"
    return 0
}

valid_pkg() {
    case "$1" in
        ""|.*|*.|*[!A-Za-z0-9._]*) return 1 ;;
    esac
    case "$1" in
        *.*) return 0 ;;
    esac
    return 1
}

read_file_trim() {
    if [ -f "$1" ]; then
        tr -d '\r\n' < "$1" 2>/dev/null | cut -c1-200
    fi
}

read_stored_pkg() {
    read_file_trim "$GAME_FILE"
}

write_stored_pkg() {
    [ -d "$STATE_DIR" ] || mkdir -p "$STATE_DIR" 2>/dev/null
    printf '%s\n' "$1" > "$GAME_FILE"
}

# Game Mode overlay forcing was removed because it could stop games that did
# not opt into Android Game Mode (e.g. Roblox) from launching. These helpers
# only clean up any legacy overlay left behind by the earlier build.
device_config_cmd() {
    if command -v device_config >/dev/null 2>&1; then
        device_config "$@"
    else
        return 127
    fi
}

cleanup_legacy_overlay_for_pkg() {
    lp="$1"
    if ! valid_pkg "$lp"; then
        return 0
    fi
    command -v device_config >/dev/null 2>&1 || return 0
    cur=$(device_config_cmd get game_overlay "$lp" 2>/dev/null | tr -d '\r\n')
    if [ "$cur" = "$LEGACY_OVERLAY_CONFIG" ]; then
        device_config_cmd delete game_overlay "$lp" >/dev/null 2>&1 || true
    fi
}

restore_game_overlay() {
    opkg=$(read_file_trim "$OVERLAY_PKG_FILE")
    if [ -n "$opkg" ] && valid_pkg "$opkg"; then
        cleanup_legacy_overlay_for_pkg "$opkg"
    fi
    rm -f "$OVERLAY_PKG_FILE"
}

cleanup_legacy_overlays() {
    restore_game_overlay
    for lp in "$(read_stored_pkg)" "$(read_file_trim "$AUTO_TARGET_FILE")" "$(read_file_trim "$AUTO_APPLIED_FILE")"; do
        [ -n "$lp" ] && cleanup_legacy_overlay_for_pkg "$lp"
    done
    return 0
}

cleanup_all_legacy_overlays() {
    cleanup_legacy_overlays
    for lp in $(list_apps 2>/dev/null); do
        cleanup_legacy_overlay_for_pkg "$lp"
    done
    return 0
}

reset_game_mode() {
    old_pkg=$(read_stored_pkg)
    if [ -n "$old_pkg" ] && valid_pkg "$old_pkg"; then
        cmd game mode standard "$old_pkg" >/dev/null 2>&1 || true
    fi
    cleanup_legacy_overlays
    rm -f "$GAME_RESULT_FILE"
}

apply_game_mode() {
    pkg="$1"
    if [ -z "$pkg" ]; then
        echo "GAME_MODE=SKIPPED"
        return 0
    fi
    if ! valid_pkg "$pkg"; then
        echo "GAME_MODE=INVALID"
        return 0
    fi
    if ! command -v cmd >/dev/null 2>&1; then
        echo "GAME_MODE=UNAVAILABLE"
        return 0
    fi

    old_pkg=$(read_stored_pkg)
    if [ -n "$old_pkg" ] && [ "$old_pkg" != "$pkg" ] && valid_pkg "$old_pkg"; then
        cmd game mode standard "$old_pkg" >/dev/null 2>&1 || true
    fi
    cleanup_legacy_overlays
    cleanup_legacy_overlay_for_pkg "$pkg"
    rm -f "$GAME_FILE" "$GAME_RESULT_FILE"

    out=$(cmd game mode performance "$pkg" 2>&1)
    rc=$?
    out=$(printf '%s' "$out" | tr '\r\n' '  ' | cut -c1-160)
    write_stored_pkg "$pkg"
    if [ $rc -eq 0 ]; then
        printf 'OK\n' > "$GAME_RESULT_FILE"
        echo "GAME_MODE=OK"
    else
        if [ -n "$out" ]; then
            result="NOT_SUPPORTED|$out"
        else
            result="NOT_SUPPORTED|cmd exit $rc"
        fi
        printf '%s\n' "$result" > "$GAME_RESULT_FILE"
        echo "GAME_MODE=$result"
    fi
    return 0
}

launch_game() {
    pkg="$1"
    if ! valid_pkg "$pkg"; then
        echo "LAUNCH=INVALID"
        return 0
    fi
    cleanup_legacy_overlays >/dev/null 2>&1
    cleanup_legacy_overlay_for_pkg "$pkg" >/dev/null 2>&1

    if ! command -v am >/dev/null 2>&1; then
        echo "LAUNCH=UNAVAILABLE"
        return 0
    fi

    component=""
    if command -v cmd >/dev/null 2>&1; then
        component=$(cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.LAUNCHER "$pkg" 2>/dev/null | tr -d '\r' | grep -E '^[A-Za-z0-9._]+/[A-Za-z0-9._$]+$' | tail -n 1)
    fi

    if [ -n "$component" ]; then
        out=$(am start -n "$component" 2>&1)
        rc=$?
    elif command -v monkey >/dev/null 2>&1; then
        out=$(monkey -p "$pkg" -c android.intent.category.LAUNCHER 1 2>&1)
        rc=$?
        component="$pkg"
    else
        echo "LAUNCH=UNAVAILABLE"
        return 0
    fi

    if [ $rc -eq 0 ] && ! printf '%s' "$out" | grep -qiE 'Error|Exception|No activities|aborted'; then
        echo "LAUNCH=OK|$component"
    else
        detail=$(printf '%s' "$out" | tr '\r\n' '  ' | cut -c1-160)
        if [ -n "$detail" ]; then
            echo "LAUNCH=FAILED|$detail"
        else
            echo "LAUNCH=FAILED|am exit $rc"
        fi
    fi
    return 0
}

pid_alive() {
    case "$1" in
        ''|*[!0-9]*) return 1 ;;
    esac
    kill -0 "$1" 2>/dev/null
}

release_lock() {
    if [ "${LOCKED:-0}" = "1" ]; then
        rm -rf "$LOCK_DIR" 2>/dev/null
        LOCKED=0
    fi
}

acquire_lock() {
    [ -d "$STATE_DIR" ] || mkdir -p "$STATE_DIR" 2>/dev/null
    tries=0
    while ! mkdir "$LOCK_DIR" 2>/dev/null; do
        owner=$(read_file_trim "$LOCK_DIR/pid" 2>/dev/null)
        if [ -n "$owner" ] && ! pid_alive "$owner"; then
            rm -rf "$LOCK_DIR" 2>/dev/null
            continue
        fi
        tries=$((tries + 1))
        if [ "$tries" -ge 80 ]; then
            rm -rf "$LOCK_DIR" 2>/dev/null
            tries=0
        fi
        sleep 0.1 2>/dev/null || sleep 1
    done
    printf '%s\n' "$$" > "$LOCK_DIR/pid" 2>/dev/null
    LOCKED=1
    trap 'release_lock' EXIT
    trap 'release_lock; exit 1' INT TERM
}

auto_restore() {
    if [ -f "$AUTO_ANIM_BACKUP" ]; then
        window=""
        transition=""
        animator=""
        . "$AUTO_ANIM_BACKUP"
        restore_one window_animation_scale "$window"
        restore_one transition_animation_scale "$transition"
        restore_one animator_duration_scale "$animator"
        rm -f "$AUTO_ANIM_BACKUP"
    fi

    ap_pkg=$(read_file_trim "$AUTO_APPLIED_FILE")
    if [ -n "$ap_pkg" ] && valid_pkg "$ap_pkg"; then
        cmd game mode standard "$ap_pkg" >/dev/null 2>&1 || true
    fi
    restore_gaming_extras
    restore_game_overlay
    rm -f "$AUTO_APPLIED_FILE" "$AUTO_RESULT_FILE"
    return 0
}

auto_apply() {
    pkg="$1"
    if [ ! -f "$AUTO_FLAG" ]; then
        return 0
    fi
    if [ -f "$STATE_FILE" ]; then
        return 0
    fi
    if ! valid_pkg "$pkg"; then
        return 1
    fi
    target=$(read_file_trim "$AUTO_TARGET_FILE")
    if [ "$target" != "$pkg" ]; then
        return 0
    fi

    applied=$(read_file_trim "$AUTO_APPLIED_FILE")
    if [ -n "$applied" ] && [ "$applied" = "$pkg" ]; then
        return 0
    fi
    if [ -n "$applied" ] || [ -f "$AUTO_ANIM_BACKUP" ]; then
        auto_restore >/dev/null 2>&1
    fi

    [ -d "$STATE_DIR" ] || mkdir -p "$STATE_DIR" 2>/dev/null
    {
        echo "window=$(get_setting window_animation_scale)"
        echo "transition=$(get_setting transition_animation_scale)"
        echo "animator=$(get_setting animator_duration_scale)"
    } > "$AUTO_ANIM_BACKUP"

    if ! apply_animation; then
        auto_restore >/dev/null 2>&1
        return 1
    fi

    apply_gaming_extras "$pkg"
    printf '%s\n' "$pkg" > "$AUTO_APPLIED_FILE"

    if ! command -v cmd >/dev/null 2>&1; then
        echo "UNAVAILABLE" > "$AUTO_RESULT_FILE"
        return 0
    fi

    out=$(cmd game mode performance "$pkg" 2>&1)
    rc=$?
    if [ $rc -eq 0 ]; then
        echo "OK" > "$AUTO_RESULT_FILE"
    else
        out=$(printf '%s' "$out" | tr '\r\n' '  ' | cut -c1-160)
        if [ -n "$out" ]; then
            echo "NOT_SUPPORTED|$out" > "$AUTO_RESULT_FILE"
        else
            echo "NOT_SUPPORTED|cmd exit $rc" > "$AUTO_RESULT_FILE"
        fi
    fi
    return 0
}

auto_on() {
    pkg="$1"
    if ! valid_pkg "$pkg"; then
        echo "AUTO=ERROR"
        echo "ERROR=Pilih target game yang valid."
        return 0
    fi

    if [ -f "$STATE_FILE" ]; then
        restore_animation
        restore_gaming_extras
        reset_game_mode
        rm -f "$GAME_FILE"
    fi
    if [ -f "$AUTO_APPLIED_FILE" ] || [ -f "$AUTO_ANIM_BACKUP" ]; then
        auto_restore >/dev/null 2>&1
    fi

    [ -d "$STATE_DIR" ] || mkdir -p "$STATE_DIR" 2>/dev/null
    printf '%s\n' "$pkg" > "$AUTO_TARGET_FILE"
    : > "$AUTO_FLAG"

    if ! pid_alive "$(read_file_trim "$PIDFILE")"; then
        rm -f "$PIDFILE"
        if command -v setsid >/dev/null 2>&1; then
            setsid sh "$SCRIPT_DIR/service.sh" >/dev/null 2>&1 </dev/null &
        elif command -v nohup >/dev/null 2>&1; then
            nohup sh "$SCRIPT_DIR/service.sh" >/dev/null 2>&1 </dev/null &
        else
            sh "$SCRIPT_DIR/service.sh" >/dev/null 2>&1 </dev/null &
        fi
        i=0
        while [ ! -f "$PIDFILE" ] && [ "$i" -lt 5 ]; do
            sleep 0.2 2>/dev/null || sleep 1
            i=$((i + 1))
        done
    fi

    echo "AUTO=ON"
    echo "AUTO_TARGET=$pkg"
    if pid_alive "$(read_file_trim "$PIDFILE")"; then
        echo "AUTO_ALIVE=1"
    else
        echo "AUTO_ALIVE=0"
    fi
}

auto_off() {
    rm -f "$AUTO_FLAG"
    pid=$(read_file_trim "$PIDFILE")
    if pid_alive "$pid"; then
        kill "$pid" 2>/dev/null
        i=0
        while pid_alive "$pid" && [ "$i" -lt 5 ]; do
            sleep 0.2 2>/dev/null || sleep 1
            i=$((i + 1))
        done
        if pid_alive "$pid"; then
            kill -9 "$pid" 2>/dev/null
        fi
    fi
    auto_restore
    rm -f "$PIDFILE" "$AUTO_LAST_FILE"
    echo "AUTO=OFF"
}

auto_status() {
    if [ -f "$AUTO_FLAG" ]; then
        echo "AUTO=ON"
    else
        echo "AUTO=OFF"
    fi
    echo "AUTO_TARGET=$(read_file_trim "$AUTO_TARGET_FILE")"
    echo "AUTO_APPLIED=$(read_file_trim "$AUTO_APPLIED_FILE")"
    echo "AUTO_LAST=$(read_file_trim "$AUTO_LAST_FILE")"
    echo "AUTO_RESULT=$(read_file_trim "$AUTO_RESULT_FILE")"
    if [ -f "$STATE_FILE" ]; then
        echo "AUTO_PAUSED=1"
    else
        echo "AUTO_PAUSED=0"
    fi
    if pid_alive "$(read_file_trim "$PIDFILE")"; then
        echo "AUTO_ALIVE=1"
    else
        echo "AUTO_ALIVE=0"
    fi
}

foreground_pkg() {
    raw=$(dumpsys activity activities 2>/dev/null | grep -E 'mResumedActivity|topResumedActivity' | head -n 1)
    if [ -z "$raw" ]; then
        raw=$(dumpsys window 2>/dev/null | grep -E 'mCurrentFocus|mFocusedApp' | head -n 1)
    fi
    pkg=$(printf '%s\n' "$raw" | grep -oE '[A-Za-z0-9._]+/[A-Za-z0-9._$]+' | head -n 1)
    echo "${pkg%%/*}"
}

mem_available_mb() {
    awk '/^MemAvailable:/ {printf "%d", $2 / 1024; exit}' "$MEMINFO_FILE" 2>/dev/null
}

run_boost() {
    before=$(mem_available_mb)
    out=$(am kill-all 2>&1)
    rc=$?
    sleep 1
    after=$(mem_available_mb)

    echo "RAM_BEFORE=${before:-}"
    echo "RAM_AFTER=${after:-}"
    if [ -n "$before" ] && [ -n "$after" ]; then
        echo "FREED=$((after - before))"
    else
        echo "FREED=0"
    fi

    if [ $rc -eq 0 ]; then
        echo "BOOST=OK"
    else
        out=$(printf '%s' "$out" | tr '\r\n' '  ' | cut -c1-160)
        if [ -n "$out" ]; then
            echo "BOOST=FAILED|$out"
        else
            echo "BOOST=FAILED|am exit $rc"
        fi
    fi
}

list_apps() {
    pm list packages -3 2>/dev/null | while IFS= read -r line; do
        line=$(printf '%s' "$line" | tr -d '\r')
        case "$line" in
            package:*) echo "${line#package:}" ;;
        esac
    done
}

print_governors() {
    uid=$(id -u 2>/dev/null)
    echo "UID=${uid:-unknown}"
    found=0
    for g in "$CPU_ROOT"/cpu*/cpufreq/scaling_governor; do
        [ -r "$g" ] || continue
        cpu_dir=${g%/cpufreq/scaling_governor}
        cpu=${cpu_dir##*/}
        cpu=${cpu#cpu}
        val=$(cat "$g" 2>/dev/null | tr -d '\r\n')
        echo "GOV_CPU${cpu}=${val}"
        found=1
    done
    if [ $found -eq 0 ]; then
        echo "GOV_NONE=1"
    fi
}

case "$1" in
    info)
        getprop ro.product.model
        getprop ro.build.version.release
        getprop ro.build.version.sdk
        ;;
    monitor)
        cat "$MEMINFO_FILE" 2>/dev/null
        echo "---BATTERY---"
        dumpsys battery 2>/dev/null
        ;;
    cpu)
        dumpsys cpuinfo 2>/dev/null
        ;;
    foreground)
        dumpsys activity activities 2>/dev/null | grep -E 'mResumedActivity|topResumedActivity' | head -n 6
        dumpsys window 2>/dev/null | grep -E 'mCurrentFocus|mFocusedApp' | head -n 6
        ;;
    foreground-pkg)
        foreground_pkg
        ;;
    apps)
        list_apps
        ;;
    governor)
        print_governors
        ;;
    boost)
        require_pro
        run_boost
        ;;
    game-current)
        echo "GAME_PKG=$(read_stored_pkg)"
        echo "GAME_RESULT=$(read_file_trim "$GAME_RESULT_FILE")"
        ;;
    launch)
        launch_game "$2"
        ;;
    cleanup-overlay)
        cleanup_all_legacy_overlays
        echo "CLEANUP=OK"
        ;;
    gaming-status)
        if [ -f "$STATE_FILE" ]; then
            echo "ON"
        else
            echo "OFF"
        fi
        ;;
    gaming-on)
        acquire_lock
        auto_restore >/dev/null 2>&1
        backup_settings
        if ! apply_animation; then
            restore_animation
            echo "ERROR: failed to change animation settings" >&2
            exit 1
        fi
        echo "ANIMATION=ON"
        apply_gaming_extras "$2"
        if [ -n "$2" ]; then
            apply_game_mode "$2"
        else
            reset_game_mode
            rm -f "$GAME_FILE"
            echo "GAME_MODE=SKIPPED"
        fi
        echo "ON"
        ;;
    gaming-off)
        acquire_lock
        restore_animation
        reset_game_mode
        rm -f "$GAME_FILE"
        echo "OFF"
        ;;
    auto-status)
        auto_status
        ;;
    auto-on)
        acquire_lock
        auto_on "$2"
        ;;
    auto-off)
        acquire_lock
        auto_off
        ;;
    auto-apply)
        acquire_lock
        auto_apply "$2"
        ;;
    auto-restore)
        acquire_lock
        auto_restore
        ;;
    device-code)
        echo "DEVICE_CODE=$(device_code)"
        ;;
    license-set)
        license_set "$2"
        ;;
    license-status)
        license_status
        ;;
    fps-overlay-on)
        require_pro
        fps_overlay_on
        ;;
    fps-overlay-off)
        fps_overlay_off
        ;;
    fps-loop)
        run_fps_loop
        ;;
    extras-status)
        extras_status
        ;;
    trimcache)
        require_pro
        run_trimcache
        ;;
    ultra)
        require_pro
        run_ultra
        ;;
    refresh-on)
        apply_refresh_max
        ;;
    refresh-off)
        restore_refresh
        echo "REFRESH=RESTORED"
        ;;
    dnd-on)
        apply_dnd
        ;;
    dnd-off)
        restore_dnd
        echo "DND=OFF"
        ;;
    fps)
        run_fps "$2"
        ;;
    thermal)
        run_thermal
        ;;
    profile-set)
        require_pro
        profile_set "$2" "$3"
        ;;
    profile-get)
        if valid_pkg "$2"; then
            echo "refresh=$(get_profile_val "$2" refresh 1)"
            echo "dnd=$(get_profile_val "$2" dnd 1)"
        else
            echo "PROFILE=INVALID"
        fi
        ;;
    ping)
        echo "NEXUS_API_OK"
        ;;
    *)
        echo "Usage: $0 {info|monitor|cpu|foreground|foreground-pkg|apps|governor|boost|game-current|launch <package>|cleanup-overlay|gaming-status|gaming-on [package]|gaming-off|auto-status|auto-on <package>|auto-off|auto-apply <package>|auto-restore|device-code|license-set <key>|license-status|fps-overlay-on|fps-overlay-off|fps-loop|extras-status|trimcache|ultra|refresh-on|refresh-off|dnd-on|dnd-off|fps <package>|thermal|profile-set <package> <refresh+dnd 2digit>|profile-get <package>|ping}" >&2
        exit 1
        ;;
esac
