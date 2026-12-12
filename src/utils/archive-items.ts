import { type ArchiveListItem, sortArchiveItems } from "./archive-list.ts";
import {
	getSortedEssays,
	getSortedNotesList,
	getSortedPostsList,
} from "./content-utils.ts";
import { getEssayDisplayTitle, getEssayRouteSlug } from "./essay-utils.ts";
import { getFictionWorks } from "./fiction-utils.ts";
import {
	getEssayUrlByRouteSlug,
	getFictionWorkUrl,
	getNoteUrlBySlug,
	getPostUrlBySlug,
} from "./url-utils.ts";

/** Every listable entry (posts, notes, essays, fiction works), already sorted. */
export async function getArchiveItems(): Promise<ArchiveListItem[]> {
	const [posts, notes, essays, fictionWorks] = await Promise.all([
		getSortedPostsList(),
		getSortedNotesList(),
		getSortedEssays(),
		getFictionWorks(),
	]);

	return sortArchiveItems([
		...posts.map(
			(item): ArchiveListItem => ({
				slug: item.slug,
				url: getPostUrlBySlug(item.slug),
				kind: "post",
				data: {
					title: item.data.title,
					tags: item.data.tags,
					category: item.data.category,
					published: item.data.published,
					pin: item.data.pin,
				},
			}),
		),
		...notes.map(
			(item): ArchiveListItem => ({
				slug: item.slug,
				url: getNoteUrlBySlug(item.slug),
				kind: "note",
				data: {
					title: item.data.title,
					tags: item.data.tags,
					category: item.data.category,
					published: item.data.published,
					pin: item.data.pin,
				},
			}),
		),
		...essays.map(
			(entry): ArchiveListItem => ({
				slug: getEssayRouteSlug(entry),
				url: getEssayUrlByRouteSlug(getEssayRouteSlug(entry)),
				kind: "essay",
				data: {
					title: getEssayDisplayTitle(entry),
					tags: entry.data.tags,
					category: null,
					published: entry.data.published,
					pin: entry.data.pin,
				},
			}),
		),
		...fictionWorks.map(
			(work): ArchiveListItem => ({
				slug: work.slug,
				url: getFictionWorkUrl(work.slug),
				kind: "fiction",
				data: {
					title: work.title,
					tags: work.tags,
					category: null,
					published: work.published,
					pin: 0,
				},
			}),
		),
	]);
}
