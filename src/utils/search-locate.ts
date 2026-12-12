import {
	buildHighlightedSnippet,
	buildSearchTerms,
	extractMarkedPhrases,
	extractPlainSnippet,
	findTextMatches,
	normalizePathname,
	type PendingSearchLocate,
	pickBestMatchIndex,
} from "./search-locate-core";

export interface InPageSearchHit {
	index: number;
	heading: string;
	headingId: string;
	excerpt: string;
}

export interface InPageSearchResult {
	total: number;
	items: InPageSearchHit[];
}

const STORAGE_KEY = "blog_search_locate_pending";
const PENDING_TTL_MS = 30_000;
const BAR_ID = "search-locate-bar";
const SKIP_SELECTOR =
	"script, style, noscript, svg, .katex-mathml, .anchor-icon, [data-pagefind-ignore], #search-locate-bar";
const BLOCK_TAGS = new Set([
	"ADDRESS",
	"ARTICLE",
	"ASIDE",
	"BLOCKQUOTE",
	"DD",
	"DETAILS",
	"DIV",
	"DL",
	"DT",
	"FIGCAPTION",
	"FIGURE",
	"FOOTER",
	"H1",
	"H2",
	"H3",
	"H4",
	"H5",
	"H6",
	"HEADER",
	"HR",
	"LI",
	"MAIN",
	"NAV",
	"OL",
	"P",
	"PRE",
	"SECTION",
	"SUMMARY",
	"TABLE",
	"TBODY",
	"TD",
	"TFOOT",
	"TH",
	"THEAD",
	"TR",
	"UL",
]);

interface TextSegment {
	node: Text;
	start: number;
	end: number;
}

interface ActiveLocateState {
	query: string;
	ranges: Range[];
	marks: HTMLElement[];
	activeIndex: number;
	usedCssHighlights: boolean;
	keyHandler?: (e: KeyboardEvent) => void;
}

let activeState: ActiveLocateState | null = null;

function supportsCssHighlights(): boolean {
	return (
		typeof CSS !== "undefined" &&
		"highlights" in CSS &&
		typeof Highlight !== "undefined"
	);
}

export function queueSearchLocate(
	payload: Omit<PendingSearchLocate, "ts"> & { excerptHtml?: string },
): void {
	const snippet =
		payload.snippet ??
		(payload.excerptHtml ? extractPlainSnippet(payload.excerptHtml) : "");
	const markedPhrases = payload.excerptHtml
		? extractMarkedPhrases(payload.excerptHtml)
		: [];
	const item: PendingSearchLocate & { markedPhrases?: string[] } = {
		pathname: normalizePathname(payload.pathname),
		hash: payload.hash || "",
		query: payload.query.trim(),
		snippet,
		markedPhrases,
		ts: Date.now(),
	};
	(
		window as Window & {
			__searchLocatePending?: PendingSearchLocate & {
				markedPhrases?: string[];
			};
		}
	).__searchLocatePending = item;
	try {
		sessionStorage.setItem(STORAGE_KEY, JSON.stringify(item));
	} catch {
		// Ignore storage quota/privacy mode errors
	}
}

function consumePendingLocate():
	| (PendingSearchLocate & { markedPhrases?: string[] })
	| null {
	const win = window as Window & {
		__searchLocatePending?: PendingSearchLocate & { markedPhrases?: string[] };
	};
	let candidate = win.__searchLocatePending ?? null;
	if (!candidate) {
		try {
			const raw = sessionStorage.getItem(STORAGE_KEY);
			if (raw) candidate = JSON.parse(raw);
		} catch {
			candidate = null;
		}
	}

	const currentPath = normalizePathname(window.location.pathname);

	if (candidate) {
		const isFresh = Date.now() - candidate.ts <= PENDING_TTL_MS;
		const pathMatches = normalizePathname(candidate.pathname) === currentPath;
		if (!isFresh) {
			win.__searchLocatePending = undefined;
			try {
				sessionStorage.removeItem(STORAGE_KEY);
			} catch {}
			candidate = null;
		} else if (pathMatches) {
			win.__searchLocatePending = undefined;
			try {
				sessionStorage.removeItem(STORAGE_KEY);
			} catch {}
			return candidate;
		}
	}

	// Optional shareable query param fallback: ?hl=keyword
	const params = new URLSearchParams(window.location.search);
	const hl = params.get("hl")?.trim();
	if (hl) {
		return {
			pathname: currentPath,
			hash: window.location.hash,
			query: hl,
			snippet: "",
			ts: Date.now(),
		};
	}

	return null;
}

function getSearchRoot(): HTMLElement | null {
	return (
		document.querySelector<HTMLElement>(
			"[data-pagefind-body].markdown-content",
		) ||
		document.querySelector<HTMLElement>(".markdown-content") ||
		document.querySelector<HTMLElement>("[data-pagefind-body]") ||
		document.querySelector<HTMLElement>("main")
	);
}

function getNearestBlock(node: Node, root: HTMLElement): Element | null {
	let cur: Node | null = node.parentNode;
	while (cur && cur !== root) {
		if (cur instanceof Element && BLOCK_TAGS.has(cur.tagName)) {
			return cur;
		}
		cur = cur.parentNode;
	}
	return root;
}

function collectTextIndex(root: HTMLElement): {
	fullText: string;
	segments: TextSegment[];
} {
	const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
		acceptNode(node) {
			if (!node.nodeValue || !node.nodeValue.trim()) {
				return NodeFilter.FILTER_REJECT;
			}
			const parent = node.parentElement;
			if (!parent || parent.closest(SKIP_SELECTOR)) {
				return NodeFilter.FILTER_REJECT;
			}
			return NodeFilter.FILTER_ACCEPT;
		},
	});

	const segments: TextSegment[] = [];
	const parts: string[] = [];
	let offset = 0;
	let lastBlock: Element | null = null;

	let current = walker.nextNode();
	while (current) {
		const textNode = current as Text;
		const block = getNearestBlock(textNode, root);
		if (lastBlock && block !== lastBlock) {
			parts.push("\n");
			offset += 1;
		}
		lastBlock = block;
		const val = textNode.nodeValue ?? "";
		segments.push({ node: textNode, start: offset, end: offset + val.length });
		parts.push(val);
		offset += val.length;
		current = walker.nextNode();
	}

	return { fullText: parts.join(""), segments };
}

function locateSegment(
	segments: TextSegment[],
	index: number,
): { segment: TextSegment; offset: number } | null {
	let lo = 0;
	let hi = segments.length - 1;
	while (lo <= hi) {
		const mid = (lo + hi) >> 1;
		const seg = segments[mid];
		if (index < seg.start) {
			hi = mid - 1;
		} else if (index >= seg.end) {
			lo = mid + 1;
		} else {
			return { segment: seg, offset: index - seg.start };
		}
	}
	return null;
}

function buildRange(
	segments: TextSegment[],
	start: number,
	end: number,
): Range | null {
	const s = locateSegment(segments, start);
	const e = locateSegment(segments, Math.max(start, end - 1));
	if (!s || !e) return null;
	try {
		const range = document.createRange();
		range.setStart(s.segment.node, s.offset);
		range.setEnd(e.segment.node, e.offset + 1);
		return range;
	} catch {
		return null;
	}
}

function resolveTargetHeading(hash?: string): HTMLElement | null {
	const raw = (hash || window.location.hash || "").replace(/^#/, "").trim();
	if (!raw) return null;
	let decoded = raw;
	try {
		decoded = decodeURIComponent(raw);
	} catch {
		decoded = raw;
	}
	return (
		document.getElementById(decoded) || document.getElementById(raw) || null
	);
}

function isRangeInTargetSection(
	range: Range,
	heading: HTMLElement | null,
	root: HTMLElement,
): boolean {
	if (!heading) return false;
	const section = heading.closest("section");
	if (section && root.contains(section) && section !== root) {
		return section.contains(range.startContainer);
	}
	// Fallback when markdown isn't wrapped in <section>: check document order after heading
	const rel = heading.compareDocumentPosition(range.startContainer);
	return Boolean(rel & Node.DOCUMENT_POSITION_FOLLOWING);
}

function expandCollapsedAncestors(node: Node): void {
	let cur: Node | null = node;
	while (cur) {
		if (cur instanceof HTMLDetailsElement && !cur.open) {
			cur.open = true;
		}
		cur = cur.parentNode;
	}
}

function scrollToRect(rect: DOMRect): void {
	if (rect.width === 0 && rect.height === 0) return;
	const viewportOffset = Math.max(128, Math.round(window.innerHeight * 0.28));
	const targetY = Math.max(0, window.scrollY + rect.top - viewportOffset);
	window.scrollTo({
		top: targetY,
		behavior: "smooth",
	});
}

function flashElement(el: HTMLElement): void {
	el.classList.remove("search-locate-heading-flash");
	void el.offsetWidth;
	el.classList.add("search-locate-heading-flash");
	window.setTimeout(() => {
		el.classList.remove("search-locate-heading-flash");
	}, 1800);
}

function applyFallbackMarks(ranges: Range[]): HTMLElement[] {
	const marks: HTMLElement[] = [];
	// Wrap from end to start so earlier offsets remain valid
	for (let i = ranges.length - 1; i >= 0; i--) {
		const range = ranges[i];
		if (range.startContainer !== range.endContainer) continue;
		if (!(range.startContainer instanceof Text)) continue;
		try {
			const mark = document.createElement("mark");
			mark.className = "search-locate-mark";
			mark.dataset.searchLocateHit = "true";
			range.surroundContents(mark);
			marks.unshift(mark);
		} catch {
			// Skip ranges that cannot be cleanly wrapped
		}
	}
	return marks;
}

function unwrapFallbackMarks(marks: HTMLElement[]): void {
	for (const mark of marks) {
		const parent = mark.parentNode;
		if (!parent) continue;
		while (mark.firstChild) {
			parent.insertBefore(mark.firstChild, mark);
		}
		parent.removeChild(mark);
		parent.normalize();
	}
}

function syncHighlightsAndScroll(index: number): void {
	if (!activeState) return;
	const total = activeState.usedCssHighlights
		? activeState.ranges.length
		: activeState.marks.length;
	if (total === 0) return;

	const safeIndex = ((index % total) + total) % total;
	activeState.activeIndex = safeIndex;

	if (activeState.usedCssHighlights && supportsCssHighlights()) {
		const all = new Highlight(...activeState.ranges);
		const active = new Highlight(activeState.ranges[safeIndex]);
		CSS.highlights.set("search-hit", all);
		CSS.highlights.set("search-hit-active", active);

		const targetRange = activeState.ranges[safeIndex];
		expandCollapsedAncestors(targetRange.startContainer);
		const rect = targetRange.getBoundingClientRect();
		scrollToRect(rect);
	} else {
		activeState.marks.forEach((mark, i) => {
			mark.classList.toggle("search-locate-mark-active", i === safeIndex);
		});
		const targetMark = activeState.marks[safeIndex];
		if (targetMark) {
			expandCollapsedAncestors(targetMark);
			scrollToRect(targetMark.getBoundingClientRect());
		}
	}

	updateNavigatorBar(activeState.query, safeIndex, total);
}

function removeNavigatorBar(): void {
	document.getElementById(BAR_ID)?.remove();
}

function updateNavigatorBar(query: string, index: number, total: number): void {
	let bar = document.getElementById(BAR_ID);
	if (!bar) {
		bar = document.createElement("div");
		bar.id = BAR_ID;
		bar.setAttribute("role", "region");
		bar.setAttribute("aria-label", "文内搜索定位");
		bar.className = "search-locate-bar";
		bar.innerHTML = `
			<span class="search-locate-query" data-sl-query></span>
			<span class="search-locate-count" data-sl-count></span>
			<div class="search-locate-actions">
				<button type="button" class="search-locate-btn" data-sl-prev aria-label="上一处匹配" title="上一处匹配 (Shift+F3)">↑</button>
				<button type="button" class="search-locate-btn" data-sl-next aria-label="下一处匹配" title="下一处匹配 (F3)">↓</button>
				<button type="button" class="search-locate-btn" data-sl-close aria-label="清除高亮" title="清除高亮 (Esc)">✕</button>
			</div>
		`;
		bar.querySelector("[data-sl-prev]")?.addEventListener("click", () => {
			if (activeState) syncHighlightsAndScroll(activeState.activeIndex - 1);
		});
		bar.querySelector("[data-sl-next]")?.addEventListener("click", () => {
			if (activeState) syncHighlightsAndScroll(activeState.activeIndex + 1);
		});
		bar.querySelector("[data-sl-close]")?.addEventListener("click", () => {
			clearSearchLocate();
		});
		document.body.appendChild(bar);
	}

	const queryEl = bar.querySelector("[data-sl-query]");
	const countEl = bar.querySelector("[data-sl-count]");
	if (queryEl) {
		queryEl.textContent = `「${query}」`;
	}
	if (countEl) {
		countEl.textContent = `${index + 1} / ${total}`;
	}
}

export function clearSearchLocate(): void {
	if (activeState?.keyHandler) {
		window.removeEventListener("keydown", activeState.keyHandler);
	}
	if (supportsCssHighlights()) {
		CSS.highlights.delete("search-hit");
		CSS.highlights.delete("search-hit-active");
	}
	if (activeState?.marks?.length) {
		unwrapFallbackMarks(activeState.marks);
	}
	activeState = null;
	removeNavigatorBar();
}

function extractHeadingText(heading: HTMLElement): string {
	const clone = heading.cloneNode(true) as HTMLElement;
	for (const ignored of clone.querySelectorAll(
		".anchor-icon, [data-pagefind-ignore]",
	)) {
		ignored.remove();
	}
	return (clone.textContent || "").replace(/\s+/g, " ").trim();
}

function findHeadingForNode(
	node: Node,
	root: HTMLElement,
	headings: HTMLElement[],
): HTMLElement | null {
	const el = node instanceof Element ? node : node.parentElement;
	if (el) {
		const selfHeading = el.closest<HTMLElement>("h1, h2, h3, h4, h5, h6");
		if (selfHeading && root.contains(selfHeading)) {
			return selfHeading;
		}
		let section = el.closest("section");
		while (section && root.contains(section) && section !== root) {
			const directHeading = section.querySelector<HTMLElement>(
				":scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > h5, :scope > h6",
			);
			if (directHeading) return directHeading;
			section = section.parentElement?.closest("section") ?? null;
		}
	}

	let nearest: HTMLElement | null = null;
	for (const h of headings) {
		const rel = h.compareDocumentPosition(node);
		if (rel & Node.DOCUMENT_POSITION_FOLLOWING) {
			nearest = h;
		} else {
			break;
		}
	}
	return nearest;
}

export function searchInCurrentPage(
	query: string,
	maxItems = 20,
): InPageSearchResult {
	const trimmed = query.trim();
	if (!trimmed) return { total: 0, items: [] };

	const root = getSearchRoot();
	if (!root) return { total: 0, items: [] };

	const terms = buildSearchTerms(trimmed);
	const { fullText, segments } = collectTextIndex(root);
	const matches = findTextMatches(fullText, terms);
	if (matches.length === 0) return { total: 0, items: [] };

	const headings = Array.from(
		root.querySelectorAll<HTMLElement>("h1, h2, h3, h4, h5, h6"),
	);
	const items: InPageSearchHit[] = [];
	let validIndex = 0;

	for (const m of matches) {
		const range = buildRange(segments, m.start, m.end);
		if (!range) continue;
		if (items.length < maxItems) {
			const headingEl = findHeadingForNode(
				range.startContainer,
				root,
				headings,
			);
			items.push({
				index: validIndex,
				heading: headingEl ? extractHeadingText(headingEl) : "",
				headingId: headingEl?.id || "",
				excerpt: buildHighlightedSnippet(fullText, m, 38),
			});
		}
		validIndex += 1;
	}

	return { total: validIndex, items };
}

export function locateInCurrentPage(payload: {
	query: string;
	hash?: string;
	snippet?: string;
	markedPhrases?: string[];
	targetIndex?: number;
}): boolean {
	clearSearchLocate();

	const root = getSearchRoot();
	const heading = resolveTargetHeading(payload.hash);
	if (!root) {
		if (heading) {
			expandCollapsedAncestors(heading);
			scrollToRect(heading.getBoundingClientRect());
			flashElement(heading);
			return true;
		}
		return false;
	}

	const terms = buildSearchTerms(payload.query, payload.markedPhrases ?? []);
	const { fullText, segments } = collectTextIndex(root);
	const matches = findTextMatches(fullText, terms);

	const built: Array<{
		range: Range;
		matchIndex: number;
		inSection: boolean;
	}> = [];
	for (let i = 0; i < matches.length; i++) {
		const m = matches[i];
		const range = buildRange(segments, m.start, m.end);
		if (!range) continue;
		built.push({
			range,
			matchIndex: i,
			inSection: isRangeInTargetSection(range, heading, root),
		});
	}

	if (built.length === 0) {
		if (heading) {
			expandCollapsedAncestors(heading);
			scrollToRect(heading.getBoundingClientRect());
			flashElement(heading);
			return true;
		}
		return false;
	}

	const validMatches = built.map((b) => matches[b.matchIndex]);
	const inSectionFlags = built.map((b) => b.inSection);
	const bestIndex =
		typeof payload.targetIndex === "number" &&
		payload.targetIndex >= 0 &&
		payload.targetIndex < built.length
			? payload.targetIndex
			: pickBestMatchIndex({
					text: fullText,
					matches: validMatches,
					snippet: payload.snippet,
					inSectionFlags,
				});

	const useCss = supportsCssHighlights();
	const ranges = built.map((b) => b.range);
	const marks = useCss ? [] : applyFallbackMarks(ranges);

	if (!useCss && marks.length === 0) {
		if (heading) {
			expandCollapsedAncestors(heading);
			scrollToRect(heading.getBoundingClientRect());
			flashElement(heading);
			return true;
		}
		return false;
	}

	const keyHandler = (e: KeyboardEvent) => {
		if (!activeState) return;
		if (e.key === "Escape") {
			clearSearchLocate();
			return;
		}
		if (e.key === "F3") {
			e.preventDefault();
			syncHighlightsAndScroll(activeState.activeIndex + (e.shiftKey ? -1 : 1));
		}
	};

	activeState = {
		query: payload.query,
		ranges,
		marks,
		activeIndex: Math.max(0, bestIndex),
		usedCssHighlights: useCss,
		keyHandler,
	};

	window.addEventListener("keydown", keyHandler);
	syncHighlightsAndScroll(Math.max(0, bestIndex));
	return true;
}

export function runPendingSearchLocate(): void {
	const pending = consumePendingLocate();
	if (!pending) return;

	// Wait briefly for Swup transition / layout & custom scrollbars to settle
	requestAnimationFrame(() => {
		window.setTimeout(() => {
			locateInCurrentPage(pending);
		}, 120);
	});
}
