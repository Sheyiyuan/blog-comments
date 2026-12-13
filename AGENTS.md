# AGENTS.md — 个人博客（基于 Kirari Astro 主题）

本仓库是博主个人博客（基于 [astro-theme-kirari](https://github.com/Sheyiyuan/astro-theme-kirari) 演进），在通用 Kirari 主题底座上保留了个人内容集合与专属挂件。

## 1. 技术栈与项目结构

- **框架与样式**：Astro 5（`output: "static"`）、Svelte 5、Tailwind CSS v3、Stylus、Biome。
- **核心交互**：Swup 无刷新过渡、Pagefind 静态搜索 + 页内高亮定位、Expressive Code、KaTeX / Mermaid / PhotoSwipe / OverlayScrollbars 全按需动态懒加载、Sharp 图像优化。
- **个人专属扩展**：
  - `src/content/fiction/` + `src/pages/fiction/` + `src/plugins/remark-ruby.js`（外篇连载与注音支持）
  - `src/components/GlobalMascot.astro`（全局看板娘 + 切页眨眼）
  - `src/components/misc/DailyFortune.svelte`（首页半拍今日运势）
  - `src/components/misc/EquipmentList.astro`、`KeyboardHeatmap.astro`、`Timeline.astro`、`ToolCard.astro`、`ToolGroup.astro`（扉页与工坊页组件）
  - `src/utils/legacy-redirects.ts`（历史 URL 重定向兼容）

## 2. 常用命令

```bash
pnpm dev             # 本地开发预览（http://localhost:4321）
pnpm new             # 交互式创建篇章 / 笔记 / 随笔
pnpm typ --changed   # 中文文案排版检查
pnpm check           # Astro + TypeScript 类型检查
pnpm test            # 运行单元测试
pnpm lint            # Biome 检查与格式化 ./src
pnpm build           # 生产构建并生成 Pagefind 搜索索引
```

> **提示**：不要在运行 `pnpm dev` 的同时跑 `pnpm build` / `pnpm check` 后继续复用旧 Vite 缓存；如遇 Svelte `invalid_bundler_config`，执行 `rm -rf node_modules/.vite && pnpm dev` 即可恢复。

## 3. 样式与架构红线

1. **Tailwind v3 CSS 变量透明度**：禁止 `text-[var(--primary)]/85` 或 `bg-[var(--primary)]/10`，改用 `bg-[var(--btn-regular-bg)]`、`opacity-*` 或 `color-mix(in oklch, ...)`。
2. **Stylus 中的 `color-mix`**：在 `<style lang="stylus">` 中须包 `unquote("...")`，或写在标准 `<style>` 中。
3. **文字亮度阶梯**：使用 `text-90` / `text-75` / `text-50` / `text-30`（无 `text-60`）。
4. **Swup 兼容**：全局监听用幂等 `document` 事件委托，页面级状态同步挂钩 `swup.hooks.on("page:view" | "content:replace" | "visit:start")`，页内锚点加 `data-no-swup`。
5. **性能红线**：Mermaid、PhotoSwipe、KaTeX CSS、OverlayScrollbars 保持动态按需 `import()`；`scroll` 回调零 Reflow、零 `:root` CSS 变量写入。

## 4. 内置 Skills（`.agents/skills/`）

- **[kirari-content-authoring](./.agents/skills/kirari-content-authoring/SKILL.md)**：起草、润色文章/笔记/随笔/外篇。
- **[chinese-copywriting-guidelines](./.agents/skills/chinese-copywriting-guidelines/SKILL.md)**：中文文案排版指北与 `pnpm typ` 校对。
- **[kirari-theme-customization](./.agents/skills/kirari-theme-customization/SKILL.md)**：配置扩展、样式微调与新功能二次改造。
