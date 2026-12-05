#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# 编译前强制审计：确保分区布局正确（-stock SMEM 大分区）且满血 NSS 全模块全部生效
set -euo pipefail

CONFIG_FILE="${1:-$GITHUB_WORKSPACE/wrt/.config}"

echo "=== Auditing resolved .config for AX9000 (SMEM U-Boot layout) & Full NSS ==="

REQUIRED_SYMBOLS=(
	"CONFIG_TARGET_qualcommax=y"
	"CONFIG_TARGET_qualcommax_ipq807x=y"
	"CONFIG_TARGET_qualcommax_ipq807x_DEVICE_xiaomi_ax9000-stock=y"
	"CONFIG_ATH11K_NSS_SUPPORT=y"
	"CONFIG_PACKAGE_nss-firmware=y"
	"CONFIG_PACKAGE_nss-eip-firmware=y"
	"CONFIG_PACKAGE_kmod-qca-nss-dp=y"
	"CONFIG_PACKAGE_kmod-qca-ssdk=y"
	"CONFIG_PACKAGE_kmod-qca-nss-drv=y"
	"CONFIG_PACKAGE_kmod-qca-nss-ecm=y"
	"CONFIG_PACKAGE_kmod-qca-nss-crypto=y"
	"CONFIG_PACKAGE_kmod-qca-nss-drv-wifi-meshmgr=y"
	"CONFIG_PACKAGE_kmod-qca-nss-drv-pppoe=y"
	"CONFIG_PACKAGE_kmod-qca-nss-drv-bridge-mgr=y"
	"CONFIG_PACKAGE_kmod-qca-nss-drv-vlan-mgr=y"
	"CONFIG_PACKAGE_kmod-qca-nss-drv-lag-mgr=y"
	"CONFIG_PACKAGE_kmod-qca-nss-drv-qdisc=y"
	"CONFIG_PACKAGE_kmod-qca-nss-drv-igs=y"
	"CONFIG_PACKAGE_kmod-qca-mcs=y"
	"CONFIG_PACKAGE_sqm-scripts-nss=y"
	"CONFIG_PACKAGE_kmod-hwmon-emc2305=y"
	"CONFIG_PACKAGE_luci-app-ax9000-leds=y"
	"CONFIG_PACKAGE_luci-app-openclash=y"
)

if [ ! -f "$GITHUB_WORKSPACE/wrt/files/www/luci-static/resources/view/ax9000_leds.js" ]; then
	echo "❌ MISSING AX9000 LED UI FILE: files/www/luci-static/resources/view/ax9000_leds.js" >&2
	exit 1
fi

if [ ! -x "$GITHUB_WORKSPACE/wrt/files/etc/openclash/core/clash_meta" ]; then
	echo "❌ MISSING PREBUILT FILE: files/etc/openclash/core/clash_meta" >&2
	exit 1
fi
if [ ! -x "$GITHUB_WORKSPACE/wrt/files/usr/lib/smartdns/smartdns_ui.so" ] || [ ! -f "$GITHUB_WORKSPACE/wrt/files/usr/share/smartdns/wwwroot/index.html" ]; then
	echo "❌ MISSING PREBUILT FILE: files/usr/lib/smartdns/smartdns_ui.so or wwwroot" >&2
	exit 1
fi

MISSING=0
for SYM in "${REQUIRED_SYMBOLS[@]}"; do
	if ! grep -Fxq "$SYM" "$CONFIG_FILE"; then
		echo "❌ MISSING REQUIRED SYMBOL: $SYM" >&2
		MISSING=1
	else
		echo "  ✓ $SYM"
	fi
done

if grep -Fxq "CONFIG_TARGET_qualcommax_ipq807x_DEVICE_xiaomi_ax9000=y" "$CONFIG_FILE"; then
	echo "❌ ERROR: OpenWrt expand layout (xiaomi_ax9000) must NOT be enabled alongside custom U-Boot SMEM layout!" >&2
	MISSING=1
fi

if [ "$MISSING" -ne 0 ]; then
	echo "Configuration audit FAILED!" >&2
	exit 1
fi

echo "=== Audit PASSED: All Full-NSS & AX9000 custom U-Boot layout symbols verified! ==="
