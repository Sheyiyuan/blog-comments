import type { APIRoute } from "astro";
import { getArchiveItems } from "../utils/archive-items";

/**
 * Compact index of what the filter panel needs for faceted counts:
 * kind + category + tags only. Fetched lazily the first time the panel opens.
 */
export const GET: APIRoute = async () => {
	const items = await getArchiveItems();
	const body = items.map((item) => ({
		kind: item.kind,
		category: item.data.category ?? "",
		tags: item.data.tags ?? [],
	}));
	return new Response(JSON.stringify(body), {
		headers: { "Content-Type": "application/json; charset=utf-8" },
	});
};
