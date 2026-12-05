#!/bin/sh
# SPDX-License-Identifier: MIT
# Standalone installer / uninstaller for luci-app-ax9000-leds
# Usage:
#   sh install.sh            # Install or upgrade
#   sh install.sh uninstall  # Uninstall

set -e

SRC_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)

INSTALLED_PATHS="
/etc/config/ax9000_leds
/etc/init.d/ax9000-leds
/usr/sbin/ax9000-leds
/usr/libexec/rpcd/luci.ax9000_leds
/usr/share/luci/menu.d/z-luci-app-ax9000-leds.json
/usr/share/rpcd/acl.d/luci-app-ax9000-leds.json
/www/luci-static/resources/view/ax9000_leds.js
"

clear_luci_cache() {
	rm -rf /tmp/luci-indexcache* /tmp/luci-modulecache 2>/dev/null || true
	/etc/init.d/rpcd reload 2>/dev/null || /etc/init.d/rpcd restart 2>/dev/null || true
}

if [ "${1:-}" = "uninstall" ]; then
	echo "=== Uninstalling luci-app-ax9000-leds ==="
	if [ -x /etc/init.d/ax9000-leds ]; then
		/etc/init.d/ax9000-leds stop 2>/dev/null || true
		/etc/init.d/ax9000-leds disable 2>/dev/null || true
	fi
	rm -f \
		/etc/init.d/ax9000-leds \
		/usr/sbin/ax9000-leds \
		/usr/libexec/rpcd/luci.ax9000_leds \
		/usr/share/luci/menu.d/luci-app-ax9000-leds.json \
		/usr/share/luci/menu.d/z-luci-app-ax9000-leds.json \
		/usr/share/rpcd/acl.d/luci-app-ax9000-leds.json \
		/www/luci-static/resources/view/ax9000_leds.js

	if [ -x /etc/init.d/led ]; then
		/etc/init.d/led enable 2>/dev/null || true
	fi

	if [ -f /etc/config/ucitrack ]; then
		uci -q delete ucitrack.@ax9000_leds[-1] 2>/dev/null || true
		uci -q commit ucitrack 2>/dev/null || true
	fi

	clear_luci_cache
	echo "Done! (UCI config /etc/config/ax9000_leds preserved; remove manually if unneeded.)"
	exit 0
fi

echo "=== Installing luci-app-ax9000-leds ==="

# Stop any pre-existing daemon (including legacy unnamed procd instances) before upgrading
if [ -x /etc/init.d/ax9000-leds ]; then
	/etc/init.d/ax9000-leds stop 2>/dev/null || true
fi
for pid in $(pgrep -f "/usr/sbin/ax9000-leds" 2>/dev/null || true); do
	kill "$pid" 2>/dev/null || true
done

mkdir -p \
	/etc/config \
	/etc/init.d \
	/usr/sbin \
	/usr/libexec/rpcd \
	/usr/share/luci/menu.d \
	/usr/share/rpcd/acl.d \
	/www/luci-static/resources/view

# Preserve existing user UCI config on upgrade, backfilling any newly introduced options
if [ ! -f /etc/config/ax9000_leds ]; then
	cp -f "$SRC_DIR/root/etc/config/ax9000_leds" /etc/config/ax9000_leds
else
	uci -q get ax9000_leds.config >/dev/null 2>&1 || uci -q set ax9000_leds.config='ax9000_leds'
	for kv in \
		"enabled=1" \
		"interval=2" \
		"top_mode=cycle" \
		"top_color=0 1 1" \
		"temp_warn=60" \
		"temp_high=72" \
		"temp_color_low=0 1 0" \
		"temp_color_warn=1 1 0" \
		"temp_color_high=1 0 0" \
		"net_top_up=0 0 1" \
		"net_top_down=1 0 0" \
		"net_mode=auto" \
		"wan_iface=auto" \
		"sys_mode=blue" \
		"ports_mode=link_txrx" \
		"port_wan_mode=link_txrx" \
		"port_lan1_mode=link_txrx" \
		"port_lan2_mode=link_txrx" \
		"port_lan3_mode=link_txrx" \
		"port_lan4_mode=link_txrx" \
		"night_enabled=0" \
		"night_start=23" \
		"night_end=7" \
		"night_panel_off=0" \
		"night_ports_off=0"
	do
		k="${kv%%=*}"
		v="${kv#*=}"
		uci -q get "ax9000_leds.config.${k}" >/dev/null 2>&1 || uci -q set "ax9000_leds.config.${k}=${v}"
	done
	if ! uci -q get ax9000_leds.config.cycle_seq >/dev/null 2>&1; then
		for c in "0 0 1" "0 1 1" "0 1 0" "1 1 0" "1 0 0" "1 0 1" "1 1 1"; do
			uci -q add_list "ax9000_leds.config.cycle_seq=${c}"
		done
	fi
	uci -q commit ax9000_leds
fi

cp -f "$SRC_DIR/root/etc/init.d/ax9000-leds" /etc/init.d/ax9000-leds
chmod 0755 /etc/init.d/ax9000-leds

cp -f "$SRC_DIR/root/usr/sbin/ax9000-leds" /usr/sbin/ax9000-leds
chmod 0755 /usr/sbin/ax9000-leds

cp -f "$SRC_DIR/root/usr/libexec/rpcd/luci.ax9000_leds" /usr/libexec/rpcd/luci.ax9000_leds
chmod 0755 /usr/libexec/rpcd/luci.ax9000_leds

rm -f /usr/share/luci/menu.d/luci-app-ax9000-leds.json
cp -f "$SRC_DIR/root/usr/share/luci/menu.d/z-luci-app-ax9000-leds.json" /usr/share/luci/menu.d/z-luci-app-ax9000-leds.json
chmod 0644 /usr/share/luci/menu.d/z-luci-app-ax9000-leds.json

cp -f "$SRC_DIR/root/usr/share/rpcd/acl.d/luci-app-ax9000-leds.json" /usr/share/rpcd/acl.d/luci-app-ax9000-leds.json
chmod 0644 /usr/share/rpcd/acl.d/luci-app-ax9000-leds.json

cp -f "$SRC_DIR/htdocs/luci-static/resources/view/ax9000_leds.js" /www/luci-static/resources/view/ax9000_leds.js
chmod 0644 /www/luci-static/resources/view/ax9000_leds.js

# Register ucitrack & rear port hardware LEDs if needed
sh "$SRC_DIR/root/etc/uci-defaults/96-ax9000-leds-setup"

# Preserve across sysupgrade
if [ -f /etc/sysupgrade.conf ]; then
	for p in $INSTALLED_PATHS; do
		grep -qxF "$p" /etc/sysupgrade.conf 2>/dev/null || echo "$p" >> /etc/sysupgrade.conf
	done
fi

clear_luci_cache
/etc/init.d/ax9000-leds enable
/etc/init.d/ax9000-leds restart

echo "=== Installed successfully! Open LuCI -> 系统 -> AX9000 灯光控制 ==="
