# 小米 AX9000 满血双核 NSS ImmortalWrt 默认纯净版 (`pure` 分支)

专为 **刷入不死 Web U-Boot（`0:mibib` 232MB 大分区）的小米 AX9000** 定制的 **ImmortalWrt 默认纯净版** 云编译分支。

在完整保留 **双核 NSS 硬件卸载 + 所有 AX9000 硬件修复补丁** 的基础上，剥离全部个人第三方插件与自定义网段，恢复 ImmortalWrt 官方原味默认体验：
- **默认后台**：`http://192.168.1.1`（`255.255.255.0`，无默认密码）
- **默认主机名**：`ImmortalWrt`
- **默认主题**：`luci-theme-bootstrap`（含简体中文语言包）

## 1. 核心特性与已合入的硬件 Bug 修复

基于 `VIKINGYFY/immortalwrt` (`main` 分支，Linux 6.18 + Qualcomm QSDK NSS 12.5/13.1)：

| 模块类别 | 包含驱动 / 修复项 | 作用说明 |
| :--- | :--- | :--- |
| **双核 NSS 硬件加速** | `nss-firmware` + `kmod-qca-nss-dp/drv/ecm/crypto` | 激活 IPQ8072A 两颗 1.7GHz NSS 核心，IPv4/IPv6/NAT/PPPoE/VLAN/网桥/EIP-197 全线速硬加速 |
| **Wi-Fi 卸载与漫游修复** | `CONFIG_ATH11K_NSS_SUPPORT=y` + `999-ax9000-ath11k-nss-fix-peer-on-band-migration.patch` | 三频无线直通 NSS，修复终端跨频段漫游时 `peer` rhash 误删导致的 5s 卡死与断流 Bug |
| **CN 区 160MHz 满血频宽** | 解锁版 `QCN9074/hw1.0/board-2.bin` + 默认 `CN` 国家码 | 修复 5.8G 电竞频段（QCN9074）在 CN 国家码下无法开启 160MHz 的问题 |
| **网口硬件灯 + 顶灯面板** | `luci-app-ax9000-leds` + `96-ax9000-leds-setup` | 修复后置 4×1G + 1×2.5G 网口硬件 PHY 速率识别与收发闪烁卸载，内置原生 LuCI 顶灯/前面板灯光配置界面与温度/风扇只读状态面板 |
| **风扇温控与板载外设** | `kmod-hwmon-emc2305` + `kmod-usb3` + `xiaomi_ax9000-stock` | 原生驱动顶部 PWM 散热风扇温控、USB 3.0 存储挂载及 232MB SMEM 大分区（含 `initramfs-factory.ubi` 修复） |
| **升级与软加速防冲突** | `98-ax9000-nss-compat` + 移除 `attendedsysupgrade` | 自动迁移旧版 `.pci`/`soc` 无线路径、强制关闭与 NSS ECM 冲突的软件 `flow_offloading`，防止误刷官方非 NSS 源 |
| **NSS 硬件流控 (SQM)** | `kmod-qca-nss-drv-qdisc` + `igs` + `sqm-scripts-nss` + `luci-app-sqm` | 支持在 LuCI → SQM QoS 中按需启用 `nss.qos` (`nssfq_codel`) |

---

## 2. 产物说明与刷入方式（认准 `-stock`）

编译完成后在仓库 **Releases** 页面下载 `ax9000-nss-pure-*` 标签下的产物：

1. **通过不死 U-Boot Web 恢复后台刷入**：
   - 下载：`*-qualcommax-ipq807x-xiaomi_ax9000-stock-squashfs-factory.ubi`
   - 刷入后访问 `http://192.168.1.1`。
2. **系统内 LuCI / SSH `sysupgrade` 升级**：
   - 下载：`*-qualcommax-ipq807x-xiaomi_ax9000-stock-squashfs-sysupgrade.bin`
