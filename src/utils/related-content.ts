export type RelatedContentKind = "posts" | "notes";

export interface RelatedCandidate {
	kind: RelatedContentKind;
	slug: string;
	url: string;
	title: string;
	published: Date;
	category?: string | null;
	tags?: string[];
	image?: string;
	basePath?: string;
	series?: string;
	seriesOrder?: number;
}

export interface RelatedResultItem extends RelatedCandidate {
	matchedTags: string[];
	sameCategory: boolean;
	score: number;
	isCurrent?: boolean;
}

export interface RelatedContentResult {
	mode: "series" | "related";
	seriesName?: string;
	items: RelatedResultItem[];
}

function normalizeText(value?: string | null): string {
	return (value ?? "").trim().toLowerCase();
}

export function buildRelatedContent(
	current: RelatedCandidate,
	candidates: RelatedCandidate[],
	limit = 4,
): RelatedContentResult {
	const currentKey = `${current.kind}:${current.slug}`;
	const seriesName = (current.series ?? "").trim();

	// 1. 若声明了 series 且同专题有至少 2 篇，优先以有序专题列表展示
	if (seriesName) {
		const normalizedSeries = normalizeText(seriesName);
		const seriesItems = candidates
			.filter((item) => normalizeText(item.series) === normalizedSeries)
			.sort((a, b) => {
				const orderA = a.seriesOrder ?? Number.POSITIVE_INFINITY;
				const orderB = b.seriesOrder ?? Number.POSITIVE_INFINITY;
				if (orderA !== orderB) return orderA - orderB;
				const timeDiff = a.published.getTime() - b.published.getTime();
				if (timeDiff !== 0) return timeDiff;
				return a.slug.localeCompare(b.slug);
			});

		if (seriesItems.length >= 2) {
			return {
				mode: "series",
				seriesName,
				items: seriesItems.map((item) => ({
					...item,
					matchedTags: [],
					sameCategory: true,
					score: 0,
					isCurrent: `${item.kind}:${item.slug}` === currentKey,
				})),
			};
		}
	}

	// 2. 否则按「共同标签 + 同分类 + 同板块 + 时间接近度」计算相关推荐
	const currentCategory = normalizeText(current.category);
	const currentTagMap = new Map<string, string>();
	for (const tag of current.tags ?? []) {
		const norm = normalizeText(tag);
		if (norm && !currentTagMap.has(norm)) {
			currentTagMap.set(norm, tag.trim());
		}
	}

	const currentTime = current.published.getTime();
	const twoYearsMs = 1000 * 60 * 60 * 24 * 365 * 2;
	const scored: RelatedResultItem[] = [];

	for (const candidate of candidates) {
		if (`${candidate.kind}:${candidate.slug}` === currentKey) continue;

		const matchedTags: string[] = [];
		const seen = new Set<string>();
		for (const tag of candidate.tags ?? []) {
			const norm = normalizeText(tag);
			if (norm && currentTagMap.has(norm) && !seen.has(norm)) {
				seen.add(norm);
				matchedTags.push(tag.trim());
			}
		}

		const candidateCategory = normalizeText(candidate.category);
		const sameCategory =
			currentCategory.length > 0 && currentCategory === candidateCategory;

		// 至少命中共同标签或相同分类才推荐，避免硬凑无关内容
		if (matchedTags.length === 0 && !sameCategory) continue;

		let score = matchedTags.length * 3 + (sameCategory ? 2 : 0);
		if (candidate.kind === current.kind) {
			score += 0.5;
		}
		const ageDelta = Math.abs(currentTime - candidate.published.getTime());
		score += Math.max(0, 1 - ageDelta / twoYearsMs) * 0.4;

		scored.push({
			...candidate,
			matchedTags,
			sameCategory,
			score,
		});
	}

	scored.sort((a, b) => {
		if (b.score !== a.score) return b.score - a.score;
		const timeDiff = b.published.getTime() - a.published.getTime();
		if (timeDiff !== 0) return timeDiff;
		return a.slug.localeCompare(b.slug);
	});

	return {
		mode: "related",
		items: scored.slice(0, Math.max(0, limit)),
	};
}
