---
name: chinese-copywriting-guidelines
description: >-
  Enforce the Chinese Copywriting Guidelines (中文文案排版指北) when writing,
  polishing, reviewing, or reformatting Chinese Markdown/MDX blog posts and
  documentation in this repository. Use when the user asks to format, typeset,
  proofread, or align Chinese text with typography standards.
---

# 中文文案排版指北（Chinese Copywriting Guidelines）

本 skill 基于 [sparanoid/chinese-copywriting-guidelines](https://github.com/sparanoid/chinese-copywriting-guidelines) 简体中文版构建，并结合本仓库的排版偏好制定，用于统一中文博客与文档的排版规范。

完整原文请按需查阅：[README.zh-Hans.md](./references/README.zh-Hans.md)。

## 核心规范速查

### 1. 空格

- **中英文之间增加空格**：中文与英文单词、中文与行内代码 `` `code` `` 之间必须加半角空格（例外：官方规定无空格的产品名，如「豆瓣FM」）。
- **中文与数字之间增加空格**：例如「花了 5000 元」「第 1 次」「超过 6 秒」。
- **数字与单位之间增加空格**：例如「32 GB」「600 MB」「10 Gbps」。
  - **例外**：度数 `°` 和百分比 `%` 与数字之间**不加空格**（如 `90°`、`15%`、`100%`）。
  - **存储单位体系（可选，保持全文一致）**：在不构成十进制（1000）与二进制（1024）换算歧义的前提下，`GB / MB / KB` 与 `GiB / MiB / KiB` 均可，一般博客推荐更常用的 `GB / MB / KB`，但同一篇文章内应保持统一（终端原始输出与文档公式字面值除外）。
- **链接两侧必须增加空格**：Markdown 链接 `[链接文本](url)` 前后与汉字、英文或数字相邻时**必须**加半角空格（例如：`请 [提交一个 issue](#) 并分配给相关同事。`）；与全角标点相邻时不加空格。
- **全角标点与其他字符之间不加空格**：全角标点（`，。！？：；、（）「」『』《》——……`）前后均不额外留空格。

### 2. 标点与全角 / 半角

- **使用全角中文标点**：中文句子中的逗号、句号、感叹号、问号、冒号、分号、括号均用全角（`（）` 而非 `()`）。
  - **例外**：中文句中出现英文书名、报刊名时，使用英文斜体而不借用中文书名号。
- **不重复使用标点符号**：禁止 `！！`、`？？`、`？？！！`；反问加感叹最多用 `？！`。
- **数字使用半角字符**：如 `1000` 而非 `１０００`。
- **完整英文整句与英文专有短语内部使用半角标点**：例如 `「Stay hungry, stay foolish.」`。

### 3. 引号规范（本仓库强约定）

- **技术类文章**（如 `src/content/posts/`、`src/content/notes/` 及技术文档）：**统一使用直角引号 `「」`**（嵌套使用 `『』`），不使用弯引号 `“”` / `‘’`。
- **文学类文本**（如 `src/content/fiction/`、`src/content/essays/`）：视作品氛围与语境选择合适的引号（直角引号 `「」` 或弯引号 `“”` 均可），但**同一篇内必须保持全文统一**，不可混用。

### 4. 名词与缩写

- **专有名词使用官方正确大小写**：如 `GitHub`、`TypeScript`、`JavaScript`、`Node.js`、`macOS`、`iOS`、`Arch Linux`、`KDE Plasma`、`Wayland`、`Btrfs`、`NVMe`、`D-Bus`、`I/O`、`systemd`、`cgroup v2`、`tmpfs`、`zram`。
- **避免不地道的缩写**：正文尽量使用规范全称或标准单位（如用 `TypeScript` 而非 `Ts`，用 `16 GB` / `600 MB` 而非 `16G` / `600M`；命令行参数与配置文件代码字面值保持原样）。

## Markdown / Astro 博客排版边界（勿误改）

执行排版时，必须**原样保留**以下区域，不要套用中文空格或全角标点替换：

1. YAML frontmatter 的键名、路径、日期、布尔值与 slug（仅校对 `title` 和 `description` 的文案排版）。
2. Fenced code blocks（```` ``` ```` 内代码与命令）、Expressive Code 元信息（如 `ins={2,4}`、`title="..."` 中的文件路径）及行内代码 `` `...` `` **内部**内容。
3. URL、相对文件路径、HTML 标签、Admonition 语法头（如 `> [!WARNING]`、`:::tip`）、Mermaid 语法关键字与 KaTeX 公式（`$...$`、`$$...$$`）内部。
4. **CommonMark 加粗边界空格**：当 `**...**` 内侧紧邻全角标点（如 `「`、`（`、`）`、`！`、`。`、`」`）且外侧紧邻汉字时，CommonMark 规范要求在 `**` 外侧留半角空格（例如 `按 **「...」** 的思路`、`**端口（port）** 三者`），否则加粗会解析失败并裸露星号；此处空格属于语法必需，不应强行删除。

## 执行步骤

1. **判定文章类型**：
   - 脚本默认按路径自动识别模式（`--mode auto`）：`src/content/fiction/` 与 `src/content/essays/` 自动使用 `literary`，`src/content/posts/`、`src/content/notes/` 及其他路径默认使用 `tech`；
   - 也可显式指定 `--mode tech` 或 `--mode literary`。
2. **运行自动检查脚本**（先定位硬性违规）：
   ```bash
   # 检查指定文章
   pnpm typ <目标文件路径>

   # 或一键检查当前 git 中新增 / 修改的所有文章
   pnpm typ --changed
   ```
3. **人工精校与重写**：
   - 修复脚本检出的空格、链接空格、单位空格、全角标点、重复标点、引号规范等问题；
   - 人工复核专有名词大小写、不地道缩写（如 `4G` → `4 GB`、`JS/TS` → `JavaScript / TypeScript`、`IO` → `I/O`、`DBus` → `D-Bus`）、存储单位体系一致性（`GB / MB / KB` 与 `GiB / MiB / KiB` 不混用）以及标题、表格、引用块、Mermaid 标签内的排版一致性；
   - 检查行内代码 `` `code` `` 与链接两侧空格是否完整，全角标点旁是否无多余空格。
4. **复检验证**：
   - 再次运行 `pnpm typ <目标文件路径>`（底层脚本位于 [scripts/check-copywriting.js](../../../scripts/check-copywriting.js)）确认 0 违规；
   - 确认未破坏任何 Markdown 表格对齐、代码块语法、Mermaid 图表与 KaTeX 公式。
