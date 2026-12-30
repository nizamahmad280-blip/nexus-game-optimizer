#!/system/bin/sh
MODDIR=${0%/*}

if [ -f "$MODDIR/nexus.sh" ]; then
    sh "$MODDIR/nexus.sh" auto-off >/dev/null 2>&1
    sh "$MODDIR/nexus.sh" gaming-off >/dev/null 2>&1
    sh "$MODDIR/nexus.sh" cleanup-overlay >/dev/null 2>&1
fi

echo "NEXUS GAME OPTIMIZER removed."
exit 0
