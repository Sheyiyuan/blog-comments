import assert from "node:assert/strict";
import test from "node:test";
import { matchesArchiveQuery } from "../src/utils/archive-list.ts";
import {
	buildFilterHref,
	buildFilterQuery,
	computeFacets,
	emptySelection,
	isSelectionEmpty,
	parseFilterQuery,
	withoutKind,
	withToggledCategory,
	withToggledTag,
	withToggledUncategorized,
} from "../src/utils/filter-core.ts";

const items = [
	{ kind: "post", category: "技术分享", tags: ["Linux", "KVM", "Arch Linux"] },
	{ kind: "post", category: "技术分享", tags: ["Linux", "Debian"] },
	{ kind: "post", category: "杂谈", tags: ["成长"] },
	{ kind: "note", category: "", tags: ["CSS", "前端开发"] },
	{ kind: "note", category: "学习", tags: ["CSS"] },
	{ kind: "essay", category: null, tags: ["随笔", "成长"] },
	{ kind: "fiction", category: null, tags: ["叶洛华"] },
] as const;

const list = items as unknown as Parameters<typeof computeFacets>[0];

test("parse/build query round-trips Chinese, spaces and repeated params", () => {
	const sel = parseFilterQuery(
		"?type=note&category=%E6%8A%80%E6%9C%AF%E5%88%86%E4%BA%AB&tag=Arch%20Linux&tag=KVM&tag=KVM&uncategorized=true&type=bogus",
	);
	assert.deepEqual(sel.kinds, ["note"]);
	assert.deepEqual(sel.categories, ["技术分享"]);
	assert.deepEqual(sel.tags, ["Arch Linux", "KVM"]);
	assert.equal(sel.uncategorized, true);
	assert.equal(
		buildFilterQuery(sel),
		"?type=note&category=%E6%8A%80%E6%9C%AF%E5%88%86%E4%BA%AB&uncategorized=true&tag=Arch%20Linux&tag=KVM",
	);
	assert.equal(buildFilterQuery(emptySelection()), "");
	assert.equal(parseFilterQuery("?uncategorized=false").uncategorized, false);
	assert.equal(isSelectionEmpty(parseFilterQuery("")), true);
});

test("tags combine with AND, categories with OR, dimensions with AND", () => {
	const both = { ...emptySelection(), tags: ["Linux", "KVM"] };
	assert.deepEqual(
		list.filter((i) => matchesArchiveQuery(i, both)).map((i) => i.tags),
		[["Linux", "KVM", "Arch Linux"]],
	);

	const cats = { ...emptySelection(), categories: ["技术分享", "杂谈"] };
	assert.equal(list.filter((i) => matchesArchiveQuery(i, cats)).length, 3);

	const catsPlusUncategorized = { ...cats, uncategorized: true };
	// uncategorized joins the category OR set; essays/fiction never match categories
	assert.equal(
		list.filter((i) => matchesArchiveQuery(i, catsPlusUncategorized)).length,
		4,
	);

	const crossed = {
		...emptySelection(),
		categories: ["技术分享"],
		tags: ["Debian"],
	};
	assert.equal(list.filter((i) => matchesArchiveQuery(i, crossed)).length, 1);

	const kindScoped = { ...emptySelection(), kinds: ["note"] as const };
	assert.equal(
		list.filter((i) =>
			matchesArchiveQuery(i, { ...kindScoped, kinds: ["note"] }),
		).length,
		2,
	);
});

test("faceted counts narrow tags, widen categories, and respect scope", () => {
	const none = computeFacets(list, emptySelection(), "all");
	assert.equal(none.total, 7);
	assert.equal(none.tags.get("Linux"), 2);
	assert.equal(none.categories.get("技术分享"), 2);
	assert.equal(none.categories.get(""), 1);

	// Choosing Linux narrows the remaining tag counts to Linux posts only
	const linux = computeFacets(
		list,
		{ ...emptySelection(), tags: ["Linux"] },
		"all",
	);
	assert.equal(linux.total, 2);
	assert.equal(linux.tags.get("KVM"), 1);
	assert.equal(linux.tags.get("CSS") ?? 0, 0);
	assert.equal(linux.tags.get("Linux"), 2);

	// Category counts ignore the category dimension itself, so siblings stay selectable
	const tech = computeFacets(
		list,
		{ ...emptySelection(), categories: ["技术分享"] },
		"all",
	);
	assert.equal(tech.total, 2);
	assert.equal(tech.categories.get("杂谈"), 1);

	// Scope limits the universe
	const notes = computeFacets(list, emptySelection(), "notes");
	assert.equal(notes.total, 2);
	assert.equal(notes.tags.get("CSS"), 2);
	assert.equal(notes.tags.get("Linux") ?? 0, 0);
	const essays = computeFacets(list, emptySelection(), "essays");
	assert.deepEqual(essays.tagOrder.sort(), ["成长", "随笔"].sort());
});

test("tag order is stable: count desc, then English before Chinese", () => {
	const facets = computeFacets(list, emptySelection(), "all");
	const order = facets.tagOrder;
	// CSS(2) / Linux(2) / 成长(2) tie on count: English first, Chinese last
	assert.deepEqual(order.slice(0, 3), ["CSS", "Linux", "成长"]);
	const counts = order.map((t) => facets.baseTags.get(t) ?? 0);
	assert.deepEqual(
		counts,
		[...counts].sort((a, b) => b - a),
	);
});

test("buildFilterHref routes each scope to its result page", () => {
	const tag = { ...emptySelection(), tags: ["Arch Linux"] };
	assert.equal(buildFilterHref("all", tag), "/archive/?tag=Arch%20Linux");
	assert.equal(
		buildFilterHref("notes", tag),
		"/archive/?type=note&tag=Arch%20Linux",
	);
	assert.equal(
		buildFilterHref("posts", { ...tag, categories: ["技术分享"] }),
		"/archive/?type=post&category=%E6%8A%80%E6%9C%AF%E5%88%86%E4%BA%AB&tag=Arch%20Linux",
	);
	// explicit kinds from the URL win over the sidebar scope
	assert.equal(
		buildFilterHref("all", { ...tag, kinds: ["essay"] }),
		"/archive/?type=essay&tag=Arch%20Linux",
	);
	// essays/fiction filter in place and ignore categories/types
	assert.equal(
		buildFilterHref("essays", {
			...tag,
			categories: ["x"],
			kinds: ["note"],
		}),
		"/essays/?tag=Arch%20Linux",
	);
	assert.equal(buildFilterHref("fiction", emptySelection()), "/fiction/");
});

test("toggle helpers are pure", () => {
	const base = emptySelection();
	const a = withToggledTag(base, "Linux");
	assert.deepEqual(base.tags, []);
	assert.deepEqual(a.tags, ["Linux"]);
	assert.deepEqual(withToggledTag(a, "Linux").tags, []);
	assert.deepEqual(withToggledCategory(a, "杂谈").categories, ["杂谈"]);
	assert.equal(withToggledUncategorized(a).uncategorized, true);
	assert.deepEqual(
		withoutKind({ ...base, kinds: ["post", "note"] }, "post").kinds,
		["note"],
	);
});
