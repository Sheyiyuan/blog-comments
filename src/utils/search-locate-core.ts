export interface TextMatchRange {
	start: number;
	end: number;
	term: string;
}

export interface PendingSearchLocate {
	pathname: string;
	hash?: string;
	query: string;
	snippet?: string;
	ts: number;
}

export function normalizePathname(pathname: string): string {
	let decoded = pathname;
	try {
		decoded = decodeURI(pathname);
	} catch {
		decoded = pathname;
	}
	if (!decoded.startsWith("/")) decoded = `/${decoded}`;
	return decoded.length > 1 && decoded.endsWith("/")
		? decoded.slice(0, -1)
		: decoded;
}

/**
 * Strip HTML tags (like `<mark>`) and ellipsis from Pagefind excerpts so the
 * plain phrase can be used to disambiguate which occurrence inside a long
 * article/section the user clicked on.
 */
export function extractPlainSnippet(excerptHtml: string): string {
	return excerptHtml
		.replace(/<[^>]+>/g, " ")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&amp;/g, "&")
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'")
		.replace(/[\u2026…]+/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

/**
 * Extract highlighted `<mark>` phrases from a Pagefind excerpt in order.
 * These are the exact substrings Pagefind matched in the document (often more
 * precise than the raw user query when Pagefind performs CJK segmentation or
 * stemming).
 */
export function extractMarkedPhrases(excerptHtml: string): string[] {
	const phrases: string[] = [];
	const seen = new Set<string>();
	const regex = /<mark[^>]*>([\s\S]*?)<\/mark>/gi;
	for (const match of excerptHtml.matchAll(regex)) {
		const text = extractPlainSnippet(match[1] ?? "");
		const key = text.toLowerCase();
		if (text && !seen.has(key)) {
			seen.add(key);
			phrases.push(text);
		}
	}
	return phrases;
}

/**
 * Build ordered search terms from the user's raw query and optional marked
 * phrases extracted from Pagefind's excerpt.
 */
export function buildSearchTerms(
	query: string,
	markedPhrases: string[] = [],
): string[] {
	const cleaned = query.trim().replace(/\s+/g, " ");
	const terms: string[] = [];
	const seen = new Set<string>();

	const push = (raw: string) => {
		const t = raw.trim();
		if (!t) return;
		const key = t.toLowerCase();
		if (seen.has(key)) return;
		seen.add(key);
		terms.push(t);
	};

	if (cleaned) {
		push(cleaned);
		const parts = cleaned.split(/\s+/).filter(Boolean);
		if (parts.length > 1) {
			for (const part of parts) {
				// Avoid noisy 1-char ASCII tokens when multi-word query is used,
				// but keep 1-char CJK characters.
				if (part.length === 1 && part.charCodeAt(0) <= 0x7f) continue;
				push(part);
			}
		}
	}

	for (const phrase of markedPhrases) {
		if (
			phrase.length === 1 &&
			phrase.charCodeAt(0) <= 0x7f &&
			terms.length > 0
		) {
			continue;
		}
		push(phrase);
	}

	return terms;
}

/**
 * Find non-overlapping case-insensitive occurrences of search terms inside
 * `text`. If the full query (first term) matches at least once, prefer full
 * query matches unless `includeSubTerms` is explicitly requested; otherwise
 * fall back to all sub-terms sorted by length descending.
 */
export function findTextMatches(
	text: string,
	terms: string[],
	maxMatches = 200,
): TextMatchRange[] {
	if (!text || terms.length === 0) return [];
	const lower = text.toLowerCase();

	const findForList = (list: string[]): TextMatchRange[] => {
		const rawMatches: TextMatchRange[] = [];
		const ordered = [...list].sort((a, b) => b.length - a.length);
		for (const term of ordered) {
			const needle = term.toLowerCase();
			if (!needle) continue;
			let pos = 0;
			while (pos <= lower.length - needle.length) {
				const idx = lower.indexOf(needle, pos);
				if (idx === -1) break;
				rawMatches.push({
					start: idx,
					end: idx + needle.length,
					term,
				});
				pos = idx + needle.length;
				if (rawMatches.length >= maxMatches * 2) break;
			}
		}

		rawMatches.sort((a, b) => a.start - b.start || b.end - a.end);
		const merged: TextMatchRange[] = [];
		let lastEnd = -1;
		for (const m of rawMatches) {
			if (m.start < lastEnd) continue;
			merged.push(m);
			lastEnd = m.end;
			if (merged.length >= maxMatches) break;
		}
		return merged;
	};

	const primary = findForList([terms[0]]);
	if (primary.length > 0 || terms.length === 1) {
		return primary;
	}
	return findForList(terms.slice(1));
}

/**
 * Pick the best match index to focus first, preferring:
 * 1. Matches inside the target section (when a `#heading` anchor was clicked)
 * 2. Matches whose surrounding context overlaps most with the clicked snippet
 * 3. Earlier matches on tie
 */
export function pickBestMatchIndex(options: {
	text: string;
	matches: TextMatchRange[];
	snippet?: string;
	inSectionFlags?: boolean[];
}): number {
	const { text, matches, snippet = "", inSectionFlags = [] } = options;
	if (matches.length === 0) return -1;

	const normalizedSnippet = snippet.trim().toLowerCase().replace(/\s+/g, " ");
	const snippetTokens = normalizedSnippet
		.split(/[\s,.;:!?，。；：！？、()（）「」【】"']+/)
		.filter((token) => token.length >= 2);

	const hasSectionHit = inSectionFlags.some(Boolean);
	let bestIdx = 0;
	let bestScore = -1;

	for (let i = 0; i < matches.length; i++) {
		const inSection = Boolean(inSectionFlags[i]);
		if (hasSectionHit && !inSection) continue;

		let score = inSection ? 1000 : 0;
		if (normalizedSnippet) {
			const m = matches[i];
			const tightStart = Math.max(0, m.start - 24);
			const tightEnd = Math.min(text.length, m.end + 24);
			const tightContext = text
				.slice(tightStart, tightEnd)
				.toLowerCase()
				.replace(/\s+/g, " ");

			const wideStart = Math.max(0, m.start - 72);
			const wideEnd = Math.min(text.length, m.end + 72);
			const wideContext = text
				.slice(wideStart, wideEnd)
				.toLowerCase()
				.replace(/\s+/g, " ");

			// Check if the exact surrounding phrase aligns right around this match
			const matchedLower = text.slice(m.start, m.end).toLowerCase();
			const snippetHitPos = normalizedSnippet.indexOf(matchedLower);
			if (snippetHitPos !== -1) {
				const beforeExpected = normalizedSnippet
					.slice(Math.max(0, snippetHitPos - 14), snippetHitPos)
					.trim();
				const afterExpected = normalizedSnippet
					.slice(
						snippetHitPos + matchedLower.length,
						snippetHitPos + matchedLower.length + 14,
					)
					.trim();
				const beforeActual = text
					.slice(Math.max(0, m.start - 20), m.start)
					.toLowerCase()
					.replace(/\s+/g, " ");
				const afterActual = text
					.slice(m.end, Math.min(text.length, m.end + 20))
					.toLowerCase()
					.replace(/\s+/g, " ");

				if (
					beforeExpected.length >= 2 &&
					beforeActual.includes(beforeExpected)
				) {
					score += 400;
				}
				if (afterExpected.length >= 2 && afterActual.includes(afterExpected)) {
					score += 400;
				}
			}

			for (const token of snippetTokens) {
				if (tightContext.includes(token)) {
					score += Math.min(30, token.length * 4);
				} else if (wideContext.includes(token)) {
					score += Math.min(10, token.length * 2);
				}
			}
		}

		if (score > bestScore) {
			bestScore = score;
			bestIdx = i;
		}
	}

	return bestIdx;
}

export type ContentKind = "posts" | "notes" | "essays" | "fiction" | "page";

export function detectContentKind(urlPath: string): ContentKind {
	const normalized = normalizePathname(urlPath);
	if (normalized.startsWith("/posts/")) return "posts";
	if (normalized.startsWith("/notes/")) return "notes";
	if (normalized.startsWith("/essays/")) return "essays";
	if (normalized.startsWith("/fiction/")) return "fiction";
	return "page";
}

export function getContentKindLabel(kind: ContentKind): string {
	switch (kind) {
		case "posts":
			return "文章";
		case "notes":
			return "笔记";
		case "essays":
			return "随笔";
		case "fiction":
			return "小说";
		default:
			return "页面";
	}
}

export function escapeHtml(raw: string): string {
	return raw
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

/**
 * Build a safe HTML excerpt around a match inside `text`, escaping all source
 * characters before wrapping the matched slice in `<mark>...</mark>`.
 */
export function buildHighlightedSnippet(
	text: string,
	match: Pick<TextMatchRange, "start" | "end">,
	radius = 36,
): string {
	const rawStart = Math.max(0, match.start - radius);
	const rawEnd = Math.min(text.length, match.end + radius);

	const before = text.slice(rawStart, match.start).replace(/\s+/g, " ");
	const hit = text.slice(match.start, match.end).replace(/\s+/g, " ");
	const after = text.slice(match.end, rawEnd).replace(/\s+/g, " ");

	const prefix = rawStart > 0 ? "…" : "";
	const suffix = rawEnd < text.length ? "…" : "";

	return `${prefix}${escapeHtml(before)}<mark>${escapeHtml(hit)}</mark>${escapeHtml(after)}${suffix}`;
}
