import { getCollection } from "astro:content";
import getReadingTime from "reading-time";
import { getFictionWorks } from "./fiction-utils";

export interface SiteStatsData {
	postsCount: number;
	notesCount: number;
	essaysCount: number;
	fictionCount: number;
	totalWords: number;
}

export function countMarkdownWords(body: string): number {
	const plain = body
		.replace(/```[\s\S]*?```/g, " ")
		.replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
		.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
		.replace(/^\s{0,3}#{1,6}\s*/gm, "")
		.replace(/[>*_`~]/g, " ");
	return Math.max(0, Math.round(getReadingTime(plain).words));
}

export function formatTotalWords(words: number): string {
	if (words >= 10000) {
		return `${(words / 10000).toFixed(1)} 万字`;
	}
	return `${new Intl.NumberFormat("en-US").format(words)} 字`;
}

let cachedProdStatsPromise: Promise<SiteStatsData> | null = null;

async function computeSiteStats(): Promise<SiteStatsData> {
	const [posts, notes, essays, fictionWorks] = await Promise.all([
		getCollection("posts", ({ data }) =>
			import.meta.env.PROD ? data.draft !== true : true,
		),
		getCollection("notes", ({ data }) =>
			import.meta.env.PROD ? data.draft !== true : true,
		),
		getCollection("essays", ({ data }) =>
			import.meta.env.PROD ? data.draft !== true : true,
		),
		getFictionWorks(),
	]);

	const postsWords = posts.reduce(
		(sum, item) => sum + countMarkdownWords(item.body ?? ""),
		0,
	);
	const notesWords = notes.reduce(
		(sum, item) => sum + countMarkdownWords(item.body ?? ""),
		0,
	);
	const essaysWords = essays.reduce(
		(sum, item) => sum + countMarkdownWords(item.body ?? ""),
		0,
	);
	const fictionWords = fictionWorks.reduce((sum, work) => sum + work.words, 0);

	return {
		postsCount: posts.length,
		notesCount: notes.length,
		essaysCount: essays.length,
		fictionCount: fictionWorks.length,
		totalWords: postsWords + notesWords + essaysWords + fictionWords,
	};
}

export function getSiteStats(): Promise<SiteStatsData> {
	if (import.meta.env.PROD) {
		if (!cachedProdStatsPromise) {
			cachedProdStatsPromise = computeSiteStats();
		}
		return cachedProdStatsPromise;
	}
	return computeSiteStats();
}
