---
name: kirari-theme-customization
description: >-
  Customize, extend, or debug the astro-theme-kirari Astro blog theme: add new
  configuration options, adjust layout/glassmorphism/dark-mode styles, create
  Astro or Svelte components, add pages, or extend search/filter/TOC/Swup
  behavior. Use when the user asks to modify theme UI, layout, or features.
---

# Kirari 主题二次改造与功能开发指南

用于在 `astro-theme-kirari` 上进行视觉微调、排版修复、新增页面/组件或扩展主题功能。

## 1. 配置优先原则

任何用户可切换或可定制的行为，优先走强类型配置而非硬编码：

1. 在 `src/types/config.ts` 定义清晰的 TypeScript 类型（新字段尽量设为可选并带注释）。
2. 在 `src/config.ts` 提供合理的通用默认值。
3. 若涉及导航预设或文案，按需同步 `src/constants/link-presets.ts` 与 `src/i18n/`。
4. 若仅修改工坊作品列表，直接编辑 `src/constants/projects.ts`。

## 2. 样式与明暗模式规范

- **Tailwind v3 兼容**：禁止 `text-[var(--primary)]/85` 或 `bg-[var(--primary)]/10`（Tailwind v3 不支持对 CSS 变量直接加透明度后缀）。请使用 `bg-[var(--btn-regular-bg)]`、`opacity-*` 或 CSS `color-mix(in oklch, var(--primary) 16%, transparent)`。
- **Stylus 兼容**：在 `<style lang="stylus">` 中使用 `color-mix(in oklch, ...)` 时须包 `unquote("...")`，或改用普通 `<style>` CSS。
- **文字与玻璃变量**：
  - 文字亮度用 `text-90` / `text-75` / `text-50` / `text-30`（无 `text-60`）。
  - 玻璃卡片复用 `.card-base`；在 `.prose` 外的组件请显式声明 `text-90` / `text-75`，确保暗色模式对比度清晰。
- **滚动条与布局细节**：
  - 滚动容器优先复用 `src/styles/main.css` 中的 `.scroll-soft` / `.toc-scroll`。
  - `#back-to-top-btn` 依赖 `position: fixed`，不要叠加 Tailwind `relative`。
  - 卡片标题内的徽章（如置顶标签）须加 `shrink-0 whitespace-nowrap` 且使用行内流布局，避免长标题折行挤压徽章。

## 3. Swup 与 Svelte 交互岛规范

- **Swup 容器**：`astro.config.mjs` 中 `containers: ["main", "#toc"]`。
  - 仅在页面首次加载执行的逻辑需在 `window.swup.hooks.on("page:view" | "content:replace" | "visit:start")` 中同步更新。
  - 全局点击/按键监听统一采用幂等 `document` 事件委托（加 `window.__kirari...` 防重绑标志）。
  - 页内锚点跳转（如目录项）须加 `data-no-swup` 并阻止事件冒泡，防止被 Swup 劫持。
  - 跨页常驻浮层（如 `FilterPanel.svelte`）放在 `MainGridLayout.astro` 的 Swup 容器之外。
- **性能约束**：
  - 重型第三方库（Mermaid、PhotoSwipe、KaTeX CSS、OverlayScrollbars 等）必须在客户端按需动态 `import()`，不要在 `Layout.astro` 顶层静态导入。
  - 滚动监听统一用缓存几何 + `ResizeObserver` + `requestAnimationFrame`，避免在 `scroll` 事件中触发布局重排（Reflow）或修改 `:root` CSS 变量。

## 4. 新增模块时的关键接入点

- **新增页面**：放在 `src/pages/<name>.astro`，使用 `<MainGridLayout>` 包裹，按需在 `navBarConfig.links` 添加入口（支持 `children` 二级下拉组）。
- **新增集合或筛选维度**：同步检查 `src/content/config.ts`、`src/utils/content-utils.ts`、`src/utils/archive-list.ts`、`src/utils/filter-core.ts`、`src/pages/filter-index.json.ts`、`src/components/FilterPanel.svelte`、`src/components/ArchivePanel.svelte` 及 `tests/filter-core.test.ts`。
- **新增 Markdown/Rehype 插件**：放到 `src/plugins/` 并在 `astro.config.mjs` 的 `markdown.remarkPlugins` / `rehypePlugins` 中注册。

## 5. 改造完成后的必做验证

```bash
pnpm lint   # Biome 格式与 lint 检查
pnpm check  # Astro + TypeScript 诊断（0 errors）
pnpm test   # 单元测试全部通过
pnpm build  # 生产构建 + Pagefind 索引通过
```
