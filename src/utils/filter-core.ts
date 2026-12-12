import {
	type ArchiveKind,
	type ArchiveQuery,
	type FilterableItem,
	matchesArchiveQuery,
	supportsCategory,
} from "./archive-list.ts";

/** Which sidebar the filter belongs to. Mirrors the widgets' `contentType`. */
export type FilterScope = "all" | "posts" | "notes" | "essays" | "fiction";

export type FilterSelection = Required<ArchiveQuery>;

export const ARCHIVE_KINDS: ArchiveKind[] = [
	"post",
	"note",
	"essay",
	"fiction",
];

export function isArchiveKind(value: string): value is ArchiveKind {
	return (ARCHIVE_KINDS as string[]).includes(value);
}

export function emptySelection(): FilterSelection {
	return { tags: [], categories: [], uncategorized: false, kinds: [] };
}

export function isSelectionEmpty(sel: FilterSelection): boolean {
	return (
		sel.tags.length === 0 &&
		sel.categories.length === 0 &&
		!sel.uncategorized &&
		sel.kinds.length === 0
	);
}

export function cloneSelection(sel: FilterSelection): FilterSelection {
	return {
		tags: [...sel.tags],
		categories: [...sel.categories],
		uncategorized: sel.uncategorized,
		kinds: [...sel.kinds],
	};
}

/** Kinds a sidebar scope covers. Empty = everything. */
export function scopeKinds(scope: FilterScope): ArchiveKind[] {
	switch (scope) {
		case "posts":
			return ["post"];
		case "notes":
			return ["note"];
		case "essays":
			return ["essay"];
		case "fiction":
			return ["fiction"];
		default:
			return [];
	}
}

/** Page that renders the filtered result for a scope. */
export function scopeBasePath(scope: FilterScope): string {
	if (scope === "essays") return "/essays/";
	if (scope === "fiction") return "/fiction/";
	return "/archive/";
}

export function scopeSupportsCategory(scope: FilterScope): boolean {
	return scope !== "essays" && scope !== "fiction";
}

function uniqueTrimmed(values: string[]): string[] {
	const seen = new Set<string>();
	const out: string[] = [];
	for (const raw of values) {
		const value = raw.trim();
		if (!value || seen.has(value)) continue;
		seen.add(value);
		out.push(value);
	}
	return out;
}

/** Parse `?type=&category=&uncategorized=&tag=` (all optional, repeatable). */
export function parseFilterQuery(search: string): FilterSelection {
	const params = new URLSearchParams(search);
	const uncategorizedRaw = (params.get("uncategorized") ?? "").trim();
	return {
		tags: uniqueTrimmed(params.getAll("tag")),
		categories: uniqueTrimmed(params.getAll("category")),
		uncategorized:
			uncategorizedRaw !== "" &&
			uncategorizedRaw !== "false" &&
			uncategorizedRaw !== "0",
		kinds: uniqueTrimmed(params.getAll("type")).filter(isArchiveKind),
	};
}

/** Returns `?a=b&...` or an empty string. Order: type, category, uncategorized, tag. */
export function buildFilterQuery(sel: FilterSelection): string {
	const parts: string[] = [];
	const push = (key: string, value: string) =>
		parts.push(`${key}=${encodeURIComponent(value)}`);

	for (const kind of sel.kinds) push("type", kind);
	for (const category of sel.categories) push("category", category);
	if (sel.uncategorized) push("uncategorized", "true");
	for (const tag of sel.tags) push("tag", tag);

	return parts.length > 0 ? `?${parts.join("&")}` : "";
}

/**
 * Path + query for the page that shows a scope's result (without site base).
 * posts/notes/all go to /archive/ (posts/notes get an implicit `type`);
 * essays/fiction keep their own in-place filter and ignore categories.
 */
export function buildFilterHref(
	scope: FilterScope,
	sel: FilterSelection,
): string {
	const base = scopeBasePath(scope);
	if (base !== "/archive/") {
		return `${base}${buildFilterQuery({ ...emptySelection(), tags: sel.tags })}`;
	}
	const kinds = sel.kinds.length > 0 ? sel.kinds : scopeKinds(scope);
	return `${base}${buildFilterQuery({ ...sel, kinds })}`;
}

function toggleInList(list: string[], value: string): string[] {
	return list.includes(value)
		? list.filter((v) => v !== value)
		: [...list, value];
}

export function withToggledTag(
	sel: FilterSelection,
	tag: string,
): FilterSelection {
	return { ...cloneSelection(sel), tags: toggleInList(sel.tags, tag) };
}

export function withToggledCategory(
	sel: FilterSelection,
	category: string,
): FilterSelection {
	return {
		...cloneSelection(sel),
		categories: toggleInList(sel.categories, category),
	};
}

export function withToggledUncategorized(
	sel: FilterSelection,
): FilterSelection {
	return { ...cloneSelection(sel), uncategorized: !sel.uncategorized };
}

export function withoutKind(
	sel: FilterSelection,
	kind: ArchiveKind,
): FilterSelection {
	return {
		...cloneSelection(sel),
		kinds: sel.kinds.filter((k) => k !== kind),
	};
}

export type FilterFacets = {
	/** Items matching the whole selection. */
	total: number;
	/** Marginal count per tag: results if this tag were (also) selected. */
	tags: Map<string, number>;
	/** Count per category (ignoring the category selection itself). `""` = uncategorized. */
	categories: Map<string, number>;
	/** Stable display order, by unfiltered count (desc) then name. */
	tagOrder: string[];
	categoryOrder: string[];
	/** Unfiltered totals inside the scope, used for ordering and chip badges. */
	baseTags: Map<string, number>;
	baseCategories: Map<string, number>;
};

const collatorEn = new Intl.Collator("en", { sensitivity: "base" });
const collatorZh = new Intl.Collator("zh-CN", { sensitivity: "base" });
const hasChinese = (value: string) => /[\u4E00-\u9FFF]/.test(value);

/** English / non-CJK first, then Chinese; same rule as the sidebar tag list. */
export function compareNames(a: string, b: string): number {
	const aZh = hasChinese(a);
	const bZh = hasChinese(b);
	if (aZh !== bZh) return aZh ? 1 : -1;
	return aZh ? collatorZh.compare(a, b) : collatorEn.compare(a, b);
}

function countTags(items: FilterableItem[]): Map<string, number> {
	const counts = new Map<string, number>();
	for (const item of items) {
		for (const tag of item.tags ?? []) {
			counts.set(tag, (counts.get(tag) ?? 0) + 1);
		}
	}
	return counts;
}

function countCategories(items: FilterableItem[]): Map<string, number> {
	const counts = new Map<string, number>();
	for (const item of items) {
		if (!supportsCategory(item.kind)) continue;
		const key = item.category ? String(item.category).trim() : "";
		counts.set(key, (counts.get(key) ?? 0) + 1);
	}
	return counts;
}

function orderByCount(counts: Map<string, number>): string[] {
	return [...counts.keys()].sort(
		(a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0) || compareNames(a, b),
	);
}

/** Faceted counts for a selection inside a scope. */
export function computeFacets(
	items: FilterableItem[],
	sel: FilterSelection,
	scope: FilterScope,
): FilterFacets {
	const kinds = sel.kinds.length > 0 ? sel.kinds : scopeKinds(scope);
	const query: FilterSelection = { ...cloneSelection(sel), kinds };
	const unfiltered: FilterSelection = { ...emptySelection(), kinds };

	const inScope = items.filter((item) => matchesArchiveQuery(item, unfiltered));
	const baseTags = countTags(inScope);
	const baseCategories = countCategories(inScope);

	const result = items.filter((item) => matchesArchiveQuery(item, query));
	const categoryPool = items.filter((item) =>
		matchesArchiveQuery(item, query, "categories"),
	);

	return {
		total: result.length,
		tags: countTags(result),
		categories: countCategories(categoryPool),
		tagOrder: orderByCount(baseTags),
		categoryOrder: orderByCount(baseCategories),
		baseTags,
		baseCategories,
	};
}
