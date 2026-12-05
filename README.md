# 小米 AX9000 满血双核 NSS ImmortalWrt 云编译工程

专为 **刷入不死 Web U-Boot（`0:mibib` 232MB 大分区）的小米 AX9000** 定制的 GitHub Actions 自动化云编译仓库。

## 1. 核心特性与满血 NSS 能力清单

基于 `VIKINGYFY/immortalwrt` (`main` 分支，Linux 6.18 + Qualcomm QSDK NSS 12.5/13.1)，开启了 IPQ8072A 双核 NPU 的**全部硬件卸载能力**：

| 模块类别 | 包含驱动 / 组件 | 作用说明 |
| :--- | :--- | :--- |
| **双核 NSS 固件** | `nss-firmware` (`qca-nss0/1-retail.bin`) | 激活高通 IPQ8072A 两颗独立 1.7GHz NSS 网络协处理器核心 |
| **L2/L3 路由与 NAT** | `kmod-qca-nss-dp` + `kmod-qca-nss-drv` + `kmod-qca-nss-ecm` | IPv4 / IPv6 线速路由转发、NAT 硬件加速（2.5G 跑满 CPU 近 0% 占用） |
| **Wi-Fi 硬件卸载** | `CONFIG_ATH11K_NSS_SUPPORT=y` + `wifi-meshmgr` + 三频漫游补丁 | 2.4G / 5.2G / 5.8G (QCN9074 160MHz) 无线流量直通 NSS，含跨频段漫游防断流补丁 |
| **PPPoE / 网桥 / VLAN** | `pppoe` / `bridge-mgr` / `vlan-mgr` / `lag-mgr` | 光猫桥接路由器 PPPoE 拨号、VLAN 划分、链路聚合全部走 NSS 硬加速 |
| **NSS 硬件流控 (SQM)** | `kmod-qca-nss-drv-qdisc` + `igs` + `sqm-scripts-nss` | 支持在 LuCI → SQM QoS 中启用 `nss.qos` (`nssfq_codel`)，千兆以上带宽抗 Bufferbloat 不降速 |
| **硬件加密引擎** | `nss-eip-firmware` + `kmod-qca-nss-crypto` | 激活高通 EIP-197 硬件加密卸载引擎 |
| **组播与隧道协议** | `kmod-qca-mcs` / `gre` / `vxlanmgr` / `l2tpv2` / `map-t` / `tun6rd` | IPTV 组播侦听加速及各类 IPv4/IPv6 隧道硬件卸载 |
| **AX9000 专属硬件** | `luci-app-ax9000-leds` + `kmod-hwmon-emc2305` + `qcn9074-ddwrt` | 内置全机身灯光控制中心（自定义色序/混色 + 5 网口 PHY 硬闪 + 温度/风扇只读看板），完整驱动四张无线网卡与风扇温控 |
| **内置常用插件** | `OpenClash` (已内置 arm64 Mihomo 内核)、`SmartDNS`、`ddns-go`、`acme`、`Argon`、`SQM`、`UPnP`、`udpxy`、`WOL`、`Dawn` 等 | 对齐现有路由器插件习惯，刷完开箱即用 |

---

## 2. 怎么触发云编译？（双工作流设计）

仓库现已配置 **「完整源码编译」+「3 分钟极速重打包」** 双工作流：

### 工作流 A：`Build AX9000 Full-NSS ImmortalWrt`（完整编译 & 更新内核底座）
- **适用场景**：首次构建、跟进上游最新内核/NSS 驱动更新、或修改底层内核补丁。
- **耗时**：首次冷启动约 60~90 分钟；后续命中 `ccache` + 工具链缓存约 **20~35 分钟**。
- **产出**：除了立即可刷的 `.ubi` / `.bin` 固件外，还会自动生成一份打包好所有满血 NSS 内核模块的专属 **`immortalwrt-imagebuilder-*.tar.zst`** 发到 Releases，供工作流 B 极速调用。

### 工作流 B：`Fast Repack AX9000 (3-Min ImageBuilder)`（日常增删插件 / 改预置文件）
- **适用场景**：**不换内核**，只想日常增减插件（直接改 `Config/AX9000-NSS.txt` 或在运行弹窗 `EXTRA_PACKAGES` 填入如 `tailscale luci-app-samba4 -luci-app-vsftpd`）、更新 `Files/` 下的预置文件或修改默认后台 IP。
- **耗时**：**仅需 2 ~ 3 分钟**即出新固件并自动发版到 Releases！（注：需等有带 `imagebuilder` 产物的完整编译完成后即可永久复用该底座）。

---

## 3. 产物说明与刷入方式（⚠️ 认准 `-stock`）

编译完成后在仓库 **Releases** 页面下载：

1. **首次从旧版 `23.05` 跨架构刷入（最推荐）**：
   - 下载：`*-qualcommax-ipq807x-xiaomi_ax9000-stock-squashfs-factory.ubi`
   - 刷法：路由器断电 ➔ 按住 `Reset` 键不放插电，等待指示灯闪烁松开 ➔ 电脑网线接 LAN 口，设静态 IP `192.168.1.2` 访问 `http://192.168.1.1` 进入不死 U-Boot Web 页面 ➔ 上传该 `.ubi` 文件刷入 ➔ 重启后直接访问 `http://10.31.0.1`。
2. **日后同分支日常更新**：
   - 下载：`*-qualcommax-ipq807x-xiaomi_ax9000-stock-squashfs-sysupgrade.bin`
   - 刷法：直接在 LuCI「系统 → 备份与升级」上传升级（可勾选保留配置）。
3. **离线内核模块包**：
   - `ax9000-matching-packages-*.tar.zst`：保存了与当次编译内核 `vermagic` 100% 匹配的所有软件包与 `kmod`，留档备用。

---

## 4. 刷完后如何验证满血 NSS 已生效 & 调优技巧

SSH 登录 `root@10.31.0.1` 后可执行：

```bash
# 1. 查看双核 NSS 固件加载与频率
dmesg | grep -iE "nss-driver|ath11k.*nss"

# 2. 查看 NSS 实时硬件加速统计（包括 ipv4/ipv6/pppoe/wifi 卸载包数）
nss_stats

# 3. 查看 ECM 硬件加速连接表状态
/etc/init.d/qca-nss-ecm status
```

- **开启 NSS 硬件 SQM 流控（可选）**：进入 LuCI → `网络` → `SQM QoS`，基本设置选择 WAN 口，队列规则（Queue Discipline）选择 `nss.qos` 或 `nss-zk.qos` 即可使用 NSS 硬件流控。
- **OpenClash 与 NSS 共存建议**：OpenClash 推荐使用 **Fake-IP (增强) + TUN 模式（或 Meta 内核混合模式）**；国内直连流量、BT/PT、IPv6 及局域网内网互访会自动走 NSS 硬件加速，代理流量走 Mihomo 内核，兼顾跑满宽带与科学分流。

---

## 5. 如何自定义增删插件？

- 编辑 [`Config/AX9000-NSS.txt`](./Config/AX9000-NSS.txt)：新增 `CONFIG_PACKAGE_luci-app-xxx=y` 或注释掉不需要的包，提交 `git push` 后在 Actions 点击运行即可。
- 如需引入新的 GitHub 第三方仓库插件，在 [`Scripts/Packages.sh`](./Scripts/Packages.sh) 中添加一行 `UPDATE_PACKAGE` 即可。
