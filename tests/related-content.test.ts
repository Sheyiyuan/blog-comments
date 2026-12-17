import assert from "node:assert/strict";
import test from "node:test";
import {
	buildRelatedContent,
	type RelatedCandidate,
} from "../src/utils/related-content.ts";

const sampleCandidates: RelatedCandidate[] = [
	{
		kind: "posts",
		slug: "arch-install",
		url: "/posts/arch-install/",
		title: "Arch Linux 安装指南",
		published: new Date("2025-09-30T08:00:00Z"),
		category: "Linux",
		tags: ["Arch Linux", "Linux", "GNOME"],
		series: "Arch Linux 折腾记",
		seriesOrder: 1,
	},
	{
		kind: "posts",
		slug: "arch-oom",
		url: "/posts/arch-oom/",
		title: "Arch Linux OOM 复盘",
		published: new Date("2026-12-08T09:19:00Z"),
		category: "Linux",
		tags: ["Arch Linux", "Linux", "排错"],
		series: "Arch Linux 折腾记",
		seriesOrder: 2,
	},
	{
		kind: "posts",
		slug: "ai-agent-pi",
		url: "/posts/ai-agent-pi/",
		title: "读 pi 源码理解 AI Agent",
		published: new Date("2026-05-20T09:30:00Z"),
		category: "技术分享",
		tags: ["AI", "Agent", "TypeScript"],
	},
	{
		kind: "posts",
		slug: "ai-bubble",
		url: "/posts/ai-bubble/",
		title: "AI Agent 的真相与泡沫",
		published: new Date("2026-05-24T03:35:00Z"),
		category: "技术分享",
		tags: ["AI", "Agent"],
	},
	{
		kind: "notes",
		slug: "css-selectors",
		url: "/notes/css-selectors/",
		title: "CSS 选择器",
		published: new Date("2025-05-14T02:48:00Z"),
		category: "前端学习笔记",
		tags: ["CSS", "前端"],
	},
	{
		kind: "posts",
		slug: "tuanchat",
		url: "/posts/tuanchat/",
		title: "乱作一团",
		published: new Date("2026-10-27T02:16:00Z"),
		category: "杂谈",
		tags: ["TRPG"],
	},
];

test("series mode returns ordered series items and marks current entry", () => {
	const result = buildRelatedContent(sampleCandidates[1], sampleCandidates, 4);
	assert.equal(result.mode, "series");
	assert.equal(result.seriesName, "Arch Linux 折腾记");
	assert.deepEqual(
		result.items.map((item) => [item.slug, Boolean(item.isCurrent)]),
		[
			["arch-install", false],
			["arch-oom", true],
		],
	);
});

test("related mode ranks by shared tags and category and excludes unrelated posts", () => {
	const result = buildRelatedContent(sampleCandidates[2], sampleCandidates, 4);
	assert.equal(result.mode, "related");
	assert.equal(result.items.length, 1);
	assert.equal(result.items[0].slug, "ai-bubble");
	assert.deepEqual(result.items[0].matchedTags, ["AI", "Agent"]);
	assert.equal(result.items[0].sameCategory, true);
});

test("related mode returns empty list when no tag or category overlaps", () => {
	const result = buildRelatedContent(sampleCandidates[5], sampleCandidates, 4);
	assert.equal(result.mode, "related");
	assert.equal(result.items.length, 0);
});

test("singleton series falls back to related content instead of showing 1-item series", () => {
	const loneSeries: RelatedCandidate = {
		...sampleCandidates[2],
		series: "独立系列",
	};
	const result = buildRelatedContent(
		loneSeries,
		[loneSeries, ...sampleCandidates.slice(3)],
		4,
	);
	assert.equal(result.mode, "related");
	assert.equal(result.items[0]?.slug, "ai-bubble");
});
