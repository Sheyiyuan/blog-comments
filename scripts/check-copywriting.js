#!/usr/bin/env node
/**
 * 中文文案排版指北检查脚本（适配 Astro Markdown / MDX 博客）
 *
 * 用法：
 *   pnpm typ <文件或目录...>
 *   pnpm typ --changed               仅检查 git 中新增/修改的 Markdown 文件
 *   pnpm typ --mode tech <路径>      强制技术类规则（直角引号）
 *   pnpm typ --mode literary <路径>  强制文学类规则（引号全文统一即可）
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const ROOT = process.cwd();
const DEFAULT_DIR = path.join(ROOT, "src", "content");

const UNIT_PATTERN =
	/(?<![A-Za-z0-9_./:-])(\d+(?:\.\d+)?)(GiB|MiB|KiB|TiB|GB|MB|KB|TB|Gbps|Mbps|Kbps|MHz|GHz|Hz|ms|G|M|K)(?![A-Za-z0-9_])/g;
const PCT_DEG_SPACE = /(\d)\s+([%°])/g;
const CJK_EN_NO_SPACE =
	/([\u4e00-\u9fff])([A-Za-z])|([A-Za-z])([\u4e00-\u9fff])/g;
const CJK_NUM_NO_SPACE = /([\u4e00-\u9fff])(\d)|(\d)([\u4e00-\u9fff])/g;
const FW_PUNCT_SPACE =
	/([，。！？：；、（）「」『』《》【】—…]) +| +([，。！？：；、（）「」『』《》【】—…])/g;
const REPEAT_PUNCT = /([！!？?。，])\1+/g;
const HALFWIDTH_PUNCT_NEAR_CJK =
	/[\u4e00-\u9fff][,;:!?()]|[,;:!?()][\u4e00-\u9fff]/g;
const INLINE_CODE_SPAN = /`[^`]+`/g;
const CJK_CHAR = /[\u4e00-\u9fff]/;
const LINK_NO_SPACE =
	/(?<!!)(?:([\u4e00-\u9fffA-Za-z0-9])\[[^\]]+\]\([^)]+\)|\[[^\]]+\]\([^)]+\)([\u4e00-\u9fffA-Za-z0-9]))/g;

const SI_UNIT_RE = /(?<![A-Za-z0-9_])(?:KB|MB|GB|TB)(?![A-Za-z0-9_])/;
const IEC_UNIT_RE = /(?<![A-Za-z0-9_])(?:KiB|MiB|GiB|TiB)(?![A-Za-z0-9_])/;

const KNOWN_CASE_MISTAKES = [
	[/\b(?:github|Github|GITHUB)\b/g, "GitHub"],
	[/\b(?:typescript|Typescript)\b/g, "TypeScript"],
	[/\b(?:javascript|Javascript)\b/g, "JavaScript"],
	[/\b(?:macos|MacOS|Macos)\b/g, "macOS"],
	[/\b(?:ios|Ios)\b/g, "iOS"],
	[/\b(?:DBus|dbus)\b/g, "D-Bus"],
	[/\bIO\b/g, "I/O"],
	[/\bJS\/TS\b/g, "JavaScript / TypeScript"],
	[/\b(?:nextjs|NextJS)\b/g, "Next.js"],
	[/\b(?:nodejs|NodeJS)\b/g, "Node.js"],
];

function printHelp() {
	console.log(`中文文案排版指北检查脚本

用法：
  pnpm typ [选项] [文件或目录...]

选项：
  --mode <auto|tech|literary>  校验模式（默认 auto：fiction/essays 自动用 literary，其余用 tech）
  --changed                    仅检查 git 中新增或修改的 .md / .mdx 文件
  -h, --help                   查看帮助

示例：
  pnpm typ src/content/posts/arch-linux-oom-freeze-postmortem/index.md
  pnpm typ --changed
  pnpm typ --mode literary src/content/essays/
`);
}

function parseArgs(argv) {
	let mode = "auto";
	let changed = false;
	let help = false;
	const targets = [];

	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		if (arg === "-h" || arg === "--help") {
			help = true;
		} else if (arg === "--changed") {
			changed = true;
		} else if (arg === "--mode") {
			mode = argv[i + 1] ?? "auto";
			i++;
		} else if (arg.startsWith("--mode=")) {
			mode = arg.slice("--mode=".length);
		} else if (!arg.startsWith("-")) {
			targets.push(arg);
		}
	}

	if (!["auto", "tech", "literary"].includes(mode)) {
		console.error(`无效的 --mode 值：${mode}（可选：auto | tech | literary）`);
		process.exit(2);
	}

	return { mode, changed, help, targets };
}

function walkMarkdownFiles(targetPath) {
	const stat = fs.statSync(targetPath);
	if (stat.isFile()) {
		return /\.(md|mdx)$/i.test(targetPath) ? [targetPath] : [];
	}

	const results = [];
	const stack = [targetPath];
	while (stack.length > 0) {
		const dir = stack.pop();
		if (!dir) continue;
		for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
			const full = path.join(dir, entry.name);
			if (entry.isDirectory()) {
				if (
					entry.name === "node_modules" ||
					entry.name === ".git" ||
					entry.name === "dist"
				) {
					continue;
				}
				stack.push(full);
			} else if (entry.isFile() && /\.(md|mdx)$/i.test(entry.name)) {
				results.push(full);
			}
		}
	}
	return results.sort();
}

function getGitChangedMarkdownFiles() {
	const res = spawnSync("git", ["status", "--porcelain", "-uall"], {
		cwd: ROOT,
		encoding: "utf8",
	});
	if (res.status !== 0) {
		console.error("无法读取 git 状态，请直接指定文件或目录。");
		process.exit(2);
	}

	const files = [];
	for (const line of res.stdout.split(/\r?\n/)) {
		if (!line.trim()) continue;
		const status = line.slice(0, 2);
		if (status.includes("D")) continue;
		let rel = line.slice(3).trim();
		const arrowIdx = rel.indexOf(" -> ");
		if (arrowIdx !== -1) rel = rel.slice(arrowIdx + 4);
		rel = rel.replace(/^"|"$/g, "");
		if (!/\.(md|mdx)$/i.test(rel)) continue;
		if (rel.startsWith(".agents/")) continue;
		const full = path.resolve(ROOT, rel);
		if (fs.existsSync(full) && fs.statSync(full).isFile()) {
			files.push(full);
		}
	}
	return files.sort();
}

function detectMode(filePath, explicitMode) {
	if (explicitMode !== "auto") return explicitMode;
	const normalized = filePath.split(path.sep).join("/");
	if (normalized.includes("/fiction/") || normalized.includes("/essays/")) {
		return "literary";
	}
	return "tech";
}

function maskProtectedSpans(rawLine) {
	return rawLine
		.replace(/!\[([^\]]*)\]\([^)]+\)/g, "IMG")
		.replace(/\[([^\]]+)\]\([^)]+\)/g, "LINK")
		.replace(/https?:\/\/\S+/g, "URL")
		.replace(/\$[^$]+\$/g, "MATH")
		.replace(/`[^`]+`/g, "CODE")
		.replace(/:[a-zA-Z][\w-]*\[([^\]]*)\](?:\{[^}]*\})?/g, "$1")
		.replace(/\{([^|｜{}]+)[|｜][^|｜{}]+\}/g, "$1")
		.replace(/<[^>]+>/g, "");
}

function checkProseLine(lineno, rawLine, isFrontmatter, mode) {
	const issues = [];

	if (!isFrontmatter) {
		for (const m of rawLine.matchAll(INLINE_CODE_SPAN)) {
			const start = m.index ?? 0;
			const end = start + m[0].length;
			const before = start > 0 ? rawLine[start - 1] : "";
			const after = end < rawLine.length ? rawLine[end] : "";
			if (CJK_CHAR.test(before) || CJK_CHAR.test(after)) {
				const snippet = rawLine.slice(
					Math.max(0, start - 2),
					Math.min(rawLine.length, end + 2),
				);
				issues.push(
					`L${lineno}: 中文与行内代码之间缺少空格 -> ${JSON.stringify(snippet)}`,
				);
			}
		}
		const noCodeForLinks = rawLine.replace(/`[^`]+`/g, "CODE");
		for (const m of noCodeForLinks.matchAll(LINK_NO_SPACE)) {
			issues.push(
				`L${lineno}: 链接两侧与中英文/数字之间必须增加空格 -> ${JSON.stringify(m[0])}`,
			);
		}
	}

	const proseWithEmphasis = maskProtectedSpans(rawLine)
		.replace(/\s+$/, "")
		.replace(/^\s*(?:>+\s*|#{1,6}\s+|[-*+]\s+|\d+\.\s+|\[\^[^\]]+\]:\s+)/, "");
	const prose = proseWithEmphasis.replace(/\*\*|__/g, "");

	if (mode === "tech" && /[“”‘’]/.test(prose)) {
		issues.push(
			`L${lineno}: 技术类文章应使用直角引号「」/『』而非弯引号 -> ${JSON.stringify(rawLine.trim().slice(0, 60))}`,
		);
	}

	for (const m of prose.matchAll(CJK_EN_NO_SPACE)) {
		const idx = m.index ?? 0;
		const snippet = prose.slice(
			Math.max(0, idx - 4),
			Math.min(prose.length, idx + m[0].length + 4),
		);
		issues.push(`L${lineno}: 中英文之间缺少空格 -> ${JSON.stringify(snippet)}`);
	}

	for (const m of prose.matchAll(CJK_NUM_NO_SPACE)) {
		const idx = m.index ?? 0;
		const snippet = prose.slice(
			Math.max(0, idx - 4),
			Math.min(prose.length, idx + m[0].length + 4),
		);
		issues.push(
			`L${lineno}: 中文与数字之间缺少空格 -> ${JSON.stringify(snippet)}`,
		);
	}

	for (const m of prose.matchAll(UNIT_PATTERN)) {
		issues.push(
			`L${lineno}: 数字与单位之间缺少空格（或单位缩写过简）-> ${JSON.stringify(m[0])}`,
		);
	}

	for (const m of prose.matchAll(PCT_DEG_SPACE)) {
		issues.push(
			`L${lineno}: 数字与 % 或 ° 之间不应加空格 -> ${JSON.stringify(m[0])}`,
		);
	}

	// 保留 ** / __ 再检查全角标点旁空格，避免误报 CommonMark 必需的 `）** 汉字` / `汉字 **「` 空格
	for (const m of proseWithEmphasis.matchAll(FW_PUNCT_SPACE)) {
		const idx = m.index ?? 0;
		const left = proseWithEmphasis.slice(Math.max(0, idx - 2), idx);
		const right = proseWithEmphasis.slice(
			idx + m[0].length,
			Math.min(proseWithEmphasis.length, idx + m[0].length + 2),
		);
		if (left.includes("|") || right.includes("|")) continue;
		const snippet = proseWithEmphasis.slice(
			Math.max(0, idx - 4),
			Math.min(proseWithEmphasis.length, idx + m[0].length + 4),
		);
		issues.push(
			`L${lineno}: 全角标点旁有多余空格 -> ${JSON.stringify(snippet)}`,
		);
	}

	for (const m of prose.matchAll(REPEAT_PUNCT)) {
		issues.push(`L${lineno}: 不应重复使用标点符号 -> ${JSON.stringify(m[0])}`);
	}

	if (!isFrontmatter) {
		for (const m of prose.matchAll(HALFWIDTH_PUNCT_NEAR_CJK)) {
			const idx = m.index ?? 0;
			const snippet = prose.slice(
				Math.max(0, idx - 4),
				Math.min(prose.length, idx + m[0].length + 4),
			);
			issues.push(
				`L${lineno}: 中文语境疑似误用半角标点 -> ${JSON.stringify(snippet)}`,
			);
		}
	}

	for (const [pattern, expected] of KNOWN_CASE_MISTAKES) {
		for (const m of prose.matchAll(pattern)) {
			issues.push(
				`L${lineno}: 专有名词或缩写建议写作 ${expected} -> ${JSON.stringify(m[0])}`,
			);
		}
	}

	return issues;
}

function checkFile(filePath, mode) {
	const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
	const issues = [];

	let inFrontmatter = false;
	let inFence = false;
	let fenceChar = "";
	let fenceLen = 0;
	let inMathBlock = false;
	let hasCurlyQuotes = false;
	let hasCornerQuotes = false;
	let hasSiUnits = false;
	let hasIecUnits = false;

	for (let i = 0; i < lines.length; i++) {
		const lineno = i + 1;
		const rawLine = lines[i];
		const stripped = rawLine.trim();

		if (lineno === 1 && stripped === "---") {
			inFrontmatter = true;
			continue;
		}
		if (inFrontmatter) {
			if (stripped === "---") {
				inFrontmatter = false;
			} else if (
				stripped.startsWith("title:") ||
				stripped.startsWith("description:")
			) {
				const colonIdx = stripped.indexOf(":");
				const val = stripped
					.slice(colonIdx + 1)
					.trim()
					.replace(/^["']|["']$/g, "");
				issues.push(...checkProseLine(lineno, val, true, mode));
			}
			continue;
		}

		const fenceMatch = stripped.match(/^(`{3,}|~{3,})/);
		if (fenceMatch) {
			const marker = fenceMatch[1][0];
			const len = fenceMatch[1].length;
			if (!inFence) {
				inFence = true;
				fenceChar = marker;
				fenceLen = len;
			} else if (
				marker === fenceChar &&
				len >= fenceLen &&
				stripped.slice(len).trim() === ""
			) {
				inFence = false;
				fenceChar = "";
				fenceLen = 0;
			}
			continue;
		}
		if (inFence) continue;

		if (stripped.startsWith("$$")) {
			if (
				stripped === "$$" ||
				!stripped.endsWith("$$") ||
				stripped.length === 2
			) {
				inMathBlock = !inMathBlock;
			}
			continue;
		}
		if (inMathBlock) continue;

		if (/^>?\s*\[!(?:NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/.test(stripped))
			continue;
		if (stripped.startsWith(":::")) continue;
		if (/^::[a-zA-Z]/.test(stripped)) continue;
		if (/^\|?[\s:-]+\|[\s|:-]*$/.test(stripped)) continue;

		const noCode = rawLine.replace(/`[^`]+`/g, "");
		if (/[“”]/.test(noCode)) hasCurlyQuotes = true;
		if (/[「」]/.test(noCode)) hasCornerQuotes = true;
		if (SI_UNIT_RE.test(noCode)) hasSiUnits = true;
		if (IEC_UNIT_RE.test(noCode)) hasIecUnits = true;

		issues.push(...checkProseLine(lineno, rawLine, false, mode));
	}

	if (mode === "literary" && hasCurlyQuotes && hasCornerQuotes) {
		issues.push(
			"全文: 文学类文本混用了弯引号 “” 和直角引号 「」，请保持全文统一",
		);
	}
	if (hasSiUnits && hasIecUnits) {
		issues.push(
			"全文: 正文同时混用了 GB/MB/KB 与 GiB/MiB/KiB，不构成歧义时建议全文统一为一套",
		);
	}

	return issues;
}

function main() {
	const { mode, changed, help, targets } = parseArgs(process.argv.slice(2));
	if (help) {
		printHelp();
		return 0;
	}

	let files = [];
	if (changed) {
		files = getGitChangedMarkdownFiles();
		if (files.length === 0) {
			console.log("没有检测到变更的 Markdown 文件。");
			return 0;
		}
	} else {
		const rawTargets = targets.length > 0 ? targets : [DEFAULT_DIR];
		for (const t of rawTargets) {
			const resolved = path.resolve(ROOT, t);
			if (!fs.existsSync(resolved)) {
				console.error(`路径不存在：${t}`);
				return 2;
			}
			files.push(...walkMarkdownFiles(resolved));
		}
	}

	let totalIssues = 0;
	for (const file of files) {
		const effectiveMode = detectMode(file, mode);
		const issues = checkFile(file, effectiveMode);
		const rel = path.relative(ROOT, file) || file;
		console.log(
			`=== ${rel} [mode=${effectiveMode}] (${issues.length} issue(s)) ===`,
		);
		for (const item of issues) {
			console.log(`  - ${item}`);
		}
		totalIssues += issues.length;
	}

	return totalIssues > 0 ? 1 : 0;
}

process.exit(main());
