import I18nKey from "@i18n/i18nKey";
import { i18n } from "@i18n/translation";
import {
	buildFilterHref,
	emptySelection,
	type FilterScope,
} from "./filter-core.ts";

export function pathsEqual(path1: string, path2: string) {
	const normalizedPath1 = path1.replace(/^\/|\/$/g, "").toLowerCase();
	const normalizedPath2 = path2.replace(/^\/|\/$/g, "").toLowerCase();
	return normalizedPath1 === normalizedPath2;
}

function joinUrl(...parts: string[]): string {
	const joined = parts.join("/");
	return joined.replace(/\/+/g, "/");
}

export function getPostUrlBySlug(slug: string): string {
	return url(`/posts/${slug}/`);
}

export function getNoteUrlBySlug(slug: string): string {
	return url(`/notes/${slug}/`);
}

export function getEssayUrlByRouteSlug(routeSlug: string): string {
	return url(`/essays/${routeSlug}/`);
}

export function getFictionWorkUrl(slug: string): string {
	return url(`/fiction/${slug}/`);
}

export function getFictionChapterUrl(
	workSlug: string,
	chapterSlug: string,
): string {
	return url(`/fiction/${workSlug}/${chapterSlug}/`);
}

export function getTagUrl(tag: string, basePath = "/archive/"): string {
	if (!tag) return url(basePath);
	return url(
		buildFilterHref(scopeForBasePath(basePath), {
			...emptySelection(),
			tags: [tag.trim()],
		}),
	);
}

export function getCategoryUrl(
	category: string | null,
	basePath = "/archive/",
): string {
	const scope = scopeForBasePath(basePath);
	if (
		!category ||
		category.trim() === "" ||
		category.trim().toLowerCase() === i18n(I18nKey.uncategorized).toLowerCase()
	)
		return url(
			buildFilterHref(scope, { ...emptySelection(), uncategorized: true }),
		);
	return url(
		buildFilterHref(scope, {
			...emptySelection(),
			categories: [category.trim()],
		}),
	);
}

/**
 * Filter links used to point at each section's own list page. Notes and
 * passage lists are static paginated pages that cannot filter, so notes now
 * resolve to the archive with a `type` scope instead.
 */
function scopeForBasePath(basePath: string): FilterScope {
	const normalized = basePath.replace(/\/+$/, "");
	if (normalized === "/notes") return "notes";
	if (normalized === "/essays") return "essays";
	if (normalized === "/fiction") return "fiction";
	return "all";
}

export function getDir(path: string): string {
	const lastSlashIndex = path.lastIndexOf("/");
	if (lastSlashIndex < 0) {
		return "/";
	}
	return path.substring(0, lastSlashIndex + 1);
}

export function url(path: string) {
	return joinUrl("", import.meta.env.BASE_URL, path);
}

export function isActiveLink(
	linkUrl: string,
	currentPath: string,
	external?: boolean,
): boolean {
	if (external) return false;

	const resolvedLink = url(linkUrl);
	const normalizedLink = resolvedLink.replace(/\/$/, "");
	const normalizedCurrent = currentPath.replace(/\/$/, "");

	if (linkUrl === "/") {
		return normalizedLink === normalizedCurrent;
	}

	return normalizedCurrent.startsWith(normalizedLink);
}
