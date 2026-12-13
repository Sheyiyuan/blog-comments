---
name: kirari-content-authoring
description: >-
  Write, scaffold, polish, or organize blog posts, notes, and essays in an
  astro-theme-kirari repository. Use when the user asks to draft a new article,
  convert rough notes into a blog post, add images/diagrams/code blocks, clean
  up tags/frontmatter, or prepare content for publication.
---

# Kirari 内容写作与编辑指南

用于在 `astro-theme-kirari` 博客仓库中高效起草、润色与组织高质量内容。若涉及中文正文排版规范，请同时配合 `chinese-copywriting-guidelines` 技能。

## 1. 选择正确的内容集合

| 集合目录 | 适用场景 | 路由规则 | 特性要点 |
| --- | --- | --- | --- |
| `src/content/posts/<slug>/index.md` | 深度长文、技术教程、复盘、专题分享 | `/posts/<slug>/` | 支持封面、分类、标签、置顶、目录导轨、OG 分享图压缩 |
| `src/content/notes/<slug>/index.md` | 结构化笔记、速查手册、配置文档 | `/notes/<slug>/` | 支持封面、分类、标签、置顶、目录导轨 |
| `src/content/essays/<slug>/index.md` | 灵感碎片、日常记录、更新日志 | `/essays/<YYYY-MM-DD-hash>/` | 标题可选（留空自动提取首段）、正文图片自动生成 `3 × 3` 预览画廊 |
| `src/content/spec/about.md` | 关于页 | `/about/` | 特殊单页 |

## 2. 目录与资源约定

- **每篇内容独立建目录**（如 `src/content/posts/my-article/index.md`），同篇配图统一放在同级 `images/` 子目录下（`./images/cover.webp`），确保迁移或删除单篇内容时零残留。
- 优先使用压缩后的 `.webp` 图片（封面建议 16:9、宽 ≤ 1600px，正文/随笔图宽 ≤ 1280px）。
- 尽量使用 `pnpm new` 或严格按 `src/content/config.ts` 的 Zod Schema 编写 frontmatter：
  - `posts` / `notes`：`title`, `published`, `updated?`, `description`, `image`, `category`, `tags`, `pin`, `draft`, `firstLineIndent`, `lang`, `comments`, `sponsor`。
  - `essays`：`published`, `title?`, `tags`, `pin`, `draft`, `comments`, `slugSeed?`（**不要**默认塞入冗余的 `"随笔"` 标签）。
- 未定稿或模板内容保持 `draft: true`；确认发布时再改为 `draft: false`。

## 3. 善用 Kirari 内置写作能力

- **标题结构**：从 `##` 开始组织正文小节（`rehype-heading-hierarchy` 会自动归一化视觉层级并生成右侧目录导轨）。
- **提示块（Admonitions）**：支持 `:::note` / `:::tip[标题]` / `:::important` / `:::warning` / `:::caution` 以及 GitHub 风格 `> [!NOTE]`。
- **代码块（Expressive Code）**：支持 `title="path/to/file"`、行高亮 `{2-4}`、`ins={3}`、`del={5}`、文本高亮 `"keyword"`、`collapse={1-8}`、`showLineNumbers`。
- **图表与公式**：支持 ```` ```mermaid ```` 流程图/时序图与 `$...$` / `$$...$$` KaTeX 数学公式（按需懒加载，零首屏开销）。
- **媒体嵌入与 MDX**：支持 `::github{repo="owner/repo"}`、`::bilibili{bv="BV..."}`；若需折叠面板等交互，将文件扩展名改为 `.mdx` 并引入 `@components/misc/CollapsibleSection.astro`。

## 4. 标签与质量检查

- 复用已有规范标签（统一大小写，避免中英文同义词重复，如统一用 `TypeScript` 而非同时出现 `ts` / `typescript`）。
- 写作完成后执行：
  1. `pnpm typ <文件路径>`（确保中文排版规范 0 违规）
  2. `pnpm check`（确保 frontmatter Schema、图片路径与 MDX 语法无误）
