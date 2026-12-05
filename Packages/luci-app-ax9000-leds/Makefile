# SPDX-License-Identifier: MIT
# Copyright (C) 2026 HelloFy

include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-ax9000-leds
PKG_VERSION:=1.0.0
PKG_RELEASE:=1

LUCI_TITLE:=LuCI support for Xiaomi AX9000 RGB & Panel LEDs
LUCI_DESCRIPTION:=Modern LuCI JS control panel and read-only thermal/fan monitor for Xiaomi AX9000 LEDs
LUCI_DEPENDS:=+luci-base +rpcd +jshn
LUCI_PKGARCH:=all

include $(TOPDIR)/feeds/luci/luci.mk

# call BuildPackage - OpenWrt buildroot signature
