ui_print " "
ui_print "=============================="
ui_print "   NEXUS GAME OPTIMIZER"
ui_print "=============================="

set_perm_recursive "$MODPATH" 0 0 0755 0644

for f in action.sh uninstall.sh nexus.sh service.sh; do
    if [ -f "$MODPATH/$f" ]; then
        set_perm "$MODPATH/$f" 0 0 0755
    fi
done

if [ -f "$MODPATH/nexus.sh" ] && command -v device_config >/dev/null 2>&1 && command -v pm >/dev/null 2>&1; then
    sh "$MODPATH/nexus.sh" cleanup-overlay >/dev/null 2>&1 || true
    ui_print "Legacy Game Mode overlay cleanup checked."
fi

ui_print "File permissions configured."
ui_print "Installation preparation complete."
ui_print " "

for f in nexusverify nexusverify64 nexusverify32; do
    [ -f "$MODPATH/system/bin/$f" ] && set_perm "$MODPATH/system/bin/$f" 0 0 0755
done

# --- preserve PRO license across updates ---
_axdir=$(dirname "$(dirname "$MODPATH")")
if [ -n "$_axdir" ] && [ -d "$_axdir/plugins" ]; then
    _newdir="$_axdir/nexus_game_optimizer"
    mkdir -p "$_newdir" 2>/dev/null
    for _src in "$MODPATH/license.key" "$_axdir/plugins/nexus_game_optimizer/license.key"; do
        if [ -f "$_src" ] && [ ! -f "$_newdir/license.key" ]; then
            cp "$_src" "$_newdir/license.key" 2>/dev/null && ui_print "PRO license preserved."
        fi
    done
fi
