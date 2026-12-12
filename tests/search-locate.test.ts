import assert from "node:assert/strict";
import test from "node:test";
import {
	buildHighlightedSnippet,
	buildSearchTerms,
	detectContentKind,
	extractMarkedPhrases,
	extractPlainSnippet,
	findTextMatches,
	getContentKindLabel,
	normalizePathname,
	pickBestMatchIndex,
} from "../src/utils/search-locate-core.ts";

test("extractPlainSnippet and extractMarkedPhrases parse Pagefind HTML excerpts", () => {
	const html =
		"…如果你的系统是 <mark>Btrfs</mark> + <mark>Snapper</mark>（定时快照），不要落回 &lt;root&gt;…";
	assert.deepEqual(extractMarkedPhrases(html), ["Btrfs", "Snapper"]);
	assert.equal(
		extractPlainSnippet(html),
		"如果你的系统是 Btrfs + Snapper （定时快照），不要落回 <root>",
	);
});

test("buildSearchTerms handles Chinese, English, multi-word, and marked phrases", () => {
	assert.deepEqual(buildSearchTerms("  earlyoom  ", ["earlyoom"]), [
		"earlyoom",
	]);
	assert.deepEqual(buildSearchTerms("Arch Linux OOM", ["OOM"]), [
		"Arch Linux OOM",
		"Arch",
		"Linux",
		"OOM",
	]);
	// Drops 1-char ASCII noise when multi-word, keeps 1-char CJK
	assert.deepEqual(buildSearchTerms("a 内存 b"), ["a 内存 b", "内存"]);
});

test("findTextMatches prefers exact full query and falls back to sub-terms", () => {
	const text =
		"Part 1: Arch Linux 的内存治理，后面又提到了 earlyoom 和 MemoryLow。";
	const exact = findTextMatches(text, buildSearchTerms("earlyoom"));
	assert.equal(exact.length, 1);
	assert.equal(text.slice(exact[0].start, exact[0].end), "earlyoom");

	// Multi-word query not contiguous -> falls back to sub-terms
	const multi = findTextMatches(text, buildSearchTerms("Arch MemoryLow"));
	assert.equal(multi.length, 2);
	assert.equal(text.slice(multi[0].start, multi[0].end), "Arch");
	assert.equal(text.slice(multi[1].start, multi[1].end), "MemoryLow");
});

test("pickBestMatchIndex prioritizes target section and matching snippet", () => {
	const text = [
		"前言里顺口提了一句 earlyoom。",
		"Part 2 讲的是 zram 配置。",
		"Part 3 详细介绍 earlyoom 如何保护 Wayland 桌面不被内核误杀。",
		"Part 4 总结里又回顾了 earlyoom 的效果。",
	].join("\n");
	const matches = findTextMatches(text, ["earlyoom"]);
	assert.equal(matches.length, 3);

	// When section flag points to the 2nd occurrence (Part 3), pick index 1
	assert.equal(
		pickBestMatchIndex({
			text,
			matches,
			inSectionFlags: [false, true, false],
		}),
		1,
	);

	// Even without a section hash, snippet disambiguates to the right paragraph
	assert.equal(
		pickBestMatchIndex({
			text,
			matches,
			snippet: "详细介绍 earlyoom 如何保护 Wayland 桌面",
		}),
		1,
	);
});

test("detectContentKind and normalizePathname classify site routes cleanly", () => {
	assert.equal(normalizePathname("/posts/foo/"), "/posts/foo");
	assert.equal(detectContentKind("/posts/arch-linux-kvm/#kvm"), "posts");
	assert.equal(detectContentKind("/notes/css-box-model/"), "notes");
	assert.equal(detectContentKind("/essays/2026-02-01/"), "essays");
	assert.equal(detectContentKind("/fiction/unexpected-meeting/"), "fiction");
	assert.equal(detectContentKind("/about/"), "page");
	assert.equal(getContentKindLabel("fiction"), "小说");
});

test("buildHighlightedSnippet escapes HTML and wraps the exact match", () => {
	const text = "使用 <script>alert(1)</script> 和 MemoryLow=1G 来保护桌面进程";
	const matches = findTextMatches(text, ["MemoryLow"]);
	assert.equal(matches.length, 1);
	const snippet = buildHighlightedSnippet(text, matches[0], 20);
	assert.equal(snippet.includes("<script>"), false);
	assert.equal(snippet.includes("&lt;/script&gt;"), true);
	assert.equal(snippet.includes("<mark>MemoryLow</mark>"), true);
});
