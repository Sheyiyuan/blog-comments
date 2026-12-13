export type ProjectStatus = "active" | "collab" | "toy" | "archive";

export interface ProjectItem {
	name: string;
	tagline: string;
	status: ProjectStatus;
	statusLabel: string;
	icon: string;
	tags: string[];
	repo?: string;
	link?: string;
	linkLabel?: string;
	postUrl?: string;
	postLabel?: string;
}

export interface ProjectGroup {
	id: string;
	title: string;
	subtitle: string;
	sticker?: string;
	stickerAlt?: string;
	items: ProjectItem[];
}

export const projectGroups: ProjectGroup[] = [
	{
		id: "active",
		title: "近期主力项目",
		subtitle: "正在高频迭代的个人主力软件、AI 助理与效率工具",
		sticker: "/icons/25.webp",
		stickerAlt: "状态不错",
		items: [
			{
				name: "zero-beat",
				tagline:
					"两个平台，为你同频——Bilibili / 网易云音乐跨平台播放器，包含共享 Go 核心、终端 TUI 与 Flutter GUI。",
				status: "active",
				statusLabel: "主力迭代",
				icon: "material-symbols:music-note-rounded",
				tags: ["Go", "Flutter", "TUI", "Monorepo"],
				repo: "https://github.com/Sheyiyuan/zero-beat",
				link: "https://github.com/Sheyiyuan/zero-beat-tui",
				linkLabel: "TUI 版",
			},
			{
				name: "half-pi",
				tagline:
					"自托管、跨设备、始终在线的个人 AI 助理——「她不该被困在一台设备上。」",
				status: "active",
				statusLabel: "主力迭代",
				icon: "material-symbols:smart-toy-outline-rounded",
				tags: ["Go", "AI Agent", "自托管"],
				repo: "https://github.com/Sheyiyuan/half-pi",
			},
			{
				name: "逆向简历（dsh-reversume）",
				tagline:
					"基于 Typst 编译器硬门禁、双档经历库与三大求职专家 Copilot 的求职简历工作台插件。",
				status: "active",
				statusLabel: "近期新作",
				icon: "material-symbols:description-outline-rounded",
				tags: ["TypeScript", "Typst", "AI Copilot"],
				repo: "https://github.com/Sheyiyuan/dsh-reversume",
				postUrl: "/posts/how-to-get-better-resume-by-ai/",
				postLabel: "方法论文章",
			},
			{
				name: "Keycount",
				tagline:
					"隐私友好的 Linux 按天击键统计工具、多端同步代理与热力图面板，支撑下方「指尖轨迹」。",
				status: "active",
				statusLabel: "自用工具",
				icon: "material-symbols:keyboard-alt-outline-rounded",
				tags: ["Rust", "TypeScript", "Cloudflare Workers"],
				repo: "https://github.com/Sheyiyuan/keycount",
			},
		],
	},
	{
		id: "ecosystem",
		title: "主题、组件与效率小工具",
		subtitle: "顺手抽离出来开源的博客主题、动效组件与命令行工具",
		sticker: "/icons/32.webp",
		stickerAlt: "拿着放大镜研究",
		items: [
			{
				name: "astro-theme-kirari",
				tagline:
					"基于 Astro 与 Fuwari 衍生的开源博客主题，配套脚手架 create-kirari 可一键初始化。",
				status: "active",
				statusLabel: "开源主题",
				icon: "material-symbols:palette-outline",
				tags: ["Astro", "Tailwind", "博客主题"],
				repo: "https://github.com/Sheyiyuan/astro-theme-kirari",
				link: "https://github.com/Sheyiyuan/create-kirari",
				linkLabel: "脚手架",
			},
			{
				name: "BASpark-react",
				tagline:
					"基于 HTML5 Canvas 深度复刻《蔚蓝档案》UI 风格动效的鼠标点击与拖尾特效 React 组件。",
				status: "active",
				statusLabel: "开源组件",
				icon: "material-symbols:auto-awesome-outline-rounded",
				tags: ["TypeScript", "React", "Canvas"],
				repo: "https://github.com/Sheyiyuan/BASpark-react",
			},
			{
				name: "bonii",
				tagline: "用 Rust 写的轻量项目包名查重工具，起名前一键查重。",
				status: "active",
				statusLabel: "CLI 工具",
				icon: "material-symbols:search-check-2-outline-rounded",
				tags: ["Rust", "CLI"],
				repo: "https://github.com/Sheyiyuan/bonii",
			},
			{
				name: "GoDoIt",
				tagline:
					"一个简单的跨平台 Godot 引擎启动器，方便多版本管理与快速启动。",
				status: "active",
				statusLabel: "桌面工具",
				icon: "material-symbols:rocket-launch-outline-rounded",
				tags: ["Go", "Godot", "跨平台"],
				repo: "https://github.com/Sheyiyuan/GoDoIt",
			},
			{
				name: "unix-configs",
				tagline: "自用 *nix 系统配置与自动化脚本合集，随机器同步维护。",
				status: "active",
				statusLabel: "Dotfiles",
				icon: "material-symbols:terminal-rounded",
				tags: ["Shell", "Arch Linux", "Dotfiles"],
				repo: "https://github.com/Sheyiyuan/unix-configs",
			},
		],
	},
	{
		id: "trpg",
		title: "TRPG 与半拍生态",
		subtitle: "从「滩间铁半拍」出发，围绕跑团与群聊折腾出来的平台与插件",
		sticker: "/icons/hanpai-d20.webp",
		stickerAlt: "半拍举起多面骰",
		items: [
			{
				name: "团剧共创（tuan-chat-web）",
				tagline:
					"面向跑团玩家的独立 IM 跑团平台，参与前端开发，试图做一个比 QQ 好用得多的跑团阵地。",
				status: "collab",
				statusLabel: "参与共建",
				icon: "material-symbols:forum-outline-rounded",
				tags: ["React", "TypeScript", "TRPG"],
				repo: "https://github.com/starrybamboo/tuan-chat-web",
				postUrl: "/posts/what-tuanchat-told-us/",
				postLabel: "相关杂谈",
			},
			{
				name: "hanpai-in-group",
				tagline: "用 Rust 写的简易 AI QQ Bot，把半拍带进群聊日常。",
				status: "active",
				statusLabel: "Bot 实验",
				icon: "material-symbols:smart-toy-outline-rounded",
				tags: ["Rust", "QQ Bot", "AI"],
				repo: "https://github.com/Sheyiyuan/hanpai-in-group",
			},
			{
				name: "海豹骰娘插件集",
				tagline:
					"面向 SealDice 的实用插件：包含辅助 CoC 战斗先攻与追逐规则的 CCAS（Dice_Plug-in）和文件助手 FileHelperForSeal。",
				status: "active",
				statusLabel: "插件合集",
				icon: "material-symbols:extension-outline-rounded",
				tags: ["TypeScript", "SealDice", "CoC"],
				repo: "https://github.com/Sheyiyuan/Dice_Plug-in",
				link: "https://github.com/Sheyiyuan/FileHelperForSeal",
				linkLabel: "文件助手",
			},
		],
	},
	{
		id: "classics",
		title: "经典作品与二创玩具",
		subtitle: "早期收获最多 Star 的代表作和沉迷同人期间顺手写出的小玩具",
		sticker: "/icons/20.webp",
		stickerAlt: "抱鱼摸鱼",
		items: [
			{
				name: "Half-Beat-Player",
				tagline:
					"基于 B 站 API 的桌面音乐播放器（zero-beat 前代作品），实现你的「听视频」自由。",
				status: "archive",
				statusLabel: "经典代表作",
				icon: "material-symbols:headphones-rounded",
				tags: ["Wails", "React", "Go"],
				repo: "https://github.com/Sheyiyuan/Half-Beat-Player",
			},
			{
				name: "ShyeriMeme",
				tagline:
					"橘雪莉表情包生成器：最初是骰娘插件，后来补上了网页前端，兼作 Vue 练手项目。",
				status: "toy",
				statusLabel: "二创玩具",
				icon: "material-symbols:sentiment-satisfied-outline-rounded",
				tags: ["Vue", "表情包", "同人"],
				repo: "https://github.com/Sheyiyuan/ShyeriMeme",
			},
			{
				name: "安安素描本 & 骰娘 API",
				tagline:
					"为安安的素描本聊天框补齐 Linux/macOS 支持，并配套改造了后端 API 供公骰插件调用。",
				status: "toy",
				statusLabel: "二创改造",
				icon: "material-symbols:draw-outline-rounded",
				tags: ["Python", "跨平台", "同人"],
				repo: "https://github.com/Sheyiyuan/Anan-s-Sketchbook-Chat-Box",
				link: "https://github.com/SheyiyuanTan90/Anan-s-Sketchbook-API",
				linkLabel: "API 仓库",
			},
		],
	},
];
