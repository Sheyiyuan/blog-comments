<script lang="ts">
import I18nKey from "@i18n/i18nKey";
import { i18n } from "@i18n/translation";
import Icon from "@iconify/svelte";
import {
	type InPageSearchHit,
	locateInCurrentPage,
	queueSearchLocate,
	searchInCurrentPage,
} from "@utils/search-locate";
import {
	type ContentKind,
	detectContentKind,
	extractMarkedPhrases,
	extractPlainSnippet,
	getContentKindLabel,
	normalizePathname,
} from "@utils/search-locate-core";
import { url } from "@utils/url-utils.ts";
import { onMount } from "svelte";
import type { SearchResult, SearchSubResult } from "@/global";

type SearchScope = "page" | "site";

interface RawPagefindHit {
	data: () => Promise<SearchResult>;
}

interface DisplaySubHit {
	key: string;
	title: string;
	url: string;
	excerpt: string;
}

interface DisplayHit {
	key: string;
	title: string;
	url: string;
	excerpt: string;
	kind: ContentKind;
	kindLabel: string;
	subResults: DisplaySubHit[];
	hiddenSubCount: number;
}

type NavigableItem =
	| {
			mode: "site";
			key: string;
			url: string;
			excerpt: string;
	  }
	| {
			mode: "page";
			key: string;
			index: number;
			headingId: string;
	  };

const PAGE_SIZE = 10;
const IN_PAGE_LIMIT = 24;
const MAX_SUB_RESULTS = 3;
const DEBOUNCE_MS = 140;

let keyword = "";
let isHomePage = true;
let searchScope: SearchScope = "site";

let pageHits: InPageSearchHit[] = [];
let pageTotal = 0;

let rawHits: RawPagefindHit[] = [];
let loadedResults: SearchResult[] = [];
let activeKind: "all" | ContentKind = "all";
let activeIndex = -1;
let isSearching = false;
let isLoadingMore = false;
let isComposing = false;
let hasSearched = false;
let pagefindLoaded = false;
let initialized = false;
let panelOpen = false;

let searchSeq = 0;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;

const fakeResult: SearchResult[] = [
	{
		url: url("/posts/arch-linux-oom-freeze-postmortem/"),
		meta: {
			title: "开发模式提示：全站搜索需构建后使用，当前页搜索已可直接体验",
		},
		excerpt:
			"全站 Pagefind 索引在静态构建阶段生成，运行 <mark>pnpm build && pnpm preview</mark> 即可测试全站搜索；在文章页下可直接使用「当前页」实时搜索。",
		sub_results: [
			{
				title: "Part 1：让 /tmp 落盘，彻底堵住内存「暗漏」",
				url: url(
					"/posts/arch-linux-oom-freeze-postmortem/#part-1让-tmp-落盘彻底堵住内存暗漏",
				),
				excerpt:
					"点击任意章节小节会直接跳转到对应 <mark>锚点</mark>，并自动高亮滚动到命中的具体文本行。",
			},
		],
	},
];

function extractAnchorSubResults(item: SearchResult): {
	visible: DisplaySubHit[];
	hiddenCount: number;
} {
	const subs = Array.isArray(item.sub_results) ? item.sub_results : [];
	const pagePath = normalizePathname(
		new URL(item.url, "https://example.invalid").pathname,
	);
	const seen = new Set<string>();
	const filtered: DisplaySubHit[] = [];

	for (const sub of subs as SearchSubResult[]) {
		if (!sub?.url) continue;
		const parsed = new URL(sub.url, "https://example.invalid");
		const hasHash = Boolean(parsed.hash && parsed.hash.length > 1);
		const sameAsRootWithoutHash =
			!hasHash && normalizePathname(parsed.pathname) === pagePath;
		if (sameAsRootWithoutHash) continue;

		const dedupeKey = `${normalizePathname(parsed.pathname)}${parsed.hash}`;
		if (seen.has(dedupeKey)) continue;
		seen.add(dedupeKey);

		const title = (sub.title || sub.anchor?.text || "").trim();
		if (!title) continue;

		filtered.push({
			key: `sub:${dedupeKey}`,
			title,
			url: sub.url,
			excerpt: sub.excerpt || "",
		});
	}

	return {
		visible: filtered.slice(0, MAX_SUB_RESULTS),
		hiddenCount: Math.max(0, filtered.length - MAX_SUB_RESULTS),
	};
}

function toDisplayHit(item: SearchResult): DisplayHit {
	const kind = detectContentKind(item.url);
	const { visible, hiddenCount } = extractAnchorSubResults(item);
	return {
		key: `page:${item.url}`,
		title: item.meta?.title || item.url,
		url: item.url,
		excerpt: item.excerpt || "",
		kind,
		kindLabel: getContentKindLabel(kind),
		subResults: visible,
		hiddenSubCount: hiddenCount,
	};
}

$: searchPlaceholder = isHomePage
	? `${i18n(I18nKey.search)}全站`
	: searchScope === "page"
		? `${i18n(I18nKey.search)}当前页`
		: `${i18n(I18nKey.search)}全站`;

$: allDisplayHits = loadedResults.map(toDisplayHit);

$: kindCounts = allDisplayHits.reduce(
	(acc, hit) => {
		acc[hit.kind] = (acc[hit.kind] ?? 0) + 1;
		return acc;
	},
	{} as Partial<Record<ContentKind, number>>,
);

$: availableKinds = (
	["posts", "notes", "essays", "fiction", "page"] as ContentKind[]
).filter((k) => (kindCounts[k] ?? 0) > 0);

$: if (activeKind !== "all" && !(kindCounts[activeKind] ?? 0)) {
	activeKind = "all";
}

$: filteredHits =
	activeKind === "all"
		? allDisplayHits
		: allDisplayHits.filter((hit) => hit.kind === activeKind);

$: navigableItems =
	searchScope === "page"
		? pageHits.map(
				(hit): NavigableItem => ({
					mode: "page",
					key: `inpage:${hit.index}`,
					index: hit.index,
					headingId: hit.headingId,
				}),
			)
		: filteredHits.reduce((acc, hit) => {
				acc.push({
					mode: "site",
					key: hit.key,
					url: hit.url,
					excerpt: hit.excerpt,
				});
				for (const sub of hit.subResults) {
					acc.push({
						mode: "site",
						key: sub.key,
						url: sub.url,
						excerpt: sub.excerpt,
					});
				}
				return acc;
			}, [] as NavigableItem[]);

$: if (activeIndex >= navigableItems.length) {
	activeIndex = navigableItems.length - 1;
}

$: remainingCount = Math.max(0, rawHits.length - loadedResults.length);

function setPanelOpen(open: boolean): void {
	panelOpen = open;
	const panel = document.getElementById("search-panel");
	if (!panel) return;
	panel.classList.toggle("float-panel-closed", !open);
}

function syncScopeForRoute(resetResults = true): void {
	if (typeof window === "undefined") return;
	const path = normalizePathname(window.location.pathname);
	isHomePage = path === "/";
	searchScope = isHomePage ? "site" : "page";
	if (resetResults) {
		pageHits = [];
		pageTotal = 0;
		rawHits = [];
		loadedResults = [];
		activeKind = "all";
		activeIndex = -1;
		hasSearched = false;
		isSearching = false;
	}
}

const togglePanel = () => {
	const panel = document.getElementById("search-panel");
	const willOpen = panel?.classList.contains("float-panel-closed") ?? !panelOpen;
	setPanelOpen(willOpen);
	if (willOpen) {
		const mobileInput = document.getElementById(
			"search-input-mobile",
		) as HTMLInputElement | null;
		mobileInput?.focus();
	}
};

const openSearch = () => {
	const isDesktop = window.matchMedia("(min-width: 1024px)").matches;
	const desktopInput = document.getElementById(
		"search-input-desktop",
	) as HTMLInputElement | null;
	const mobileInput = document.getElementById(
		"search-input-mobile",
	) as HTMLInputElement | null;

	if (!isDesktop || keyword.trim().length > 0) {
		setPanelOpen(true);
	}

	if (isDesktop) {
		desktopInput?.focus();
		desktopInput?.select();
	} else {
		mobileInput?.focus();
		mobileInput?.select();
	}
};

const closeSearch = (blurInput = false) => {
	setPanelOpen(false);
	activeIndex = -1;
	if (blurInput) {
		const desktopInput = document.getElementById(
			"search-input-desktop",
		) as HTMLInputElement | null;
		const mobileInput = document.getElementById(
			"search-input-mobile",
		) as HTMLInputElement | null;
		if (document.activeElement === desktopInput) desktopInput?.blur();
		if (document.activeElement === mobileInput) mobileInput?.blur();
	}
};

const clearQuery = () => {
	keyword = "";
	pageHits = [];
	pageTotal = 0;
	rawHits = [];
	loadedResults = [];
	hasSearched = false;
	activeKind = "all";
	activeIndex = -1;
	isSearching = false;
	searchSeq += 1;
	if (debounceTimer) {
		clearTimeout(debounceTimer);
		debounceTimer = null;
	}
	const isDesktop = window.matchMedia("(min-width: 1024px)").matches;
	if (isDesktop) {
		setPanelOpen(false);
	}
};

const switchScope = (nextScope: SearchScope) => {
	if (nextScope === "page" && isHomePage) return;
	if (searchScope === nextScope) return;
	searchScope = nextScope;
	activeKind = "all";
	activeIndex = -1;
	hasSearched = false;
	if (keyword.trim()) {
		void runSearch(keyword);
	}
};

const runSearch = async (rawQuery: string): Promise<void> => {
	const trimmed = rawQuery.trim();
	const seq = ++searchSeq;

	if (!trimmed) {
		pageHits = [];
		pageTotal = 0;
		rawHits = [];
		loadedResults = [];
		hasSearched = false;
		activeKind = "all";
		activeIndex = -1;
		isSearching = false;
		const isDesktop = window.matchMedia("(min-width: 1024px)").matches;
		if (isDesktop) {
			setPanelOpen(false);
		}
		return;
	}

	setPanelOpen(true);

	if (searchScope === "page" && !isHomePage) {
		isSearching = false;
		const res = searchInCurrentPage(trimmed, IN_PAGE_LIMIT);
		if (seq !== searchSeq) return;
		pageTotal = res.total;
		pageHits = res.items;
		hasSearched = true;
		activeIndex = pageHits.length > 0 ? 0 : -1;
		return;
	}

	if (!initialized) {
		return;
	}

	isSearching = true;

	try {
		if (import.meta.env.PROD && pagefindLoaded && window.pagefind) {
			const response = await window.pagefind.search(trimmed);
			if (seq !== searchSeq) return;
			rawHits = response.results;
			const firstSlice = rawHits.slice(0, PAGE_SIZE);
			const dataList = await Promise.all(firstSlice.map((item) => item.data()));
			if (seq !== searchSeq) return;
			loadedResults = dataList;
		} else if (import.meta.env.DEV) {
			rawHits = [];
			loadedResults = fakeResult;
		} else {
			rawHits = [];
			loadedResults = [];
		}
		hasSearched = true;
		activeIndex = loadedResults.length > 0 ? 0 : -1;
	} catch (error) {
		if (seq !== searchSeq) return;
		console.error("Search error:", error);
		rawHits = [];
		loadedResults = [];
		hasSearched = true;
		activeIndex = -1;
	} finally {
		if (seq === searchSeq) {
			isSearching = false;
		}
	}
};

const loadMore = async (): Promise<void> => {
	if (isLoadingMore || remainingCount <= 0) return;
	const seq = searchSeq;
	isLoadingMore = true;
	try {
		const nextSlice = rawHits.slice(
			loadedResults.length,
			loadedResults.length + PAGE_SIZE,
		);
		const moreData = await Promise.all(nextSlice.map((item) => item.data()));
		if (seq !== searchSeq) return;
		loadedResults = [...loadedResults, ...moreData];
	} catch (error) {
		console.error("Load more search results error:", error);
	} finally {
		if (seq === searchSeq) {
			isLoadingMore = false;
		}
	}
};

function scheduleSearch(value: string): void {
	if (debounceTimer) {
		clearTimeout(debounceTimer);
		debounceTimer = null;
	}
	if (!value.trim()) {
		void runSearch("");
		return;
	}
	const delay = searchScope === "page" ? 60 : DEBOUNCE_MS;
	debounceTimer = setTimeout(() => {
		debounceTimer = null;
		void runSearch(value);
	}, delay);
}

function handleInput(e: Event): void {
	const target = e.currentTarget as HTMLInputElement;
	keyword = target.value;
	if (!isComposing) {
		scheduleSearch(keyword);
	}
}

function handleCompositionStart(): void {
	isComposing = true;
}

function handleCompositionEnd(e: Event): void {
	isComposing = false;
	const target = e.currentTarget as HTMLInputElement;
	keyword = target.value;
	scheduleSearch(keyword);
}

function handleFocus(isDesktop: boolean): void {
	if (isDesktop && keyword.trim()) {
		setPanelOpen(true);
		if (!hasSearched && !isSearching) {
			void runSearch(keyword);
		}
	}
}

function scrollActiveOptionIntoView(key: string): void {
	requestAnimationFrame(() => {
		const el = document.querySelector<HTMLElement>(
			`#search-panel [data-search-option="${CSS.escape(key)}"]`,
		);
		el?.scrollIntoView({ block: "nearest" });
	});
}

function jumpToInPageHit(
	index: number,
	headingId: string,
	event?: MouseEvent | KeyboardEvent,
): void {
	event?.preventDefault();
	const query = keyword.trim();
	closeSearch(true);
	locateInCurrentPage({
		query,
		hash: headingId ? `#${headingId}` : "",
		targetIndex: index,
	});
}

function navigateToHit(
	targetHref: string,
	excerptHtml: string,
	event?: MouseEvent | KeyboardEvent,
): void {
	const query = keyword.trim();
	const resolved = new URL(targetHref, window.location.origin);
	const targetPath = normalizePathname(resolved.pathname);
	const currentPath = normalizePathname(window.location.pathname);

	// Allow modified clicks (open in new tab/window) to behave natively
	if (
		event instanceof MouseEvent &&
		(event.metaKey ||
			event.ctrlKey ||
			event.shiftKey ||
			event.altKey ||
			event.button !== 0)
	) {
		return;
	}

	const snippet = extractPlainSnippet(excerptHtml);
	const markedPhrases = extractMarkedPhrases(excerptHtml);

	closeSearch(true);

	// Same page: jump and highlight immediately without a full Swup round-trip
	if (targetPath === currentPath) {
		event?.preventDefault();
		if (resolved.hash && resolved.hash !== window.location.hash) {
			history.pushState(
				null,
				"",
				`${resolved.pathname}${resolved.search}${resolved.hash}`,
			);
		}
		locateInCurrentPage({
			query,
			hash: resolved.hash,
			snippet,
			markedPhrases,
		});
		return;
	}

	queueSearchLocate({
		pathname: resolved.pathname,
		hash: resolved.hash,
		query,
		excerptHtml,
	});

	// For keyboard Enter navigation, trigger Swup or standard navigation
	if (event instanceof KeyboardEvent) {
		event.preventDefault();
		const swup = (
			window as Window & { swup?: { navigate?: (url: string) => void } }
		).swup;
		if (swup?.navigate) {
			swup.navigate(`${resolved.pathname}${resolved.search}${resolved.hash}`);
		} else {
			window.location.assign(resolved.href);
		}
	}
}

function handleInputKeydown(event: KeyboardEvent): void {
	if (isComposing) return;
	const count = navigableItems.length;
	if (event.key === "ArrowDown") {
		if (count === 0) return;
		event.preventDefault();
		setPanelOpen(true);
		activeIndex = (activeIndex + 1 + count) % count;
		scrollActiveOptionIntoView(navigableItems[activeIndex].key);
	} else if (event.key === "ArrowUp") {
		if (count === 0) return;
		event.preventDefault();
		setPanelOpen(true);
		activeIndex = activeIndex <= 0 ? count - 1 : activeIndex - 1;
		scrollActiveOptionIntoView(navigableItems[activeIndex].key);
	} else if (event.key === "Enter") {
		if (count === 0) {
			if (keyword.trim() && !hasSearched) {
				void runSearch(keyword);
			}
			return;
		}
		const chosen = navigableItems[activeIndex >= 0 ? activeIndex : 0];
		if (!chosen) return;
		if (chosen.mode === "page") {
			jumpToInPageHit(chosen.index, chosen.headingId, event);
		} else {
			navigateToHit(chosen.url, chosen.excerpt, event);
		}
	}
}

onMount(() => {
	syncScopeForRoute(false);

	const initializeSearch = () => {
		initialized = true;
		pagefindLoaded =
			typeof window !== "undefined" &&
			!!window.pagefind &&
			typeof window.pagefind.search === "function";
		if (keyword.trim() && searchScope === "site") {
			void runSearch(keyword);
		}
	};

	const onPagefindReady = () => initializeSearch();
	const onPagefindError = () => initializeSearch();

	if (import.meta.env.DEV) {
		initializeSearch();
	} else if (window.pagefind && typeof window.pagefind.search === "function") {
		initializeSearch();
	} else {
		document.addEventListener("pagefindready", onPagefindReady);
		document.addEventListener("pagefindloaderror", onPagefindError);
		setTimeout(() => {
			if (!initialized) {
				initializeSearch();
			}
		}, 2000);
	}

	const onKeyDown = (event: KeyboardEvent) => {
		if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
			event.preventDefault();
			openSearch();

			const navbar = document.getElementById("navbar-wrapper");
			if (navbar && navbar.classList.contains("navbar-hidden")) {
				navbar.classList.remove("navbar-hidden");
				const currentScroll =
					document.documentElement.scrollTop || document.body.scrollTop;
				window.scrollTo({
					top: Math.max(0, currentScroll - 72),
					behavior: "smooth",
				});
			}
		} else if (event.key === "Escape") {
			const panel = document.getElementById("search-panel");
			const isOpen = panel && !panel.classList.contains("float-panel-closed");
			const desktopInput = document.getElementById("search-input-desktop");
			const mobileInput = document.getElementById("search-input-mobile");
			if (
				isOpen ||
				document.activeElement === desktopInput ||
				document.activeElement === mobileInput
			) {
				closeSearch(true);
			}
		}
	};

	const onSwupVisitStart = () => closeSearch(false);
	const onSwupPageView = () => syncScopeForRoute(true);
	const onPopState = () => syncScopeForRoute(true);

	const bindSwup = () => {
		const swup = (
			window as Window & {
				swup?: { hooks?: { on?: (evt: string, fn: () => void) => void } };
			}
		).swup;
		swup?.hooks?.on?.("visit:start", onSwupVisitStart);
		swup?.hooks?.on?.("page:view", onSwupPageView);
	};
	bindSwup();
	document.addEventListener("swup:enable", bindSwup);
	window.addEventListener("popstate", onPopState);
	window.addEventListener("keydown", onKeyDown);

	return () => {
		if (debounceTimer) clearTimeout(debounceTimer);
		window.removeEventListener("keydown", onKeyDown);
		window.removeEventListener("popstate", onPopState);
		document.removeEventListener("pagefindready", onPagefindReady);
		document.removeEventListener("pagefindloaderror", onPagefindError);
		document.removeEventListener("swup:enable", bindSwup);
	};
});
</script>

<!-- search bar for desktop view -->
<div id="search-bar" class="hidden lg:flex relative transition-all items-center h-11 mr-2 rounded-lg
      bg-black/[0.04] hover:bg-black/[0.06] focus-within:bg-black/[0.06]
      dark:bg-white/5 dark:hover:bg-white/10 dark:focus-within:bg-white/10
">
    <Icon icon="material-symbols:search" class="absolute text-[1.25rem] pointer-events-none ml-3 transition my-auto text-black/40 dark:text-white/40"></Icon>
	<input
		id="search-input-desktop"
		type="text"
		autocomplete="off"
		spellcheck="false"
		placeholder={searchPlaceholder}
		value={keyword}
		on:input={handleInput}
		on:compositionstart={handleCompositionStart}
		on:compositionend={handleCompositionEnd}
		on:focus={() => handleFocus(true)}
		on:keydown={handleInputKeydown}
		class="transition-all pl-10 pr-2 text-sm bg-transparent outline-0
		 h-full w-40 active:w-60 focus:w-60 text-black/90 dark:text-white/90 caret-black/90 dark:caret-white/90 placeholder:text-black/40 dark:placeholder:text-white/40"
	>
	{#if keyword}
		<button
			type="button"
			aria-label="清空搜索"
			on:click={clearQuery}
			class="mr-2 w-6 h-6 rounded-md flex items-center justify-center text-black/40 hover:text-black/80 dark:text-white/40 dark:hover:text-white/80 hover:bg-black/5 dark:hover:bg-white/10 transition"
		>
			<Icon icon="material-symbols:close-rounded" class="text-base" />
		</button>
	{:else}
		<span class="ml-1 mr-3 text-xs text-black/45 dark:text-white/45 select-none whitespace-nowrap">
			Ctrl/⌘ + K
		</span>
	{/if}
</div>

<!-- toggle btn for phone/tablet view -->
<button on:click={togglePanel} aria-label="Search Panel" id="search-switch"
        class="btn-plain scale-animation lg:!hidden rounded-lg w-11 h-11 active:scale-90">
    <Icon icon="material-symbols:search" class="text-[1.25rem]"></Icon>
</button>

<!-- search panel -->
<div id="search-panel" class="float-panel float-panel-closed search-panel absolute md:w-[34rem]
top-20 left-4 md:left-[unset] right-4 shadow-2xl rounded-2xl p-2.5">

    <!-- search bar inside panel for phone/tablet -->
    <div id="search-bar-inside" class="flex relative lg:hidden transition-all items-center h-11 rounded-xl
      bg-black/[0.04] hover:bg-black/[0.06] focus-within:bg-black/[0.06]
      dark:bg-white/5 dark:hover:bg-white/10 dark:focus-within:bg-white/10
  ">
        <Icon icon="material-symbols:search" class="absolute text-[1.25rem] pointer-events-none ml-3 transition my-auto text-black/40 dark:text-white/40"></Icon>
		<input
			id="search-input-mobile"
			type="text"
			autocomplete="off"
			spellcheck="false"
			placeholder={searchPlaceholder}
			value={keyword}
			on:input={handleInput}
			on:compositionstart={handleCompositionStart}
			on:compositionend={handleCompositionEnd}
			on:keydown={handleInputKeydown}
			class="pl-10 pr-9 w-full h-full text-sm bg-transparent outline-0
			 text-black/90 dark:text-white/90 caret-black/90 dark:caret-white/90 placeholder:text-black/40 dark:placeholder:text-white/40"
		>
		{#if keyword}
			<button
				type="button"
				aria-label="清空搜索"
				on:click={clearQuery}
				class="absolute right-2 w-7 h-7 rounded-md flex items-center justify-center text-black/45 dark:text-white/45"
			>
				<Icon icon="material-symbols:close-rounded" class="text-base" />
			</button>
		{/if}
    </div>

	<!-- scope switcher on non-home pages -->
	{#if !isHomePage}
		<div class="flex items-center justify-between gap-2 px-1.5 pt-2 pb-1.5 border-b border-black/5 dark:border-white/10">
			<div class="inline-flex items-center gap-1 p-0.5 rounded-lg bg-black/[0.04] dark:bg-white/[0.06]" role="tablist" aria-label="搜索范围">
				<button
					type="button"
					role="tab"
					aria-selected={searchScope === "page"}
					on:click={() => switchScope("page")}
					class:search-scope-active={searchScope === "page"}
					class="search-scope-btn"
				>
					当前页{#if searchScope === "page" && hasSearched}&nbsp;{pageTotal}{/if}
				</button>
				<button
					type="button"
					role="tab"
					aria-selected={searchScope === "site"}
					on:click={() => switchScope("site")}
					class:search-scope-active={searchScope === "site"}
					class="search-scope-btn"
				>
					全站{#if searchScope === "site" && hasSearched}&nbsp;{rawHits.length || allDisplayHits.length}{/if}
				</button>
			</div>
			<span class="hidden sm:inline text-[11px] text-50 select-none">
				↑↓ 定位 · ↵ 跳转 · Esc 关闭
			</span>
		</div>
	{/if}

	<!-- current-page search results -->
	{#if searchScope === "page" && !isHomePage}
		{#if hasSearched && pageHits.length === 0}
			<div class="py-7 px-4 flex flex-col items-center justify-center gap-2.5 text-center">
				<img src={url("/icons/05.webp")} alt="" width="48" height="48" class="w-12 h-12 object-contain opacity-90 select-none" />
				<div class="text-sm text-75 font-medium">当前页未找到「{keyword.trim()}」</div>
				<button
					type="button"
					on:click={() => switchScope("site")}
					class="btn-regular rounded-xl px-4 h-9 text-xs font-semibold inline-flex items-center gap-1.5"
				>
					<Icon icon="material-symbols:travel-explore-rounded" class="text-base" />
					切换到全站搜索
				</button>
			</div>
		{:else if pageHits.length > 0}
			<div class="flex flex-col gap-1 mt-1.5">
				{#each pageHits as hit, i (hit.index)}
					<button
						type="button"
						data-search-option={`inpage:${hit.index}`}
						on:mouseenter={() => { activeIndex = i; }}
						on:click={(e) => jumpToInPageHit(hit.index, hit.headingId, e)}
						class:search-option-active={activeIndex === i}
						class="search-option-row text-left group block w-full rounded-xl px-3 py-2 transition hover:bg-[var(--btn-plain-bg-hover)] active:bg-[var(--btn-plain-bg-active)]"
					>
						<div class="flex items-center gap-1.5 text-xs font-semibold text-75 group-hover:text-[var(--primary)]">
							<span class="shrink-0 text-[11px] font-mono px-1.5 py-0.5 rounded-md bg-[var(--btn-regular-bg)] text-[var(--btn-content)]">
								#{hit.index + 1}
							</span>
							{#if hit.heading}
								<span class="text-[var(--primary)] opacity-80 select-none">#</span>
								<span class="truncate">{hit.heading}</span>
							{:else}
								<span class="text-50">当前页匹配</span>
							{/if}
						</div>
						<div class="text-xs sm:text-sm text-50 mt-1 line-clamp-2 leading-relaxed">
							{@html hit.excerpt}
						</div>
					</button>
				{/each}
			</div>
			{#if pageTotal > pageHits.length}
				<div class="px-3 pt-2 pb-1 text-[11px] text-50 text-center">
					当前页共 {pageTotal} 处匹配（显示前 {pageHits.length} 处，跳转后可用 ↑↓ 逐处浏览）
				</div>
			{/if}
		{/if}
	{:else}
		<!-- site-wide filter bar + stats -->
		{#if hasSearched && allDisplayHits.length > 0}
			<div class="flex flex-wrap items-center justify-between gap-2 px-2 pt-2 pb-1.5 border-b border-black/5 dark:border-white/10">
				<div class="flex flex-wrap items-center gap-1">
					<button
						type="button"
						on:click={() => { activeKind = "all"; activeIndex = 0; }}
						class:search-filter-active={activeKind === "all"}
						class="search-filter-pill"
					>
						全部 {rawHits.length || allDisplayHits.length}
					</button>
					{#if availableKinds.length > 1}
						{#each availableKinds as kind}
							<button
								type="button"
								on:click={() => { activeKind = kind; activeIndex = 0; }}
								class:search-filter-active={activeKind === kind}
								class="search-filter-pill"
							>
								{getContentKindLabel(kind)} {kindCounts[kind]}
							</button>
						{/each}
					{/if}
				</div>
				{#if isHomePage}
					<span class="hidden sm:inline text-[11px] text-50 select-none">
						↑↓ 定位 · ↵ 跳转 · Esc 关闭
					</span>
				{/if}
			</div>
		{/if}

		<!-- loading state -->
		{#if isSearching && loadedResults.length === 0}
			<div class="py-8 text-center text-sm text-50">
				正在搜索全站「{keyword.trim()}」…
			</div>
		{:else if hasSearched && filteredHits.length === 0}
			<div class="py-7 px-4 flex flex-col items-center justify-center gap-2 text-center">
				<img src={url("/icons/05.webp")} alt="" width="48" height="48" class="w-12 h-12 object-contain opacity-90 select-none" />
				<div class="text-sm text-75 font-medium">全站未找到与「{keyword.trim()}」相关的内容</div>
				<div class="text-xs text-50">试试更简短的关键词，或切换中英文词形</div>
			</div>
		{:else}
			<!-- site search results -->
			<div class="flex flex-col gap-1 mt-1.5">
				{#each filteredHits as item (item.key)}
					{@const pageNavIdx = navigableItems.findIndex((n) => n.key === item.key)}
					<div class="rounded-xl overflow-hidden border border-transparent hover:border-black/5 dark:hover:border-white/10 transition">
						<a
							href={item.url}
							data-search-option={item.key}
							on:mouseenter={() => { activeIndex = pageNavIdx; }}
							on:click={(e) => navigateToHit(item.url, item.excerpt, e)}
							class:search-option-active={activeIndex === pageNavIdx}
							class="search-option-row group block rounded-xl px-3 py-2 transition hover:bg-[var(--btn-plain-bg-hover)] active:bg-[var(--btn-plain-bg-active)]"
						>
							<div class="flex items-center gap-2 min-w-0">
								<span class="shrink-0 text-[11px] font-semibold px-1.5 py-0.5 rounded-md bg-[var(--btn-regular-bg)] text-[var(--btn-content)]">
									{item.kindLabel}
								</span>
								<span class="transition text-base text-90 font-bold truncate group-hover:text-[var(--primary)]">
									{item.title}
								</span>
								<Icon icon="fa6-solid:chevron-right" class="shrink-0 transition text-[0.7rem] text-[var(--primary)] ml-auto opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5"></Icon>
							</div>
							{#if item.subResults.length === 0 && item.excerpt}
								<div class="transition text-xs sm:text-sm text-50 mt-1 line-clamp-2 leading-relaxed">
									{@html item.excerpt}
								</div>
							{/if}
						</a>

						{#if item.subResults.length > 0}
							<div class="flex flex-col gap-0.5 pl-4 pr-1.5 pb-1.5">
								{#each item.subResults as sub (sub.key)}
									{@const subNavIdx = navigableItems.findIndex((n) => n.key === sub.key)}
									<a
										href={sub.url}
										data-search-option={sub.key}
										on:mouseenter={() => { activeIndex = subNavIdx; }}
										on:click={(e) => navigateToHit(sub.url, sub.excerpt, e)}
										class:search-option-active={activeIndex === subNavIdx}
										class="search-sub-row group block rounded-lg pl-3 pr-2.5 py-1.5 border-l-2 border-[var(--line-color)] hover:border-[var(--primary)] hover:bg-[var(--btn-plain-bg-hover)] active:bg-[var(--btn-plain-bg-active)] transition"
									>
										<div class="flex items-center gap-1.5 text-xs font-semibold text-75 group-hover:text-[var(--primary)]">
											<span class="text-[var(--primary)] opacity-80 select-none">#</span>
											<span class="truncate">{sub.title}</span>
										</div>
										{#if sub.excerpt}
											<div class="text-xs text-50 mt-0.5 line-clamp-2 leading-relaxed">
												{@html sub.excerpt}
											</div>
										{/if}
									</a>
								{/each}
								{#if item.hiddenSubCount > 0}
									<div class="pl-3 pt-0.5 text-[11px] text-50 opacity-75">
										还有 {item.hiddenSubCount} 个章节包含匹配，点击进入后可用 ↑↓ 逐处跳转
									</div>
								{/if}
							</div>
						{/if}
					</div>
				{/each}
			</div>

			{#if remainingCount > 0 && activeKind === "all"}
				<div class="pt-2 pb-1 px-1">
					<button
						type="button"
						disabled={isLoadingMore}
						on:click={loadMore}
						class="w-full h-9 rounded-xl text-xs font-semibold btn-regular transition disabled:opacity-60"
					>
						{isLoadingMore ? "加载中…" : `加载更多（剩余 ${remainingCount} 篇）`}
					</button>
				</div>
			{/if}
		{/if}
	{/if}
</div>

<style>
  input:focus {
    outline: 0;
  }
  .search-panel {
    max-height: calc(100vh - 100px);
    overflow-y: auto;
    scrollbar-width: thin; /* Firefox */
    scrollbar-color: color-mix(in oklab, var(--primary) 45%, transparent)
      color-mix(in oklab, var(--card-bg) 70%, transparent); /* Firefox */
  }

  .search-scope-btn {
    font-size: 0.75rem;
    line-height: 1;
    padding: 0.35rem 0.7rem;
    border-radius: 0.45rem;
    font-weight: 500;
    color: var(--btn-content);
    background: transparent;
    transition: background-color 150ms ease, color 150ms ease;
    cursor: pointer;
  }

  .search-scope-btn:hover {
    color: var(--primary);
  }

  .search-scope-active {
    background-color: var(--card-bg);
    color: var(--primary);
    font-weight: 700;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
  }

  .search-filter-pill {
    font-size: 0.75rem;
    line-height: 1;
    padding: 0.35rem 0.6rem;
    border-radius: 0.5rem;
    font-weight: 500;
    color: var(--btn-content);
    background: transparent;
    transition: background-color 150ms ease, color 150ms ease;
    cursor: pointer;
  }

  .search-filter-pill:hover {
    background-color: var(--btn-plain-bg-hover);
  }

  .search-filter-active {
    background-color: var(--btn-regular-bg);
    color: var(--primary);
    font-weight: 600;
  }

  .search-option-active {
    background-color: var(--btn-plain-bg-hover);
  }

  .search-sub-row.search-option-active {
    border-left-color: var(--primary);
  }

  /* WebKit */
  .search-panel::-webkit-scrollbar {
    width: 10px;
  }

  .search-panel::-webkit-scrollbar-track {
    background: color-mix(in oklab, var(--card-bg) 70%, transparent);
    border-radius: 999px;
  }

  .search-panel::-webkit-scrollbar-thumb {
    background: color-mix(in oklab, var(--primary) 45%, transparent);
    border-radius: 999px;
    border: 2px solid color-mix(in oklab, var(--card-bg) 70%, transparent);
  }

  .search-panel::-webkit-scrollbar-thumb:hover {
    background: color-mix(in oklab, var(--primary) 60%, transparent);
  }
</style>
