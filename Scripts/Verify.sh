#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# 编译前强制审计：确保分区布局正确（-stock SMEM 大分区）、满血 NSS 全模块生效、且 AX9000 硬件修复文件齐全
set -euo pipefail

CONFIG_FILE="${1:-$GITHUB_WORKSPACE/wrt/.config}"

echo "=== Auditing resolved .config for AX9000 (SMEM U-Boot layout) & Full NSS Pure ==="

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
	"CONFIG_PACKAGE_luci=y"
	"CONFIG_PACKAGE_luci-app-ax9000-leds=y"
)

REQUIRED_FILES=(
	"$GITHUB_WORKSPACE/wrt/files/lib/firmware/ath11k/QCN9074/hw1.0/board-2.bin"
	"$GITHUB_WORKSPACE/wrt/files/usr/sbin/ax9000-leds"
	"$GITHUB_WORKSPACE/wrt/files/etc/init.d/ax9000-leds"
	"$GITHUB_WORKSPACE/wrt/files/etc/config/ax9000_leds"
	"$GITHUB_WORKSPACE/wrt/files/usr/libexec/rpcd/luci.ax9000_leds"
	"$GITHUB_WORKSPACE/wrt/files/www/luci-static/resources/view/ax9000_leds.js"
	"$GITHUB_WORKSPACE/wrt/files/etc/uci-defaults/96-ax9000-leds-setup"
	"$GITHUB_WORKSPACE/wrt/files/etc/uci-defaults/98-ax9000-nss-compat"
)

for F in "${REQUIRED_FILES[@]}"; do
	if [ ! -f "$F" ]; then
		echo "❌ MISSING AX9000 FIX FILE: $F" >&2
		exit 1
	fi
done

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

echo "=== Audit PASSED: All Full-NSS, AX9000 bugfixes & custom U-Boot layout symbols verified! ==="
