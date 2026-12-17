import mdx from "@astrojs/mdx";

import sitemap from "@astrojs/sitemap";
import svelte from "@astrojs/svelte";
import tailwind from "@astrojs/tailwind";
import { pluginCollapsibleSections } from "@expressive-code/plugin-collapsible-sections";
import { pluginLineNumbers } from "@expressive-code/plugin-line-numbers";
import swup from "@swup/astro";
import { defineConfig } from "astro/config";
import expressiveCode from "astro-expressive-code";
import icon from "astro-icon";
import rehypeAutolinkHeadings from "rehype-autolink-headings";
import rehypeComponents from "rehype-components"; /* Render the custom directive content */
import rehypeKatex from "rehype-katex";
import rehypeSlug from "rehype-slug";
import remarkDirective from "remark-directive"; /* Handle directives */
import remarkGithubAdmonitionsToDirectives from "remark-github-admonitions-to-directives";
import remarkMath from "remark-math";
import remarkSectionize from "remark-sectionize";
import { expressiveCodeConfig } from "./src/config.ts";
import { pluginCustomCopyButton } from "./src/plugins/expressive-code/custom-copy-button.js";
import { pluginLanguageBadge } from "./src/plugins/expressive-code/language-badge.ts";
import { AdmonitionComponent } from "./src/plugins/rehype-component-admonition.mjs";
import { BilibiliComponent } from "./src/plugins/rehype-component-bilibili.mjs";
import { GithubCardComponent } from "./src/plugins/rehype-component-github-card.mjs";
import { LarkReactionComponent } from "./src/plugins/rehype-component-lark.mjs";
import { rehypeHeadingHierarchy } from "./src/plugins/rehype-heading-hierarchy.mjs";
import { parseDirectiveNode } from "./src/plugins/remark-directive-rehype.js";
import { remarkEssaysGallery } from "./src/plugins/remark-essays-gallery.js";
import { remarkExcerpt } from "./src/plugins/remark-excerpt.js";
import { remarkMermaidAddon } from "./src/plugins/remark-mermaid-addon.mjs";
import { remarkReadingTime } from "./src/plugins/remark-reading-time.mjs";
import { remarkRuby } from "./src/plugins/remark-ruby.mjs";
import {
	includeInSitemap,
	legacyRedirects,
} from "./src/utils/legacy-redirects.ts";

// https://astro.build/config
const site = process.env.ASTRO_SITE ?? "https://blog.sheyiyuan.com/";
const outDir = process.env.ASTRO_OUT_DIR ?? "./dist";
const isDev =
	process.argv.includes("dev") || process.env.NODE_ENV === "development";

const devContentHmrPlugin = {
	name: "kirari-dev-content-hmr",
	apply: "serve",
	configureServer(server) {
		const rootSrc = `${server.config.root.replace(/\\/g, "/").replace(/\/+$/, "")}/src/`;
		// Astro 5 + Vite 6 dev server can miss subdirectories under src/ outside content collections;
		// explicitly register src/ so component, page, and constant edits always trigger HMR.
		server.watcher.add(rootSrc.replace(/\/$/, ""));
		const ssrWatchExts = [
			".astro",
			".mdx",
			".md",
			".ts",
			".tsx",
			".js",
			".mjs",
		];
		let reloadTimer = null;

		const scheduleReload = () => {
			if (reloadTimer) clearTimeout(reloadTimer);
			reloadTimer = setTimeout(() => {
				reloadTimer = null;
				server.ws.send({ type: "full-reload", path: "*" });
			}, 60);
		};

		const handleFileChange = (changedPath) => {
			const normalized = changedPath.replace(/\\/g, "/");
			if (!normalized.startsWith(rootSrc)) return;
			if (!ssrWatchExts.some((ext) => normalized.endsWith(ext))) return;

			const ssrGraph = server.environments?.ssr?.moduleGraph;
			const graphs = [ssrGraph, server.moduleGraph].filter(Boolean);
			const timestamp = Date.now();
			let invalidatedAny = false;

			for (const graph of graphs) {
				const seen = new Set();
				const directMods = graph.getModulesByFile(normalized);
				if (directMods) {
					for (const mod of directMods) {
						graph.invalidateModule(mod, seen, timestamp, true);
						invalidatedAny = true;
					}
				}

				for (const mod of graph.idToModuleMap.values()) {
					const id = mod.id;
					if (!id) continue;
					if (
						id.includes("astroPropagatedAssets") ||
						id.includes("astroRenderContent") ||
						id.includes("astro:content-layer-deferred-module") ||
						id.includes("content-modules.mjs")
					) {
						graph.invalidateModule(mod, seen, timestamp, true);
						invalidatedAny = true;
					}
				}
			}

			// Vite 6 ssrLoadModule caches evaluated exports in _ssrCompatModuleRunner (hmr: false)
			if (invalidatedAny || normalized.includes("/src/content/")) {
				server._ssrCompatModuleRunner?.clearCache?.();
				scheduleReload();
			}
		};

		server.watcher.on("change", handleFileChange);
		server.watcher.on("add", handleFileChange);
	},
};

export default defineConfig({
	site,
	base: "/",
	trailingSlash: "always",
	outDir,
	redirects: legacyRedirects,
	integrations: [
		tailwind({
			nesting: true,
		}),
		swup({
			theme: false,
			animationClass: "transition-swup-", // see https://swup.js.org/options/#animationselector
			// the default value `transition-` cause transition delay
			// when the Tailwind class `transition-all` is used
			containers: ["#swup-content", "#toc"],
			smoothScrolling: true,
			cache: !isDev,
			preload: !isDev,
			accessibility: true,
			updateHead: {
				awaitAssets: true,
				persistAssets: !isDev,
				persistTags: isDev
					? 'style[data-vite-dev-id], script[src="/@vite/client"]'
					: false,
			},
			updateBodyClass: false,
			globalInstance: true,
		}),
		icon({
			include: {
				"fa6-brands": ["*"],
				"fa6-regular": ["*"],
				"fa6-solid": ["*"],
			},
		}),
		expressiveCode({
			themes: [expressiveCodeConfig.theme, expressiveCodeConfig.theme],
			plugins: [
				pluginCollapsibleSections(),
				pluginLineNumbers(),
				pluginLanguageBadge(),
				pluginCustomCopyButton(),
			],
			defaultProps: {
				wrap: true,
				overridesByLang: {
					shellsession: {
						showLineNumbers: false,
					},
				},
			},
			styleOverrides: {
				codeBackground: "var(--codeblock-bg)",
				borderRadius: "0.75rem",
				borderColor: "none",
				codeFontSize: "0.875rem",
				codeFontFamily:
					"'JetBrains Mono Variable', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
				codeLineHeight: "1.5rem",
				frames: {
					editorBackground: "var(--codeblock-bg)",
					terminalBackground: "var(--codeblock-bg)",
					terminalTitlebarBackground: "var(--codeblock-topbar-bg)",
					editorTabBarBackground: "var(--codeblock-topbar-bg)",
					editorActiveTabBackground: "none",
					editorActiveTabIndicatorBottomColor: "var(--primary)",
					editorActiveTabIndicatorTopColor: "none",
					editorTabBarBorderBottomColor: "var(--codeblock-topbar-bg)",
					terminalTitlebarBorderBottomColor: "none",
				},
				textMarkers: {
					delHue: 0,
					insHue: 180,
					markHue: 250,
				},
			},
			frames: {
				showCopyToClipboardButton: false,
			},
		}),
		mdx(),
		svelte(),
		sitemap({
			filter: includeInSitemap,
		}),
	],
	markdown: {
		remarkPlugins: [
			remarkMath,
			remarkMermaidAddon,
			remarkReadingTime,
			remarkExcerpt,
			remarkEssaysGallery,
			remarkGithubAdmonitionsToDirectives,
			remarkDirective,
			remarkSectionize,
			parseDirectiveNode,
			remarkRuby,
		],
		rehypePlugins: [
			rehypeKatex,
			rehypeSlug,
			rehypeHeadingHierarchy,
			[
				rehypeComponents,
				{
					components: {
						github: GithubCardComponent,
						bilibili: BilibiliComponent,
						lark: LarkReactionComponent,
						note: (x, y) => AdmonitionComponent(x, y, "note"),
						tip: (x, y) => AdmonitionComponent(x, y, "tip"),
						important: (x, y) => AdmonitionComponent(x, y, "important"),
						caution: (x, y) => AdmonitionComponent(x, y, "caution"),
						warning: (x, y) => AdmonitionComponent(x, y, "warning"),
					},
				},
			],
			[
				rehypeAutolinkHeadings,
				{
					behavior: "append",
					properties: {
						className: ["anchor"],
					},
					content: {
						type: "element",
						tagName: "span",
						properties: {
							className: ["anchor-icon"],
							"data-pagefind-ignore": true,
						},
						children: [
							{
								type: "text",
								value: "#",
							},
						],
					},
				},
			],
		],
	},
	vite: {
		plugins: [devContentHmrPlugin],
		build: {
			rollupOptions: {
				onwarn(warning, warn) {
					// temporarily suppress this warning
					if (
						warning.message.includes("is dynamically imported by") &&
						warning.message.includes("but also statically imported by")
					) {
						return;
					}
					warn(warning);
				},
			},
		},
	},
});
