#!/system/bin/sh
MODDIR=${0%/*}

echo "================================"
echo "     NEXUS GAME OPTIMIZER"
echo "================================"
echo "Device: $(getprop ro.product.model)"
echo "Android: $(getprop ro.build.version.release) (SDK $(getprop ro.build.version.sdk))"
if [ -f "$MODDIR/nexus.sh" ]; then
    echo "Gaming mode: $(sh "$MODDIR/nexus.sh" gaming-status)"
    pkg=$(sh "$MODDIR/nexus.sh" game-current | sed -n 's/^GAME_PKG=//p')
    if [ -n "$pkg" ]; then
        echo "Game Mode target: $pkg"
    fi
    auto_state=$(sh "$MODDIR/nexus.sh" auto-status 2>/dev/null | sed -n 's/^AUTO=//p')
    echo "Auto-Apply: ${auto_state:-OFF}"
    echo "RAM available: $(awk '/^MemAvailable:/ {printf "%d MB", $2 / 1024; exit}' /proc/meminfo 2>/dev/null)"
fi
echo "================================"
exit 0
