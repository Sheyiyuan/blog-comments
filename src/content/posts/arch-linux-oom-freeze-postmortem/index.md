---
title: "32 GB 内存用出 8 GB 的酸爽？奇怪的 OOM 的真凶竟然是它！"
published: 2026-12-08 17:19
description: "公司 32 GB 内存的 Arch Linux 开发机一跑多路 AI Agent 和编译就彻底卡死？本文记录从 journalctl 揪出「tmpfs 暗漏 + 4 GB zram 断崖 + OOM 专杀替死鬼」的全过程，并给出一套适配 Btrfs + Snapper + KDE Wayland 的五层防卡死方案与底层 Linux 原理拆解。"
image: "images/cover.jpg"
firstLineIndent: "0em"
tags:
  [
    "Arch Linux",
    "Linux",
    "OOM",
    "内存优化",
    "zram",
    "Swap",
    "Btrfs",
    "Snapper",
    "earlyoom",
    "systemd",
    "cgroup",
    "故障排查",
    "AI Agent",
  ]
category: "技术分享"
draft: false
pin: 0
lang: ""
comments: true
sponsor: true
---

> 本文基于 **Arch Linux + KDE Plasma（Wayland）+ Btrfs + Snapper** 场景整理，不同发行版、文件系统（如 ext4）或桌面环境（如 GNOME）的配置路径和细节可能有所不同。
>
> 为了方便阅读，文中部分 Linux 内核概念做了生活化简化；如果你希望深入研究细节，建议查阅内核文档或 Arch Wiki。
>
> 下面涉及 `/etc/fstab`、Btrfs 子卷、Swap 与 `sysctl` 等系统级修改，**请务必先备份再动手**。如果你不确定某条命令在做什么，请先停下来查清楚；因未理解本文内容而盲目复制粘贴导致的无法开机或数据损失，作者概不负责。

## 前言

主包公司配的是一台 32 GB 内存的台式开发机，自己装了 Arch Linux + KDE Wayland + Btrfs（带 Snapper 自动快照）用来日常高强度搬砖。平时一边开着 IDE、浏览器、办公 IM，一边在桌面端多开好几个 AI Coding Agent 并发跑代码、跑 Go / TypeScript 编译、跑 Flutter 单测，时不时还得在后台拉一个无头 Android 模拟器做回归测试。

按说我内人天选姬 16 GB 内存装的还是 GNOME，都能轻轻松松同时和 8 个 Agent 聊天还挂着 Cursor IDE 和浏览器，后台还能挂个音乐播放器，那 32 GB 内存的 KDE，IDE 还是 Zed，就像是李云龙拿到意大利炮，邦妮升一拿到鹰眼瞄具，故障机器人一回合启动——这辈子没打过这么富裕的仗啊。结果最近一周这台机器完全不讲武德——**隔三差五直接原地石化**：鼠标动一下延迟好几秒，键盘彻底失灵，切 `tty` 都没反应，最后只能痛苦地长按电源键强行断电重启。

然后我天天前台挂个 btop 死死盯着内存占用，我 mt 都问我炒股赚了多少天天盯着的盘都是红的，但是还是没注意到太多端倪。

连着重启好几次之后我终于忍不了了，干脆让哈基米翻了一遍系统日志准备抓真凶。结果一查才发现，这根本不是某个软件单独内存泄漏，而是**三个坑凑成一桌麻将，把 32 GB 内存硬生生打出了 8 GB 的紧巴感**。

下面先把这次离谱的破案经历讲完，再一步步给出我最后落地的五层系统级防治方案，顺带把过程中涉及的 Linux 内存原理和亲手踩到的暗坑一并整理出来，给同样在 Linux 上高强度开发的朋友做个参考。

---

## 一、案发经历：32 GB 开发机怎么活出了 8 GB 的紧巴感？

### 1. 第一眼现场：两个极度反常的数字

就在又一次感觉系统明显发粘、随时要冻死的时候，我赶紧敲了两条最基础的命令看了一眼实时水位：

```bash title="检查当前内存与交换空间"
free -h
swapon --show
```

当时的输出长这样：

```text
                总计        已用        空闲        共享   缓冲/缓存        可用
内存：          31Gi        26Gi       2.5Gi        10Gi        13Gi       4.8Gi
交换：         4.0Gi       4.0Gi        76Ki

NAME       TYPE      SIZE USED PRIO
/dev/zram0 partition   4G   4G  100
```

稍微对 Linux 有点眼熟的话，一眼就能看出两个极其诡异的数字：

1. **「共享内存占用竟然高达 `10 GB`**——正常桌面系统这一栏一般也就几百 MB 到 1–2 GB，而且我还是基本没有额外配置的 KDE，凭空多出来的 10 GB 到底是谁？
2. **整机 Swap 只有一块 `4 GB` 的 `/dev/zram0`，而且已经 100% 写爆**，只剩可怜的 `76 KB`。

### 2. 扒日志破案：一周 8 次 OOM + 4 次彻底冻死

想看历史「案发现场」，最诚实的目击证人就是 `systemd-journald`：

```bash title="排查历史启动与 OOM 记录"
# 1. 列出最近所有启动记录，看哪些是异常硬重启
journalctl --list-boots

# 2. 查看【所有历史启动】的内核 OOM 日志
#    注意：journalctl -k 默认只看本次开机，加 _TRANSPORT=kernel 才能跨 boot 全查！
journalctl _TRANSPORT=kernel --no-pager | grep -iE "invoked oom-killer|Out of memory: Killed|shmem:"

# 3. 看看哪些 systemd 服务/进程组的历史内存峰值最高
journalctl --no-pager -g "memory peak"
```

把过去一周的 14 次启动日志全拉出来一统计，我人都看傻了：**短短几天里，内核一共触发了 8 次 OOM Killer，外加 4 次连关机 `unmount` 日志都没来得及写的彻底硬卡死**。

而且那 4 次硬卡死前，日志里的「遗言」简直复制粘贴一样整齐：

```text title="硬卡死前最后几秒的典型日志"
kwin_wayland: The main thread was hanging temporarily!
kwin_wayland: Libinput: timer button-debounce: scheduled expiry is in the past (-6270ms), your system is too slow
code-electron: No ptyHost heartbeat after 6 seconds
code-electron: CodeWindow: detected unresponsive
<后面虚空形态了，直接跳到两分钟后的重启>
```

桌面合成器主线程卡顿、鼠标事件延迟超过 6 秒、编辑器终端进程失联，然后整机石化。

### 3. 揪出把机器干趴的「犯罪团伙」

把这 8 次 OOM 的内核内存转储表全部解析出来后，真正的元凶浮出水面——不是一个，是**三个凑一块打组合拳**：

#### 首先是犯下怠惰之罪的内鬼一号：`/tmp` 悄悄吞掉了 13 GB 物理内存

看 OOM 日志时我差点怀疑自己不是学数学的了：有两次 OOM 把内核转储列表里 **全机所有进程的 RSS 加起来才 `17.9 GB`**，可这台机器明明有 `32 GB` 物理内存啊，剩下的十几 GB 蒸发了吗？

再看同一份转储里的 `Mem-Info`，赫然躺着一行：`shmem: 12296604 kB`（约 **11.7 GB**）！

顺藤摸瓜敲了一下 `df -h /tmp` 和 `du -sh /tmp/*`：

```text title="案发时的 /tmp 占用"
文件系统        大小  已用  可用 已用% 挂载点
tmpfs            16G   13G  3.3G   80% /tmp
```

Onp，archinstall 默认把 `/tmp` 挂在内存盘（`tmpfs`）里，而我跑的各种 Agent 和构建测试脚本非常「贴心」地把大文件全塞进了 `/tmp` 且用完没清：

- **多个 Go 项目临时构建缓存（`GOCACHE`）**：加起来超过 **6 GB**；
- **Android 模拟器残留的 `.qcow2` 临时磁盘镜像**：10 个旧文件，单个近 600 MB，合计 **2.7 GB**；
- **移动端调试 APK 与各类临时测试目录**：合计超过 **3.5 GB**。

这些垃圾文件就这么安安静静躺在内存里，相当于**开局直接没收了 13 GB 内存**，32 GB 开发机瞬间降级成 19 GB。

#### 接着是犯了暴食之罪的暴徒二号：多开 Agent 并发构建潮汐 + 内核 OOM 专杀替死鬼

看看过去一周 8 次内核 OOM 的真实战况（具体项目与内部应用名已脱敏）：

| 时间        | 当时 `shmem`（`/tmp`） | 当时真正的内存大户                                                                                           | 内核最终杀掉的进程           |
| :---------- | :--------------------: | :----------------------------------------------------------------------------------------------------------- | :--------------------------- |
| 第 1 次     |         4.7 GB         | JavaScript / TypeScript 主线程 × 10（`5.1 GB`）+ Electron（`3.9 GB`）+ `tsc`（`3.7 GB`）+ `java`（`3.2 GB`） | 某前端主线程（`4.5 GB`）     |
| 第 2 次     |         5.8 GB         | `node` × 5（`4.3 GB`）+ `tsc`（`3.8 GB`）+ Electron（`3.7 GB`）                                              | 某桌面端渲染进程（`628 MB`） |
| 第 3 次     |         3.3 GB         | **`tsgo` 单进程 `8.1 GB`** + JavaScript / TypeScript 主线程 × 11（`4.8 GB`）+ `java`（`2.5 GB`）             | `tsgo`（`8.1 GB`）           |
| 第 4 次     |      **11.2 GB**       | `node` × 7（`4.9 GB`）+ `java` × 3（`4.7 GB`）+ Dart 编译器（`1.6 GB`）                                      | 某桌面端渲染进程（`678 MB`） |
| **第 5 次** |         0.7 GB         | **多开 Agent 并发拉起 `node` × 31 狂吃 `23.8 GB`**（开机仅 3 分钟即 OOM）                                    | 其中 1 个 `node`（`4.4 GB`） |
| 第 6 次     |      **11.4 GB**       | Flutter 测试集群（约 `7.5 GB`）+ `java`（`3.5 GB`）+ Electron（`3.2 GB`）                                    | 某桌面端渲染进程（`892 MB`） |
| 第 7 次     |      **11.7 GB**       | Flutter 测试集群（约 `8.3 GB`）+ `java`（`3.5 GB`）+ Electron（`3.1 GB`）                                    | 某桌面端渲染进程（`445 MB`） |
| 第 8 次     |       **9.9 GB**       | `java`（Gradle）× 2（`4.5 GB`）+ `node` × 32（`3.6 GB`）+ 无头 Android 模拟器（`3.4 GB`）                    | 某桌面端渲染进程（`678 MB`） |

我上来就发现了两个问题.jpg：

1. **软件渲染的模拟器极度吃内存**：后台跑着的无头 Android 模拟器启动参数明明传了 `-memory 1536`，但因为开了 `-gpu swiftshader_indirect` 软件渲染，实占 RSS 直接飙到了 **4.0 GB**；
2. **8 次 OOM 里有 5 次，内核精准处决了只有 `445 MB ~ 892 MB` 的桌面端渲染子进程**——放着旁边占了 4.5 GB 的 Gradle、4.0 GB 的模拟器、几十个 `node` 进程毫发无伤，结果刚杀完几秒钟内存又顶死了。

#### 最后是犯下傲慢之罪的补刀三号：4 GB zram 断崖 + 桌面自刎归天

装系统时随手配了 `zram-generator`，以为默认会给个十来 GB，也没配磁盘 Swap，更没装 `earlyoom` 或开 `systemd-oomd`。结果 `zram-generator` 默认上限竟然高达 4 GB。一旦 4 GB zram 塞满，整台机器就会战至最后一刻自刎归天。

---

## 二、整体治理方案：五层纵深防线

搞清楚三个元凶之后，治理思路就非常清晰了：**别指望靠人肉盯任务管理器，而是从系统层面搭一套五层防线**——先把暗漏堵上，再加厚缓冲垫，再请来精准保镖，最后给桌面发免死金牌、留好物理逃生门。

```mermaid
flowchart TD
    A["海量编译缓存 / 模拟器镜像写入 /tmp"] --> B["第 1 层：独立 Btrfs 子卷 @tmp（落盘不吃 RAM，开机自动清空）"]
    C["多开 Agent 与并发构建吃爆内存"] --> D["第 5 层：sysctl 提前唤醒 kswapd 异步回收"]
    D --> E["第 4 层：cgroup v2 session.slice（MemoryLow=1G 死保 Wayland 桌面）"]
    D --> F["第 2 层（上）：15.5 GB zstd zram（pri=100，高速压缩冷页）"]
    F --> G["第 2 层（下）：16 GB NVMe Btrfs Swapfile（pri=10，防止颠簸断崖）"]
    G --> H["第 3 层：earlyoom 毫秒级介入（避开桌面，精准点杀编译/测试/模拟器）"]
    H --> I["最后逃生门：Alt+SysRq+f / REISUB 安全重启"]
```

下面按实际操作顺序一步步展开，每一节都会顺带讲清楚背后的 Linux 原理和实操踩坑点。

---

## 三、动手根治（附原理解析与避坑实录）

### Part 1：让 `/tmp` 落盘，彻底堵住内存「暗漏」

#### 为什么必须管 `/tmp`？（知识点：`tmpfs`、`Cached` 与 `Shmem`）

很多刚接触 Linux 的朋友看到 `free -h` 里 `buff/cache` 很大，都会安慰自己「没事，Linux 喜欢用空闲内存做缓存，程序要用的时候会自动还回来」。

这句话**只对了一半**。Linux 统计在 `Cached` 里的内存页，其实混着两种脾气截然不同的东西：

- **普通磁盘的文件缓存（Page Cache）**：相当于你从书架（硬盘）上拿出来摊在桌上（内存）的参考书。桌面不够用了？直接合上放回书架就行，随时可回收。
- **`tmpfs` / 共享内存（Shmem）**：相当于**没有纸质底稿、直接写在黑板上的临时笔记**。Arch、Fedora 等发行版默认由 systemd 的 `tmp.mount` 把 `/tmp` 挂载为 `tmpfs`（上限通常是物理内存的一半）。因为硬盘上根本没有对应文件，内核绝对不敢直接擦掉它——最多只能往 Swap 里挤。**就算 OOM Killer 把机器上所有进程全杀光，只要 `/tmp` 里的文件还在，这十几 GB 内存就永远不会释放！**

#### 为什么不能直接 `mask tmp.mount`？（Btrfs + Snapper 避坑）

网上很多教程解决 `/tmp` 吃内存的方法是直接 `sudo systemctl mask tmp.mount`，让 `/tmp` 落回根分区 `/`。

如果你用的是 ext4，这么干没毛病；**但如果你的系统是 Btrfs + Snapper（给 `/` 定时拍快照），千万别直接落回 `@` 根子卷！** 不然每次定时快照或 `pacman` 前后拍快照时，Snapper 会把 `/tmp` 里十几个 GB 的编译垃圾一起锁进历史快照里，过两周你的硬盘空间就会神秘失踪。

正确姿势是：**在 Btrfs 最顶层（`subvolid=5`）建一个独立的 `@tmp` 子卷**（顺手把下一步要用的 `@swap` 也一起建了），彻底和 `@`、`@home` 的快照范围隔离开。

#### 实操步骤

先把 `/etc/fstab` 备份一份（好习惯保平安），然后挂载 Btrfs 顶层创建 `@tmp` 和 `@swap`：

```bash title="1. 备份 fstab 并创建独立 Btrfs 子卷"
sudo cp -a /etc/fstab /etc/fstab.bak
sudo mkdir -p /mnt/btrfs-top /swap

# 将 nvme0n1p2 替换为你自己的 Btrfs 根分区设备名（用 lsblk -f 查看）
sudo mount -o subvolid=5 /dev/nvme0n1p2 /mnt/btrfs-top
sudo btrfs subvolume create /mnt/btrfs-top/@tmp
sudo btrfs subvolume create /mnt/btrfs-top/@swap

# /tmp 必须设置粘滞位权限 1777，否则普通用户和各类服务会报错
sudo chmod 1777 /mnt/btrfs-top/@tmp

sudo umount /mnt/btrfs-top && sudo rmdir /mnt/btrfs-top
```

接着在 `/etc/fstab` 末尾加上 `/tmp` 的挂载项（用 `lsblk -f` 查出你的根分区 UUID）。在 `/etc/fstab` 里显式声明 `/tmp` 后，`systemd-fstab-generator` 会自动覆盖系统自带的 `tmp.mount`，无需手动 mask：

```ini title="/etc/fstab（追加片段）"
# 独立 Btrfs 子卷承载 /tmp：不吃物理内存，也不污染 Snapper 快照
UUID=<你的Btrfs根分区UUID>  /tmp  btrfs  rw,relatime,nosuid,nodev,compress=zstd:1,discard=async,space_cache=v2,subvol=/@tmp  0 0
```

> [!WARNING]
> **千万不要在桌面运行期间在线执行 `sudo mount /tmp`！**
> 当前 Wayland / X11、输入法、编辑器、D-Bus 都在旧的 `/tmp` 里打开着一堆 socket 文件，在线覆盖挂载会把它们全藏起来，桌面当场就能给你表演原地崩溃。写完 `/etc/fstab` 校验语法即可，留待下次重启自动无缝接管。

另外，`/tmp` 落盘后默认不会像内存盘那样重启自动清空。为了兼顾「落盘不吃内存」和「重启干干净净」，我们可以新建 `/etc/tmpfiles.d/tmp.conf` 覆盖系统默认的 `/usr/lib/tmpfiles.d/tmp.conf`：

```ini title="/etc/tmpfiles.d/tmp.conf"
# D! 表示每次开机自动清空 /tmp，长期不关机时也会自动清理超过 3 天未访问的旧文件
D! /tmp 1777 root root 3d
q /var/tmp 1777 root root 14d
```

最后先执行一次重载和校验，确认 `tmp.mount` 已经正确指向磁盘 `@tmp`：

```bash title="验证 fstab 与生成的 tmp.mount"
sudo systemctl daemon-reload
sudo findmnt --verify
systemctl cat tmp.mount
```

至于当前还没重启前 `/tmp` 里堆着的死缓存，可以先确认没有进程占用后手动删掉旧的编译缓存和过期镜像——我这一步清完，可用物理内存直接从 `4.8 GB` 蹦回了 `16 GB`，立竿见影。

---

### Part 2：搭建两级 Swap——15.5 GB zram + 16 GB NVMe 兜底

#### 为什么 32 GB 大内存反而更需要 Swap？（知识点：匿名页、文件页与 Thrashing）

网上经常能看到一种说法：「我都有 32 GB / 64 GB 内存了，早就不配 Swap 了，Swap 又慢又伤 SSD。」

这句话在轻度办公时看不出毛病，但**一旦你的内存真的被高强度任务顶到 95% 以上，没有 Swap 和从华山自由落体也没区别了**。

Linux 内存里的用户态页面主要分两大阵营：

1. **匿名页（Anonymous Pages）**：进程运行时的堆、栈数据（比如你两小时前打开、现在压根没看的一堆浏览器标签页、后台挂着不动的 IDE 缓存）。它们在硬盘上没有对应文件，**想腾出内存，唯一的去处就是 Swap**。
2. **文件页（File-backed Pages）**：映射自硬盘文件的页面——注意，**正在运行的桌面合成器 `kwin_wayland`、面板 `plasmashell` 以及各种 `.so` 动态库的可执行代码段（`.text`），本质上全都是文件页**。

现在想象一下**没有 Swap（或 4 GB zram 已经 100% 写满）** 时发生了什么：

- 内存告急了，内核想腾空间，可是那些几小时没人碰的「冷匿名页」**无处可去，一字节也换不出去**；
- 内核只能狠心去砍文件页，把 `kwin_wayland` 和系统库的代码页踢出内存（在我的 OOM 日志里，全机 `active_file` 被压榨到只剩 **304 KB**！）；
- 下一毫秒，你动了一下鼠标，`kwin_wayland` 要画帧，发现代码页被踢掉了，只能触发缺页中断（Major Page Fault）从硬盘重新读进来；刚读进来，内存又不够了，内核只好把隔壁另一个马上要用到的共享库踢出去……

这就是 408 课本里著名的 **Thrashing（内存颠簸 / 抖动）**。此时系统勉强还能拆东墙补西墙，内核 OOM Killer 甚至迟迟不肯出手，但 CPU 和 I/O 全耗在反复换页上，桌面彻底冻死。

**配足够 Swap 的真正意义，从来不是「拿硬盘当内存慢吞吞地跑 60 GB 程序」，而是给内核一个合法仓库去存放「冷匿名页」，从而死死保住正在运行的桌面和系统核心代码页。**

#### 为什么采用「zram + NVMe Swapfile」两级架构？

- **第一级：15.5 GB `zram`（优先级 `100`）**。`zram` 是在内存里划一块实时压缩块设备，用 `zstd` 算法压缩冷页通常能做到 **3:1 左右压缩比**，速度比 SSD 快几个数量级，零磁盘写入损耗。顺带一提，`zram-generator` 如果不显式写 `zram-size`，默认值是 **`min(ram / 2, 4096 MiB)`**——这就是为啥 32 GB 内存默认只给了 4 GB。
- **第二级：16 GB NVMe Swapfile（优先级 `10`）**。平时优先级低的磁盘 Swapfile 基本纹丝不动（`0B` 使用），但当某次并发任务把 15.5 GB zram 也塞满时，它能稳稳兜住最后一口气，绝不让系统瞬间撞上无 Swap 断崖。

#### 实操步骤

先挂载刚才建好的 `@swap` 子卷并启用 16 GB NVMe Swapfile（**Btrfs 请务必使用官方的 `btrfs filesystem mkswapfile` 命令**，它会自动处理 `nodatacow`、禁压缩和连续分配，避免手工 `dd`/`fallocate` 踩坑）：

```bash title="1. 创建并启用 16G NVMe Btrfs Swapfile"
sudo mount -o rw,noatime,nodatacow,subvol=/@swap /dev/nvme0n1p2 /swap
sudo btrfs filesystem mkswapfile --size 16g --uuid clear /swap/swapfile
sudo swapon -p 10 /swap/swapfile
```

把 `@swap` 和 swapfile 写入 `/etc/fstab` 持久化：

```ini title="/etc/fstab（继续追加）"
# 独立 @swap 子卷 + 16G NVMe 兜底 Swapfile（低优先级，仅在 zram 满载时介入）
UUID=<你的Btrfs根分区UUID>  /swap  btrfs  rw,noatime,nodatacow,subvol=/@swap  0 0
/swap/swapfile              none   swap   defaults,pri=10                    0 0
```

再把 `zram0` 扩容到物理内存的一半（32 GB 机器约为 15.5 GB），编辑 `/etc/systemd/zram-generator.conf`：

```ini title="/etc/systemd/zram-generator.conf" ins={2,4}
[zram0]
zram-size = ram / 2
compression-algorithm = zstd
swap-priority = 100
```

因为此时已经有了 16 GB 磁盘 Swap 兜底，我们可以直接**安全地在线重建 `zram0`**（不用重启）：

```bash title="2. 在线热扩容 zram0 至 15.5G"
sudo systemctl daemon-reload
sudo systemctl stop dev-zram0.swap
sudo systemctl restart systemd-zram-setup@zram0.service
sudo systemctl start dev-zram0.swap

# 确认两级 Swap 与优先级
swapon --show
```

看到 `zram0`（`15.5 GB`，`PRIO 100`）和 `/swap/swapfile`（`16 GB`，`PRIO 10`）同时在线，这一关就算稳了。

---

### Part 3：请来专业保镖 `earlyoom`，专杀失控进程、死保桌面

#### 为什么内核 OOM Killer 靠不住？（知识点：`oom_score_adj` 与 `earlyoom` vs `systemd-oomd`）

前面我们看到一个非常魔幻的现象：8 次 OOM 里有 5 次，内核放过了 `4.5 GB` 的 Gradle 和 `3.4 GB` 的模拟器，偏偏一枪崩掉了只有 `600 MB` 的桌面渲染子进程。

这是因为内核 OOM Killer 打分大致遵循下面这个公式：

$$\text{oom\_score} \approx \frac{\text{RSS} + \text{Swap} + \text{PageTables}}{\text{TotalRAM} + \text{TotalSwap}} \times 1000 + \text{oom\_score\_adj}$$

Chromium / Electron 内核的应用都很「自觉」，会把自己的渲染子进程设成 `oom_score_adj = 300`，而 `java`、`node`、`qemu` 这类后端 / 构建进程通常是 `0` 或 `200`。于是小进程背上了额外的 `+100 ~ +300` 惩罚分，总分反超了几 GB 的真大户，次次被拉去顶包。

想在系统彻底冻死前抢先精准介入，Linux 用户态一般有两个选择：`systemd-oomd` 和 `earlyoom`。

| 对比维度   | `systemd-oomd`                                                        | `earlyoom`                                                         |
| :--------- | :-------------------------------------------------------------------- | :----------------------------------------------------------------- |
| 击杀粒度   | **按 cgroup 整组连坐**（杀一个子进程容易把整个 IDE / 桌面端连根拔起） | **按单进程精准点杀**                                               |
| 自定义名单 | 配置较繁琐，依赖各 unit 单独声明策略                                  | 直接用 `--avoid` / `--prefer` 正则一锤定音                         |
| 适合场景   | 服务器多服务隔离、标准发行版默认兜底                                  | **重度开发机**（保桌面、保主窗口，专杀失控编译器 / 测试 / 模拟器） |

对高强度开发机来说，`earlyoom` 显然更顺手：我开着 5 个 Agent 会话，其中一个会话里的 `tsgo` 或 `flutter_tester` 爆内存了，我只希望保镖把那个失控的编译器咔嚓掉，绝不希望把整个桌面端窗口一锅端。

#### 实操步骤

安装 `earlyoom`：

```bash title="安装 earlyoom"
sudo pacman -S --needed earlyoom
```

编辑 `/etc/default/earlyoom`：

```bash title="/etc/default/earlyoom"
# 可用 RAM <= 5% 且 可用 Swap <= 10% 时发 SIGTERM；<= 2% 且 <= 5% 时发 SIGKILL
# 保护 Wayland 桌面、终端、输入法、音频；优先干掉失控的编译器、测试进程、Node 与模拟器
EARLYOOM_ARGS="-r 300 -m 5,2 -s 10,5 --avoid (^|/)(systemd|init|kwin_wayland|plasmashell|Xwayland|dbus-daemon|dbus-broker|sshd|sddm|kitty|fcitx5|pipewire|wireplumber)$ --prefer (^|/)(tsgo|tsc|flutter_tester|dart:.*|node-MainThread|MainThread|node|java|qemu-system-x86.*|cc1plus|ld|rustc|compile)$"
```

解释一下这几个关键参数：

- `-m 5,2 -s 10,5`：`earlyoom` 默认是 **AND 逻辑**，也就是物理可用内存**和**剩余 Swap **同时**跌破阈值才会出手（32 GB RAM + 31.5 GB Swap 下，平时根本不会误杀，只有两边都快见底时才果断出刀）。
- `-r 300`：每 5 分钟向 `journalctl` 打印一次内存水位，方便日后复盘。
- `earlyoom.service` 自身在 unit 文件里已经配了 `Nice=-20` 和 `OOMScoreAdjust=-100`，就算系统已经卡顿，它也能抢到最高调度优先级出手救场。

> [!CAUTION]
> **这次实操亲手踩到的两个隐蔽大坑（极易静默失效！）**：
>
> 1. **千万别在 `EARLYOOM_ARGS` 的正则外面套单引号 `'...'`**
>    Arch 默认 `/etc/default/earlyoom` 的注释示例里为了兼容老式 `/etc/init.d` 脚本，写了 `--avoid '(^|/)...'`。但 `systemd` 执行 `ExecStart=/usr/bin/earlyoom $EARLYOOM_ARGS` 时**不会调用 shell 去剥离内层单引号**！我一开始照着抄完去看日志，发现 `earlyoom` 打印的是 `Will avoid ...)$'`——单引号直接变成了正则里的字面字符，整个白名单静默失效！去掉内层单引号（正则本身不含空格）才恢复正常。
> 2. **Linux 内核的 `comm` 进程名最多只有 15 个字符**
>    `earlyoom` 默认匹配 `/proc/<pid>/comm`。像 `qemu-system-x86_64-headless` 在内核里会被截断成 `qemu-system-x86`，Dart 工具链会显示成 `dart:frontend_s` / `dart:flutter_to`。如果正则死写 `dart:$` 或完整文件名就会匹配不到，写成 `dart:.*` 和 `qemu-system-x86.*` 最稳。

启用服务，并**务必看一眼日志确认正则里没有多余引号**：

```bash title="启动 earlyoom 并核对生效的正则"
sudo systemctl enable --now earlyoom.service
journalctl -u earlyoom.service -n 10 --no-pager
```

---

### Part 4：给 Wayland 桌面发一张「免死金牌」（cgroup v2 `MemoryLow`）

`earlyoom` 保住了桌面不被杀，那能不能再进一步——在高压回收内存的时候，让内核**干脆少动桌面进程的内存页**？

#### 知识点：KDE Plasma 6 的 `session.slice` 与 cgroup v2 的层级继承坑

现代 Linux（cgroup v2）提供了 `MemoryLow` 软保护机制：给某个 cgroup 设了 `MemoryLow=1G` 后，只要系统没彻底绝望，内核回收内存时会优先绕开这 1 GB。

更巧的是，KDE Plasma 6 把 `plasma-kwin_wayland.service`、`plasma-plasmashell.service` 等桌面核心服务都规整地放进了用户级 **`session.slice`**，和普通应用程序所在的 `app.slice` 天然分家。

但是这里藏着一个**无数人踩过的 cgroup v2 规则**：子节点的有效保护额度受限于所有祖先节点的最小值：

$$\text{effective memory.low} = \min(\text{self}, \text{parent}, \dots)$$

默认情况下，上级 `user-.slice` 和 `user@.service` 的 `memory.low` 都是 `0`。如果你只给 `session.slice` 配了 `1G`，内核一算 $\min(1\text{G}, 0) = 0$，**静默作废**，必须把整条祖先链一起打通。

#### 实操步骤

```bash title="打通三级 cgroup v2 的 MemoryLow=1G 保护链"
sudo mkdir -p /etc/systemd/system/user-.slice.d \
              /etc/systemd/system/user@.service.d \
              /etc/systemd/user/session.slice.d

printf '[Slice]\nMemoryLow=1G\n'   | sudo tee /etc/systemd/system/user-.slice.d/50-memory-protect.conf
printf '[Service]\nMemoryLow=1G\n' | sudo tee /etc/systemd/system/user@.service.d/50-memory-protect.conf
printf '[Slice]\nMemoryLow=1G\n'   | sudo tee /etc/systemd/user/session.slice.d/50-memory-protect.conf

sudo systemctl daemon-reload
systemctl --user daemon-reload
```

**别光看 `systemctl show`，直接去读内核 cgroup 文件验真**（假设你的用户 UID 是 `1000`）：

```bash title="验证三级 memory.low 是否真正写入内核"
cat /sys/fs/cgroup/user.slice/user-1000.slice/memory.low \
    /sys/fs/cgroup/user.slice/user-1000.slice/user@1000.service/memory.low \
    /sys/fs/cgroup/user.slice/user-1000.slice/user@1000.service/session.slice/memory.low
```

三行都输出 `1073741824`（即 1 GB），说明桌面保护链已经实时生效。

---

### Part 5：内核 VM 参数微调 + 物理逃生门（Magic SysRq）

最后顺手把内核虚拟内存（VM）参数按 **「大内存 + 高速 zram + 桌面交互」** 的思路调顺，写入 `/etc/sysctl.d/99-memory-stability.conf`：

```ini title="/etc/sysctl.d/99-memory-stability.conf"
# 1. 有高速 zram 时把 swappiness 调高到 100（默认 60）
#    鼓励内核优先把不活跃的冷匿名页压缩进 zram，腾出物理内存保住桌面与常用程序代码页
vm.swappiness = 100

# 2. 关闭 Swap 预读（默认 3，即一次预读 2^3=8 页）
#    预读是为机械硬盘顺序读准备的；zram 在内存里随机读取零寻道延迟，预读反而白白浪费 CPU 解压无用页
vm.page-cluster = 0

# 3. 关闭大块水位提升，调高 scale_factor（默认 10）
#    让内核回收线程 kswapd 更早温和地后台回收内存，减少前台程序陷入同步直接回收导致的掉帧卡顿
vm.watermark_boost_factor = 0
vm.watermark_scale_factor = 125

# 4. 紧急保留内存略提高到 128 MB（默认约 67 MB），给内核和 earlyoom 留足喘息空间
vm.min_free_kbytes = 131072

# 5. 开启 Magic SysRq 常用安全子集（244），作为极端情况下的最后逃生门
kernel.sysrq = 244
```

立刻生效：

```bash title="加载 sysctl 配置"
sudo sysctl --system
```

#### 附赠知识点：`kernel.sysrq = 244` 这扇「物理逃生门」怎么用？

就算上面四层防线全在岗，万一哪天真的撞上奇葩内核死锁导致桌面彻底不动了，也**尽量不要直接长按电源键**（对 Btrfs 这种现代文件系统依然有潜在风险）。开了 `SysRq` 之后，你手里多了两张底牌：

- **`Alt + SysRq + f`**（`SysRq` 通常就是键盘上的 `PrtSc` 键）：直接跳过桌面，让内核手动召唤 OOM Killer 干掉当前最吃内存的进程——很多假死场景按完这一键，桌面 2 秒原地复活；
- **优雅重启咒语 `REISUB`**：按住 `Alt + SysRq`，然后每隔 1–2 秒依次按下 `R` → `E` → `I` → `S` → `U` → `B`（拿回键盘控制权 → 礼貌终止进程 → 强杀残留进程 → 刷盘同步 → 只读重挂文件系统 → 安全重启），把强制重启对磁盘的伤害降到最低。

---

## 四、验收清单与改造前后对比

按我的习惯，系统级配置改完绝不能拍拍屁股走人，一定要过一遍验收命令，确保每一项都真生效、且重启不会翻车：

```bash title="一键验收清单"
# 1. 内存与两级 Swap 状态（确认 zram 15.5G pri=100、swapfile 16G pri=10）
free -h && swapon --show && zramctl

# 2. 确认 earlyoom 运行正常且正则里没有多余引号
journalctl -u earlyoom.service -n 8 --no-pager

# 3. 确认 sysctl 参数已应用
sysctl vm.swappiness vm.page-cluster vm.watermark_boost_factor vm.watermark_scale_factor vm.min_free_kbytes kernel.sysrq

# 4. 确认 fstab 语法无错（swapfile 报一条“非绑定挂载源”警告属正常，应为 0 错误）
sudo findmnt --verify

# 5. 确认 /tmp 自动清理规则已生效
systemd-tmpfiles --cat-config | grep -E ' /tmp | /var/tmp '
```

改造前后的状态对比非常直观：

| 指标             |             改造前             |                           改造后                           |
| :--------------- | :----------------------------: | :--------------------------------------------------------: |
| 可用物理内存     |            `4.8 GB`            |            **`15+ GB`**（`/tmp` 彻底不占 RAM）             |
| `/tmp` 承载介质  | `tmpfs`（最高吃掉 16 GB 内存） |  独立 Btrfs 子卷 `@tmp`（开机清空 + 3 天清理，隔离快照）   |
| Swap 总容量      |   `4.0 GB` zram（100% 满载）   |      **`31.5 GB`**（15.5 GB zram + 16 GB NVMe 兜底）       |
| 极端高压保护     | 内核被动 OOM（屡杀渲染替死鬼） |      **`earlyoom`** 精准优先点杀构建 / 测试 / 模拟器       |
| Wayland 桌面防护 |              裸奔              | **`session.slice` `memory.low = 1G`** + `earlyoom --avoid` |

---

## 结尾和碎碎念

折腾完这一圈，其实最大的感触是：**AI Coding Agent 时代，本地开发机的内存使用模型已经彻底变了。**

以前一个人敲代码，同一时间顶多跑一个编译或者一个模拟器；现在随手多开三五个 Agent 会话，它们在后台同时给你拉起几十个 `node`、好几个编译器实例、并发单测集群和无头模拟器，还顺手把一堆临时缓存塞进 `/tmp`——十年前为普通桌面设计的「默认 4 GB zram + tmpfs `/tmp` + 无早期 OOM 守护」，在这种并发强度下分分钟就会被打穿。

另外还有两个非常实在的心得送给大家：

1. **排障别靠猜，先看 `journalctl` 和 `Shmem`**。如果我一开始没查内核 OOM 转储，大概率只会傻傻地去怪编辑器或某个语言服务内存泄漏，压根想不到 `/tmp` 在背后悄悄吞了 13 GB。
2. **改完系统配置一定要亲眼验真**。不管是 `systemd` 不剥 `$EARLYOOM_ARGS` 单引号，还是 cgroup v2 的 `memory.low` 父级没配就归零，这种静默失效的坑平时根本不会报错，只有等下次真正卡死时才会背刺你。

如果你手头的 Linux 开发机也经常在高强度并发干活时莫名其妙自刎归天，不妨照着这份思路检查一下你的 `/tmp`、Swap 和 OOM 策略。当然，如果有疏漏或者更好的调优思路，欢迎在评论区一起交流探讨。
