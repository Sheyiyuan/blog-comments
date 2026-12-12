export type ArchiveKind = "post" | "note" | "essay" | "fiction";

export type ArchiveListItem = {
	slug: string;
	url: string;
	kind: ArchiveKind;
	data: {
		title: string;
		tags: string[];
		category?: string | null;
		published: Date | string;
		pin?: number;
	};
};

export type ArchiveQuery = {
	tags: string[];
	categories: string[];
	uncategorized: boolean;
	/** Optional kind scope (`type=` in the URL). Empty/undefined = all kinds. */
	kinds?: ArchiveKind[];
};

/** Minimal shape needed to evaluate a filter (works for list items and the filter index). */
export type FilterableItem = {
	kind: ArchiveKind;
	category?: string | null;
	tags?: string[] | null;
};

export type QueryDimension = "tags" | "categories";

/** Essays and fiction do not use the post/note category field. */
export function supportsCategory(kind: ArchiveKind): boolean {
	return kind === "post" || kind === "note";
}

export function sortArchiveItems(items: ArchiveListItem[]): ArchiveListItem[] {
	return [...items].sort((a, b) => {
		const pinA = Number(a.data.pin ?? 0);
		const pinB = Number(b.data.pin ?? 0);
		if (pinA !== pinB) return pinB - pinA;

		const dateA = new Date(a.data.published).getTime();
		const dateB = new Date(b.data.published).getTime();
		if (dateA !== dateB) return dateB - dateA;

		return a.slug.localeCompare(b.slug);
	});
}

/**
 * Semantics:
 * - kinds: item.kind must be one of them
 * - tags: AND, the item must carry every selected tag
 * - categories (+ uncategorized): OR within the dimension
 * - dimensions combine with AND
 *
 * `ignore` skips one dimension, which is what faceted counts need.
 */
export function matchesArchiveQuery(
	item: FilterableItem,
	query: ArchiveQuery,
	ignore?: QueryDimension,
): boolean {
	if (
		query.kinds &&
		query.kinds.length > 0 &&
		!query.kinds.includes(item.kind)
	) {
		return false;
	}

	if (ignore !== "tags" && query.tags.length > 0) {
		const own = item.tags ?? [];
		if (!query.tags.every((tag) => own.includes(tag))) return false;
	}

	if (
		ignore !== "categories" &&
		(query.categories.length > 0 || query.uncategorized)
	) {
		if (!supportsCategory(item.kind)) return false;
		const category = item.category ? String(item.category).trim() : "";
		const hit = category
			? query.categories.includes(category)
			: query.uncategorized;
		if (!hit) return false;
	}

	return true;
}

export function filterArchiveItems(
	items: ArchiveListItem[],
	query: ArchiveQuery,
): ArchiveListItem[] {
	return items.filter((item) =>
		matchesArchiveQuery(
			{
				kind: item.kind,
				category: item.data.category,
				tags: item.data.tags,
			},
			query,
		),
	);
}
