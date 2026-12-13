import type { AUTO_MODE, DARK_MODE, LIGHT_MODE } from "@constants/constants";

export type SiteConfig = {
	title: string;
	subtitle: string;
	/** 站点开始运行日期（YYYY-MM-DD），用于统计累计运行天数 */
	siteStartDate?: string;

	/**
	 * 日期时间配置：用于 frontmatter 的解析、页面展示与 URL 派生等。
	 * - timeZone 默认 +08:00
	 * - defaultTime 默认 16:00（仅当 frontmatter 只写日期时补齐时间）
	 */
	dateTime?: {
		timeZone?: string;
		defaultTime?: string;
	};

	lang:
		| "en"
		| "zh_CN"
		| "zh_TW"
		| "ja"
		| "ko"
		| "es"
		| "th"
		| "vi"
		| "tr"
		| "id";

	themeColor: {
		hue: number;
		fixed: boolean;
	};
	banner: {
		enable: boolean;
		src: string;
		position?: "top" | "center" | "bottom";
		credit: {
			enable: boolean;
			text: string;
			url?: string;
		};
	};
	toc: {
		enable: boolean;
		depth: 1 | 2 | 3;
	};

	background?: SiteBackground;

	/** 全局鼠标特效（原生 Canvas）配置 */
	mouseSpark?: {
		enable: boolean;
		/** RGB 字符串，格式："R,G,B" */
		color: string;
		/** 效果尺寸缩放 */
		scale: number;
		/** 全局透明度（0~1） */
		opacity: number;
		/** 动画速度倍率 */
		speed: number;
		/** 尾迹最大点数 */
		maxTrail: number;
		/** 是否始终显示移动尾迹 */
		enableTrail: boolean;
		/** Canvas 层级 */
		zIndex?: number;
	};

	/** 全局看板娘（SVG Puppet）配置 */
	mascot?: {
		enable: boolean;
		/** 悬浮位置 */
		position?: "bottom-right" | "bottom-left";
		/** 桌面端宽度（px） */
		size?: number;
		/** 移动端宽度（px） */
		mobileSize?: number;
		/** 距离左右边缘间距（px） */
		offsetX?: number;
		/** 距离底部间距（px） */
		offsetY?: number;
		/** 层级（默认 45，位于正文之上、导航栏与鼠标特效之下） */
		zIndex?: number;
		/** 是否允许访客收起 */
		closable?: boolean;
		/** 是否允许长按身体拖动 */
		draggable?: boolean;
		/** 是否开启底部吸附（关闭后可自由停放屏幕任意位置） */
		snapBottom?: boolean;
		/** 自定义模型 JSON URL（留空使用内置 Q 版角色） */
		src?: string;
	};

	favicon: Favicon[];
};

export type SiteBackground =
	| {
			type: "color";
			color: string;
			opacity?: number;
	  }
	| {
			type: "image";
			/** 单图，或按亮/暗模式分别指定 */
			src: string | { light: string; dark: string };
			position?: "top" | "center" | "bottom";
			basePath?: string;
			opacity?: number;
	  }
	| {
			type: "auto";
			position?: "top" | "center" | "bottom";
			opacity?: number;
	  };

export type Favicon = {
	src: string;
	theme?: "light" | "dark";
	sizes?: string;
};

export enum LinkPreset {
	Home = 0,
	Archive = 1,
	About = 2,
	Friends = 3,
	Passage = 4,
	Notes = 5,
	Essays = 6,
	Fiction = 7,
}

/**
 * Homepage section ordering presets.
 * Used by `homePageConfig.sections`.
 */
export enum HomeSectionPreset {
	Essays = 0,
	Posts = 1,
}

export type NavBarLink = {
	name: string;
	url: string;
	external?: boolean;
	children?: (NavBarLink | LinkPreset)[];
	dividerBefore?: boolean;
};

export type NavBarConfig = {
	links: (NavBarLink | LinkPreset)[];
	background?: NavBarBackground;
};

export type NavBarBackground =
	| {
			type: "color";
			color: string;
			opacity?: number;
	  }
	| {
			type: "image";
			src: string;
			position?: "top" | "center" | "bottom";
			basePath?: string;
			opacity?: number;
	  }
	| {
			type: "auto";
			position?: "top" | "center" | "bottom";
			opacity?: number;
	  };

export type ProfileConfig = {
	avatar?: string;
	name: string;
	bio?: string;
	links: {
		name: string;
		url: string;
		icon: string;
	}[];
};

export type LicenseConfig = {
	enable: boolean;
	name: string;
	url: string;
};

export type FriendLink = {
	/** 站点名称 */
	name: string;
	/** 站点地址 */
	url: string;
	/** 一句话简介（可选） */
	description?: string;
	/** 站点图标/头像（可选，建议放 public 下用绝对路径） */
	avatar?: string;
	/** 是否在新标签页打开（默认 true） */
	newTab?: boolean;
};

export type FriendsConfig = {
	links: FriendLink[];
};

export type LIGHT_DARK_MODE =
	| typeof LIGHT_MODE
	| typeof DARK_MODE
	| typeof AUTO_MODE;

export type BlogPostData = {
	body: string;
	title: string;
	published: Date;
	description: string;
	tags: string[];
	draft?: boolean;
	image?: string;
	category?: string;
	prevTitle?: string;
	prevSlug?: string;
	nextTitle?: string;
	nextSlug?: string;
};

export type ExpressiveCodeConfig = {
	theme: string;
};

export type GlassConfig = {
	/** 是否启用毛玻璃（半透明 + backdrop blur） */
	enable: boolean;

	/** blur 半径（px） */
	blur: number;

	/**
	 * 卡片背景不透明度（0~1）。
	 * 值越小越“透”，但对比度会下降。
	 */
	cardOpacity: number;

	/** 顶栏弹出面板/浮层不透明度（0~1） */
	panelOpacity: number;

	/** 是否显示细边框（提升玻璃边缘层次） */
	border: boolean;
};

export type GiscusConfig = {
	enable: boolean;

	/** GitHub repo, e.g. "owner/repo" */
	repo: string;
	repoId: string;
	category: string;
	categoryId: string;

	/**
	 * See https://giscus.app
	 * Usually "pathname" is the most stable mapping for static sites.
	 */
	mapping?: "pathname" | "url" | "title" | "og:title" | "specific" | "number";
	strict?: "0" | "1";
	reactionsEnabled?: "0" | "1";
	emitMetadata?: "0" | "1";
	inputPosition?: "top" | "bottom";
	lang?: string;
	loading?: "lazy" | "eager";

	theme?: {
		light: string;
		dark: string;
	};
};

export type SponsorConfig = {
	/** 是否启用文章末尾赞助按钮 */
	enable: boolean;

	/** 按钮文案 */
	buttonText: string;

	/** 弹窗标题 */
	title: string;

	/** (可选) 按钮旁提示文案 */
	tip?: string;

	/** (可选) 弹窗底部补充说明 */
	footerText?: string;

	/** 赞助方式二维码 */
	methods: {
		name: string;
		qrImage: string;
	}[];
};
