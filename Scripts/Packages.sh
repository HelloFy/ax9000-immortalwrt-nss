#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
set -euo pipefail

cd "$GITHUB_WORKSPACE/wrt"

UPDATE_PACKAGE() {
	local PKG_NAME=$1
	local PKG_REPO=$2
	local PKG_BRANCH=$3
	local PKG_SPECIAL=${4:-}
	local PKG_LIST=("$PKG_NAME" ${5:-})
	local REPO_NAME=${PKG_REPO#*/}
	local REPO_PATH="./package/$REPO_NAME"

	echo "=== Updating package: $PKG_NAME ($PKG_REPO@$PKG_BRANCH) ==="
	for NAME in "${PKG_LIST[@]}"; do
		local FOUND_DIRS
		FOUND_DIRS=$(find ./feeds/luci/ ./feeds/packages/ -maxdepth 3 -type d -iname "*$NAME*" 2>/dev/null || true)
		if [ -n "$FOUND_DIRS" ]; then
			while IFS= read -r DIR; do
				[ -n "$DIR" ] || continue
				rm -rf "$DIR"
				echo "Removed duplicate feed dir: $DIR"
			done <<< "$FOUND_DIRS"
		fi
	done

	rm -rf "$REPO_PATH"
	git clone --depth=1 --single-branch --branch "$PKG_BRANCH" "https://github.com/$PKG_REPO.git" "$REPO_PATH"

	if [[ "$PKG_SPECIAL" == "pkg" ]]; then
		find "$REPO_PATH"/ -mindepth 1 -maxdepth 3 -type d -iname "*$PKG_NAME*" -prune -exec cp -rf {} ./package/ \;
		rm -rf "$REPO_PATH"
	fi
	find ./package/feeds/ -xtype l -delete 2>/dev/null || true
}

# 1. NSS 硬件流控脚本 (nss.qos / nss-zk.qos)
UPDATE_PACKAGE "sqm-scripts-nss" "qosmio/sqm-scripts-nss" "main"

# 1.1 AX9000 原生灯光控制与只读硬件状态 LuCI 插件
if [ -d "$GITHUB_WORKSPACE/Packages/luci-app-ax9000-leds" ]; then
	echo "=== Installing local package: luci-app-ax9000-leds ==="
	rm -rf ./package/luci-app-ax9000-leds
	cp -rf "$GITHUB_WORKSPACE/Packages/luci-app-ax9000-leds" ./package/luci-app-ax9000-leds
	chmod +x ./package/luci-app-ax9000-leds/root/etc/init.d/* \
		./package/luci-app-ax9000-leds/root/etc/uci-defaults/* \
		./package/luci-app-ax9000-leds/root/usr/sbin/* \
		./package/luci-app-ax9000-leds/root/usr/libexec/rpcd/* 2>/dev/null || true
fi

# 2. 打入 AX9000 专属补丁（不死 U-Boot initramfs 产物修复 + ath11k NSS 跨频漫游防断流修复）
echo "=== Applying AX9000 target & ath11k NSS roaming patches ==="
for p in "$GITHUB_WORKSPACE"/Patches/target/*.patch; do
	[ -f "$p" ] || continue
	git apply --verbose "$p"
done

mkdir -p ./package/kernel/mac80211/patches/nss/ath11k
cp -f "$GITHUB_WORKSPACE"/Patches/mac80211/nss/ath11k/*.patch ./package/kernel/mac80211/patches/nss/ath11k/

# 3. 修复 GnuTLS 自动探测宿主机 TPM2 导致缺库报错
GNUTLS_FILE="./feeds/packages/libs/gnutls/Makefile"
if [ -f "$GNUTLS_FILE" ] && ! grep -q -- '--without-tpm2' "$GNUTLS_FILE"; then
	sed -i '/package.mk/a CONFIGURE_ARGS += --without-tpm2' "$GNUTLS_FILE"
	echo "Applied GnuTLS --without-tpm2 fix"
fi

# 4. 若当前源码缺少 core libffi（迁移过渡期保护），自动回填
if [ ! -e ./package/libs/libffi ] && [ ! -e ./feeds/packages/libs/libffi ]; then
	echo "Backfilling package/libs/libffi from immortalwrt..."
	git init -q /tmp/libffi-src
	git -C /tmp/libffi-src fetch -q --depth=1 https://github.com/immortalwrt/immortalwrt.git 1c2d58530e7dc037db5d1db781de6bf259c90a95
	git -C /tmp/libffi-src archive FETCH_HEAD package/libs/libffi | tar -x
	rm -rf /tmp/libffi-src
fi
