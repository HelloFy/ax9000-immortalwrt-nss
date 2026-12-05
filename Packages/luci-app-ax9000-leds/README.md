# luci-app-ax9000-leds

专为 **小米 AX9000（OpenWrt / ImmortalWrt 23.05 / 24.10 / SNAPSHOT 新内核 6.x）** 编写的现代化原生 LuCI 灯光管理插件与硬件温度/风扇只读监控面板。

## 设计亮点（对比旧版第三方硬件插件）

1. **原生 LuCI 客户端 JS 架构（零 Lua 兼容层依赖）**
   - 无需安装臃肿的 `luci-compat`，纯前端视图 + `rpcd` `ubus` JSON 接口 + 标准 UCI 配置（`/etc/config/ax9000_leds`），同时兼容 `apk` 与 `opkg` 固件。
2. **动态识别设备树 `OF_NAME`（跨内核永不失效）**
   - 自动扫描 `/sys/class/leds/*/uevent` 中的 `top-red`、`top-green`、`top-blue`、`network-blue`、`network-yellow`、`system-blue`，无缝兼容 Linux 5.15 / 6.1 / 6.6 / 6.12 / 6.18 各版本内核的 sysfs 命名变动。
3. **只读硬件监控，绝不抢占内核风扇温控**
   - 顶部状态卡片每 3 秒实时展示顶灯色标、前面板灯态、CPU / 双核 NSS / Wi-Fi 最高温度以及 `EMC2305` 风扇转速，**严格只读**，不覆写内核 Thermal 子系统的原生风扇 PWM 调速。
4. **全机身 12 颗灯一站式控制与高自由度色序编排（直接替代系统原生 LED 配置页）**
   - **顶部 X 型氛围灯**：内置可视化轮播序列编排器（支持快捷预设如红黄蓝、黄蓝紫、七彩虹，支持任意增删排序、插入「熄灭停顿」拍以及红/绿/蓝三原色通道自由混色）、固定单色、呼吸慢闪、温度三档自定义变色、联网双态自定义变色。
   - **后置 5 网口 PHY 硬件灯**：完整接管 `2.5G WAN`（QCA8081）与 `LAN1~4`（QCA8075）的 `netdev` 硬件卸载闪烁（`offloaded=1` 零 CPU 开销），支持全局一键切换「连接+收发硬闪 / 仅插线常亮不闪 / 仅收发闪 / 全关」或按单口独立定制。
   - **前面板指示灯**：支持自动识别 `pppoe-wan` / `wan`（可选附加外网 Ping 连通性探测），支持单独关闭正面下方系统蓝灯。
   - **夜间定时免打扰**：自定义起止时段自动关闭顶灯，可选同步关闭前面板指示灯及后置 5 个网口硬件灯（天亮自动恢复 PHY 硬件闪烁），实现夜间彻底无光污染。

---

## 安装与集成方式

### 方式一：在现有 AX9000 路由器上一键安装（免编译）

SSH 登录路由器后，将本目录上传至 `/tmp/luci-app-ax9000-leds`（或克隆仓库），执行：

```sh
sh /tmp/luci-app-ax9000-leds/install.sh
```

安装完成后刷新浏览器后台，进入 **「系统 -> AX9000 灯光控制」** 即可使用。

如需卸载：

```sh
sh /tmp/luci-app-ax9000-leds/install.sh uninstall
```

### 方式二：集成进 OpenWrt / ImmortalWrt 源码编译

将 `luci-app-ax9000-leds` 目录放入源码 `package/` 下，在 `.config` 中勾选：

```ini
CONFIG_PACKAGE_luci-app-ax9000-leds=y
```

执行 `make package/luci-app-ax9000-leds/compile V=s` 或完整固件编译即可生成对应的 `.apk` / `.ipk` 软件包。
