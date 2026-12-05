#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
set -euo pipefail

cd "$GITHUB_WORKSPACE/wrt"

# 1. 移除官方在线升级插件（自定义满血 NSS 内核不可混刷官方原版源）
find ./feeds/luci/collections/ -type f -name "Makefile" -exec sed -i "/attendedsysupgrade/d" {} +

# 2. 默认保持 ImmortalWrt 原生设置（192.168.1.1 / 255.255.255.0 / ImmortalWrt / Bootstrap 默认主题）
#    仅当工作流手动指定了非默认值时才按需覆盖
CFG_FILE="./package/base-files/files/bin/config_generate"
if [ "${WRT_IP:-192.168.1.1}" != "192.168.1.1" ]; then
	sed -i "s/192\.168\.[0-9]*\.[0-9]*/$WRT_IP/g" "$CFG_FILE"
	find ./feeds/luci/modules/luci-mod-system/ -type f -name "flash.js" -exec sed -i "s/192\.168\.[0-9]*\.[0-9]*/$WRT_IP/g" {} +
fi
if [ "${WRT_NETMASK:-255.255.255.0}" != "255.255.255.0" ]; then
	sed -i "s/255\.255\.255\.0/$WRT_NETMASK/g" "$CFG_FILE"
fi
if [ "${WRT_NAME:-ImmortalWrt}" != "ImmortalWrt" ]; then
	sed -i "s/hostname='.*'/hostname='$WRT_NAME'/g" "$CFG_FILE"
fi

# 3. 在 LuCI 状态页附加满血 NSS 纯净版编译版本与时间标识
find ./feeds/luci/modules/luci-mod-status/ -type f -name "10_system.js" -exec sed -i "s/(\(luciversion || ''\))/(\1) + (' \/ Full-NSS-Pure-$WRT_DATE')/g" {} +

# 4. 设置默认无线国家码为 CN（匹配内置解锁版 CN 160MHz QCN9074 board-2.bin）
WIFI_UC="./package/network/config/wifi-scripts/files/lib/wifi/mac80211.uc"
if [ -f "$WIFI_UC" ]; then
	sed -i "s/country='.*'/country='CN'/g" "$WIFI_UC" || true
fi

# 5. 注入 AX9000 硬件修复文件（解锁 160MHz BDF、5 网口 PHY 硬件灯与顶灯 LuCI 服务、无线 .pcie 迁移与 NSS 兼容脚本）
mkdir -p ./files
if [ -d "$GITHUB_WORKSPACE/Files" ]; then
	cp -rf "$GITHUB_WORKSPACE/Files/." ./files/
fi
if [ -d "$GITHUB_WORKSPACE/Packages/luci-app-ax9000-leds" ]; then
	cp -rf "$GITHUB_WORKSPACE/Packages/luci-app-ax9000-leds/root/." ./files/
	mkdir -p ./files/www
	cp -rf "$GITHUB_WORKSPACE/Packages/luci-app-ax9000-leds/htdocs/." ./files/www/
fi
chmod +x ./files/usr/sbin/* ./files/etc/init.d/* ./files/etc/uci-defaults/* ./files/usr/libexec/rpcd/* 2>/dev/null || true

# 6. 写入核心编译配置
cat "$GITHUB_WORKSPACE/Config/AX9000-NSS.txt" >> ./.config

# 7. 追加 GitHub Actions 页面临时传入的附加包配置（如有）
if [ -n "${WRT_EXTRA_PACKAGES:-}" ]; then
	echo "" >> ./.config
	echo "# Extra packages from workflow_dispatch" >> ./.config
	printf '%b\n' "$WRT_EXTRA_PACKAGES" >> ./.config
fi
