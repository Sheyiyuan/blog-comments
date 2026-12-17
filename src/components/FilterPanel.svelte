<script lang="ts">
import I18nKey from "@i18n/i18nKey";
import { i18n } from "@i18n/translation";
import Icon from "@iconify/svelte";
import type { ArchiveKind, FilterableItem } from "@utils/archive-list";
import {
	buildFilterHref,
	computeFacets,
	emptySelection,
	type FilterFacets,
	type FilterScope,
	type FilterSelection,
	parseFilterQuery,
	scopeBasePath,
	scopeKinds,
	scopeSupportsCategory,
	withoutKind,
	withToggledCategory,
	withToggledTag,
	withToggledUncategorized,
} from "@utils/filter-core";
import { getArchiveKindLabel } from "@utils/filter-labels";
import { navigateSite } from "@utils/navigate";
import { normalizePathname } from "@utils/search-locate-core";
import { url } from "@utils/url-utils.ts";
import { onMount, tick } from "svelte";

type ChipKind = "tag" | "category" | "uncategorized";

interface Chip {
	key: string;
	name: string;
	kind: ChipKind;
	count: number;
	selected: boolean;
	disabled: boolean;
}

const HOVER_OPEN_DELAY = 110;
const HOVER_CLOSE_DELAY = 280;
const PANEL_MAX_HEIGHT = 544;
const PANEL_WIDTH = 480;

let open = false;
let pinned = false;
let isSheet = false;
let scope: FilterScope = "all";
let anchorEl: HTMLElement | null = null;
let selection: FilterSelection = emptySelection();
let tagQuery = "";

let items: FilterableItem[] | null = null;
let loading = false;
let loadError = false;

let panelEl: HTMLElement | null = null;
let tagInputEl: HTMLInputElement | null = null;
let panelStyle = "";

let openTimer: ReturnType<typeof setTimeout> | null = null;
let closeTimer: ReturnType<typeof setTimeout> | null = null;
let swupBound = false;

type SwupHooks = {
	hooks?: { on?: (event: string, handler: () => void) => void };
};
const getSwup = (): SwupHooks | undefined =>
	(window as unknown as { swup?: SwupHooks }).swup;

$: facets = items ? computeFacets(items, selection, scope) : null;
$: canCategory = scopeSupportsCategory(scope);
$: hasFilters =
	selection.tags.length > 0 ||
	selection.categories.length > 0 ||
	selection.uncategorized;
$: implicitKinds = selection.kinds.length === 0 ? scopeKinds(scope) : [];
$: categoryChips =
	facets && canCategory ? buildCategoryChips(facets, selection) : [];
$: tagChips = facets ? buildTagChips(facets, selection, tagQuery) : [];
$: applyLabel = !facets
	? "查看结果"
	: hasFilters
		? `查看结果 · ${facets.total} 篇`
		: `查看全部 ${facets.total} 篇`;

function rank(chips: Chip[]): Chip[] {
	// selected first, then selectable, then greyed-out; stable inside each group
	const group = (c: Chip) => (c.selected ? 0 : c.disabled ? 2 : 1);
	return chips
		.map((chip, index) => ({ chip, index }))
		.sort((a, b) => group(a.chip) - group(b.chip) || a.index - b.index)
		.map(({ chip }) => chip);
}

function buildCategoryChips(f: FilterFacets, sel: FilterSelection): Chip[] {
	const chips: Chip[] = f.categoryOrder.map((key) => {
		const uncategorized = key === "";
		const selected = uncategorized
			? sel.uncategorized
			: sel.categories.includes(key);
		const count = f.categories.get(key) ?? 0;
		return {
			key: uncategorized ? "category:__none" : `category:${key}`,
			name: uncategorized ? i18n(I18nKey.uncategorized) : key,
			kind: uncategorized ? "uncategorized" : "category",
			count,
			selected,
			disabled: !selected && count === 0,
		};
	});
	return rank(chips);
}

function buildTagChips(
	f: FilterFacets,
	sel: FilterSelection,
	query: string,
): Chip[] {
	const needle = query.trim().toLowerCase();
	const names = [
		...sel.tags,
		...f.tagOrder.filter((tag) => !sel.tags.includes(tag)),
	].filter(
		(tag) =>
			sel.tags.includes(tag) || !needle || tag.toLowerCase().includes(needle),
	);
	return rank(
		names.map((name) => {
			const selected = sel.tags.includes(name);
			const count = f.tags.get(name) ?? 0;
			return {
				key: `tag:${name}`,
				name,
				kind: "tag" as const,
				count,
				selected,
				disabled: !selected && count === 0,
			};
		}),
	);
}

function isResultPage(target: FilterScope): boolean {
	return (
		normalizePathname(window.location.pathname) ===
		normalizePathname(scopeBasePath(target))
	);
}

/** The selection currently applied to the page (only meaningful on result pages). */
function currentSelection(target: FilterScope): FilterSelection {
	return isResultPage(target)
		? parseFilterQuery(window.location.search)
		: emptySelection();
}

function clearTimers(): void {
	if (openTimer) clearTimeout(openTimer);
	if (closeTimer) clearTimeout(closeTimer);
	openTimer = null;
	closeTimer = null;
}

function scheduleClose(): void {
	if (!open || pinned) return;
	if (closeTimer) clearTimeout(closeTimer);
	closeTimer = setTimeout(() => {
		closeTimer = null;
		if (!pinned) close();
	}, HOVER_CLOSE_DELAY);
}

function cancelClose(): void {
	if (closeTimer) clearTimeout(closeTimer);
	closeTimer = null;
}

function setAnchor(next: HTMLElement | null): void {
	if (anchorEl && anchorEl !== next) {
		anchorEl.setAttribute("aria-expanded", "false");
	}
	anchorEl = next;
	anchorEl?.setAttribute("aria-expanded", "true");
}

function place(): void {
	isSheet = !window.matchMedia("(min-width: 1024px)").matches;
	if (isSheet || !anchorEl) {
		panelStyle = "";
		return;
	}
	const rect = anchorEl.getBoundingClientRect();
	const margin = 12;
	const measuredWidth = panelEl?.offsetWidth ?? 0;
	const measuredHeight = panelEl?.offsetHeight ?? 0;
	const width = Math.min(
		measuredWidth > 0 ? measuredWidth : PANEL_WIDTH,
		window.innerWidth - margin * 2,
	);
	const height = Math.min(
		measuredHeight > 0 ? measuredHeight : PANEL_MAX_HEIGHT,
		window.innerHeight - 96,
	);

	let left = rect.right + 14;
	if (left + width > window.innerWidth - margin) {
		const leftSide = rect.left - width - 14;
		left =
			leftSide >= margin
				? leftSide
				: Math.max(margin, window.innerWidth - width - margin);
	}
	const top = Math.max(
		84,
		Math.min(rect.top - 12, window.innerHeight - height - margin),
	);
	panelStyle = `left:${Math.round(left)}px;top:${Math.round(top)}px;`;
}

async function ensureItems(): Promise<void> {
	if (items || loading) return;
	loading = true;
	loadError = false;
	try {
		const res = await fetch(url("/filter-index.json"));
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		items = (await res.json()) as FilterableItem[];
	} catch (error) {
		console.error("Failed to load filter index:", error);
		loadError = true;
	} finally {
		loading = false;
	}
}

async function openFor(
	trigger: HTMLElement,
	mode: "hover" | "click",
): Promise<void> {
	clearTimers();
	if (open && anchorEl === trigger) {
		if (mode === "click") pinned = true;
		return;
	}

	const nextScope = (trigger.dataset.filterScope as FilterScope) || "all";
	setAnchor(trigger);
	scope = nextScope;
	selection = currentSelection(nextScope);
	tagQuery = "";
	pinned = mode === "click";
	place();
	open = true;
	await tick();
	place();

	if (mode === "click") panelEl?.focus();
	await ensureItems();
	await tick();
	place();
	// the search box only exists once the index has loaded
	if (mode === "click" && open && trigger.dataset.filterFocus === "tags") {
		tagInputEl?.focus();
	}
}

function close(returnFocus = false): void {
	clearTimers();
	if (!open) return;
	open = false;
	pinned = false;
	anchorEl?.setAttribute("aria-expanded", "false");
	if (returnFocus) anchorEl?.focus();
}

function onTriggerClick(trigger: HTMLElement): void {
	if (open && anchorEl === trigger && pinned) {
		close();
		return;
	}
	void openFor(trigger, "click");
}

function toggleChip(chip: Chip): void {
	if (chip.disabled) return;
	pinned = true;
	if (chip.kind === "tag") selection = withToggledTag(selection, chip.name);
	else if (chip.kind === "uncategorized")
		selection = withToggledUncategorized(selection);
	else selection = withToggledCategory(selection, chip.name);
}

function clearAll(): void {
	selection = { ...emptySelection(), kinds: selection.kinds };
}

function removeKind(kind: ArchiveKind): void {
	pinned = true;
	selection = withoutKind(selection, kind);
}

function apply(): void {
	const href = url(buildFilterHref(scope, selection));
	close();
	navigateSite(href);
}

function retry(): void {
	loadError = false;
	void ensureItems();
}

/** Sidebar chips are plain links first; with JS a click toggles inside the current selection. */
function handleChipClick(event: MouseEvent, chip: HTMLElement): void {
	if (
		event.defaultPrevented ||
		event.button !== 0 ||
		event.metaKey ||
		event.ctrlKey ||
		event.shiftKey ||
		event.altKey
	) {
		return;
	}
	const chipScope = (chip.dataset.filterScope as FilterScope) || "all";
	const kind = chip.dataset.filterKind;
	const value = chip.dataset.filterValue ?? "";
	// Swup listens for link clicks on the document too; take this one over.
	event.preventDefault();
	event.stopPropagation();

	const current = currentSelection(chipScope);
	const next =
		kind === "tag"
			? withToggledTag(current, value)
			: kind === "uncategorized"
				? withToggledUncategorized(current)
				: withToggledCategory(current, value);

	close();
	navigateSite(url(buildFilterHref(chipScope, next)));
}

function syncChipStates(): void {
	const cache = new Map<FilterScope, FilterSelection>();
	for (const chip of document.querySelectorAll<HTMLElement>(
		"[data-filter-chip]",
	)) {
		const chipScope = (chip.dataset.filterScope as FilterScope) || "all";
		let sel = cache.get(chipScope);
		if (!sel) {
			sel = currentSelection(chipScope);
			cache.set(chipScope, sel);
		}
		const value = chip.dataset.filterValue ?? "";
		const kind = chip.dataset.filterKind;
		const selected =
			kind === "tag"
				? sel.tags.includes(value)
				: kind === "uncategorized"
					? sel.uncategorized
					: sel.categories.includes(value);

		chip.dataset.selected = selected ? "true" : "false";
		if (selected) chip.setAttribute("aria-current", "true");
		else if (!chip.dataset.current) chip.removeAttribute("aria-current");
	}
}

onMount(() => {
	const hoverCapable = () =>
		window.matchMedia("(any-hover: hover) and (min-width: 1024px)").matches;

	const onPointerOver = (event: PointerEvent) => {
		if (event.pointerType === "touch" || !hoverCapable()) return;
		const trigger = (event.target as Element | null)?.closest?.<HTMLElement>(
			"[data-filter-open]",
		);
		if (!trigger) return;
		if (open && anchorEl === trigger) {
			cancelClose();
			return;
		}
		if (openTimer) clearTimeout(openTimer);
		openTimer = setTimeout(() => {
			openTimer = null;
			void openFor(trigger, "hover");
		}, HOVER_OPEN_DELAY);
	};

	const onPointerOut = (event: PointerEvent) => {
		const trigger = (event.target as Element | null)?.closest?.<HTMLElement>(
			"[data-filter-open]",
		);
		if (!trigger) return;
		const to = event.relatedTarget as Node | null;
		if (to && trigger.contains(to)) return;
		if (openTimer) clearTimeout(openTimer);
		openTimer = null;
		scheduleClose();
	};

	const onClick = (event: MouseEvent) => {
		const target = event.target as Element | null;
		if (!target?.closest) return;

		const trigger = target.closest<HTMLElement>("[data-filter-open]");
		if (trigger) {
			event.preventDefault();
			onTriggerClick(trigger);
			return;
		}
		const chip = target.closest<HTMLElement>("[data-filter-chip]");
		if (chip) {
			handleChipClick(event, chip);
			return;
		}
		if (
			open &&
			panelEl &&
			!panelEl.contains(target) &&
			!anchorEl?.contains(target)
		) {
			close();
		}
	};

	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key === "Escape" && open) close(true);
	};

	let frame = 0;
	const onViewportChange = () => {
		if (!open || frame) return;
		frame = requestAnimationFrame(() => {
			frame = 0;
			if (isSheet) return;
			// the anchor scrolls with the page; a hover preview should just go away
			if (!pinned) close();
			else place();
		});
	};

	const bindSwup = () => {
		const swup = getSwup();
		if (swupBound || !swup?.hooks?.on) return;
		swupBound = true;
		swup.hooks.on("visit:start", () => close());
		swup.hooks.on("page:view", () => {
			syncChipStates();
			if (anchorEl && !document.contains(anchorEl)) close();
		});
	};

	document.addEventListener("pointerover", onPointerOver);
	document.addEventListener("pointerout", onPointerOut);
	// capture phase: run before Swup's delegated link handler
	document.addEventListener("click", onClick, true);
	document.addEventListener("keydown", onKeyDown);
	document.addEventListener("swup:enable", bindSwup);
	window.addEventListener("resize", onViewportChange);
	window.addEventListener("scroll", onViewportChange, { passive: true });
	bindSwup();
	syncChipStates();

	return () => {
		clearTimers();
		if (frame) cancelAnimationFrame(frame);
		document.removeEventListener("pointerover", onPointerOver);
		document.removeEventListener("pointerout", onPointerOut);
		document.removeEventListener("click", onClick, true);
		document.removeEventListener("keydown", onKeyDown);
		document.removeEventListener("swup:enable", bindSwup);
		window.removeEventListener("resize", onViewportChange);
		window.removeEventListener("scroll", onViewportChange);
	};
});
</script>

{#if open}
	{#if isSheet}
		<div class="filter-backdrop" aria-hidden="true" on:click={() => close()}></div>
	{/if}
	<div
		bind:this={panelEl}
		class="float-panel filter-panel"
		class:filter-panel-sheet={isSheet}
		style={panelStyle}
		role="dialog"
		aria-label="按分类和标签筛选"
		tabindex="-1"
		on:pointerenter={cancelClose}
		on:pointerleave={scheduleClose}
		on:pointerdown={() => (pinned = true)}
		on:focusin={() => (pinned = true)}
	>
		<div class="fp-head">
			<div class="fp-title">
				筛选
				<span class="fp-total">{facets ? facets.total : "…"}<small>篇</small></span>
			</div>
			<div class="fp-actions">
				{#if hasFilters}
					<button type="button" class="fp-link" on:click={clearAll}>清空</button>
				{/if}
				{#if isSheet}
					<button type="button" class="fp-icon" aria-label="关闭" on:click={() => close(true)}>
						<Icon icon="material-symbols:close-rounded" class="text-xl" />
					</button>
				{/if}
			</div>
		</div>

		{#if selection.kinds.length > 0 || implicitKinds.length > 0}
			<div class="fp-scope">
				{#each selection.kinds as kind (kind)}
					<button type="button" class="fp-kind" on:click={() => removeKind(kind)} aria-label={`移除范围 ${getArchiveKindLabel(kind)}`}>
						范围：{getArchiveKindLabel(kind)}
						<Icon icon="material-symbols:close-rounded" class="text-sm" />
					</button>
				{/each}
				{#each implicitKinds as kind (kind)}
					<span class="fp-kind fp-kind-static">仅限{getArchiveKindLabel(kind)}</span>
				{/each}
			</div>
		{/if}

		<div class="fp-body scroll-soft">
			{#if loading && !items}
				<div class="fp-state">加载中…</div>
			{:else if loadError}
				<div class="fp-state">
					筛选数据加载失败
					<button type="button" class="fp-link" on:click={retry}>重试</button>
				</div>
			{:else if facets}
				{#if categoryChips.length > 0}
					<section>
						<h4 class="fp-label">{i18n(I18nKey.categories)}</h4>
						<div class="fp-chips">
							{#each categoryChips as chip (chip.key)}
								<button
									type="button"
									class="fchip"
									class:fchip-selected={chip.selected}
									disabled={chip.disabled}
									aria-pressed={chip.selected}
									on:click={() => toggleChip(chip)}
								>
									<span class="fchip-name">{chip.name}</span>
									<span class="filter-chip-count">{chip.count}</span>
								</button>
							{/each}
						</div>
					</section>
				{/if}

				<section>
					<div class="fp-label-row">
						<h4 class="fp-label">{i18n(I18nKey.tags)}</h4>
						<label class="fp-search">
							<Icon icon="material-symbols:search" class="text-base" />
							<input
								bind:this={tagInputEl}
								bind:value={tagQuery}
								type="text"
								autocomplete="off"
								spellcheck="false"
								placeholder="搜索标签…"
							/>
						</label>
					</div>
					<div class="fp-chips fp-chips-scroll scroll-soft">
						{#each tagChips as chip (chip.key)}
							<button
								type="button"
								class="fchip"
								class:fchip-selected={chip.selected}
								disabled={chip.disabled}
								aria-pressed={chip.selected}
								on:click={() => toggleChip(chip)}
							>
								<span class="fchip-name">{chip.name}</span>
								<span class="filter-chip-count">{chip.count}</span>
							</button>
						{/each}
						{#if tagChips.length === 0}
							<div class="fp-empty">没有匹配的标签</div>
						{/if}
					</div>
				</section>
			{/if}
		</div>

		<div class="fp-foot">
			<button type="button" class="fp-apply" disabled={!facets} on:click={apply}>
				{applyLabel}
			</button>
		</div>
	</div>
{/if}

<style>
  .filter-panel {
    position: fixed;
    z-index: 70;
    width: min(30rem, calc(100vw - 2rem));
    max-height: min(34rem, calc(100vh - 7rem));
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    padding: 0.875rem;
    outline: none;
    animation: fp-pop 140ms ease-out;
  }

  .filter-panel-sheet {
    left: 0;
    right: 0;
    top: auto;
    bottom: 0;
    width: auto;
    max-height: 78vh;
    border-radius: 1.25rem 1.25rem 0 0;
    padding-bottom: calc(0.875rem + env(safe-area-inset-bottom, 0px));
    animation: fp-sheet 180ms ease-out;
  }

  .filter-backdrop {
    position: fixed;
    inset: 0;
    z-index: 69;
    background: rgba(0, 0, 0, 0.32);
  }

  @keyframes fp-pop {
    from {
      opacity: 0;
      transform: translateY(4px) scale(0.985);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }

  @keyframes fp-sheet {
    from {
      transform: translateY(24px);
      opacity: 0;
    }
    to {
      transform: none;
      opacity: 1;
    }
  }

  .fp-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .fp-title {
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
    font-weight: 700;
    font-size: 1.05rem;
    color: var(--deep-text, inherit);
  }

  :global(.dark) .fp-title {
    color: rgba(255, 255, 255, 0.92);
  }

  .fp-total {
    font-size: 0.8125rem;
    font-weight: 700;
    color: var(--primary);
    font-variant-numeric: tabular-nums;
  }

  .fp-total small {
    margin-left: 0.125rem;
    font-weight: 500;
    opacity: 0.8;
  }

  .fp-actions {
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }

  .fp-link {
    font-size: 0.8125rem;
    font-weight: 600;
    padding: 0.25rem 0.5rem;
    border-radius: 0.5rem;
    color: var(--primary);
    cursor: pointer;
  }

  .fp-link:hover {
    background: var(--btn-plain-bg-hover);
  }

  .fp-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 2rem;
    height: 2rem;
    border-radius: 0.5rem;
    color: inherit;
    cursor: pointer;
  }

  .fp-icon:hover {
    background: var(--btn-plain-bg-hover);
  }

  .fp-scope {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
  }

  .fp-kind {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    font-size: 0.75rem;
    font-weight: 600;
    line-height: 1;
    padding: 0.35rem 0.55rem;
    border-radius: 9999px;
    background: var(--btn-regular-bg);
    color: var(--btn-content);
    cursor: pointer;
  }

  .fp-kind-static {
    cursor: default;
    opacity: 0.85;
  }

  :global(.dark) .fp-kind {
    color: rgba(255, 255, 255, 0.78);
  }

  .fp-body {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 1rem;
    padding-right: 0.125rem;
  }

  .fp-label {
    font-size: 0.8125rem;
    font-weight: 700;
    margin: 0 0 0.5rem;
    color: rgba(0, 0, 0, 0.6);
  }

  :global(.dark) .fp-label {
    color: rgba(255, 255, 255, 0.6);
  }

  .fp-label-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    margin-bottom: 0.5rem;
  }

  .fp-label-row .fp-label {
    margin: 0;
  }

  .fp-search {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    height: 1.875rem;
    padding: 0 0.5rem;
    border-radius: 0.5rem;
    background: var(--btn-regular-bg);
    color: var(--btn-content);
    min-width: 0;
    width: 11rem;
  }

  :global(.dark) .fp-search {
    color: rgba(255, 255, 255, 0.78);
  }

  .fp-search input {
    min-width: 0;
    width: 100%;
    background: transparent;
    outline: none;
    font-size: 0.8125rem;
    color: inherit;
  }

  .fp-search input::placeholder {
    color: inherit;
    opacity: 0.55;
  }

  .fp-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .fp-chips-scroll {
    max-height: 15rem;
    overflow-y: auto;
    padding: 0.125rem;
  }

  .fchip {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    min-height: 2rem;
    max-width: 100%;
    padding: 0.25rem 0.75rem;
    border-radius: 0.5rem;
    font-size: 0.875rem;
    background: var(--btn-regular-bg);
    color: var(--btn-content);
    cursor: pointer;
    transition: background-color 150ms ease, opacity 150ms ease;
  }

  .fchip:hover:not(:disabled) {
    background: var(--btn-regular-bg-hover);
  }

  .fchip:active:not(:disabled) {
    background: var(--btn-regular-bg-active);
  }

  :global(.dark) .fchip {
    color: rgba(255, 255, 255, 0.78);
  }

  .fchip-name {
    min-width: 0;
    overflow-wrap: anywhere;
    text-align: left;
  }

  .fchip-selected {
    outline: 2px solid var(--primary);
    background: var(--btn-regular-bg-hover);
  }

  .fchip:disabled {
    opacity: 0.38;
    cursor: not-allowed;
  }

  .fchip:disabled :global(.filter-chip-count) {
    color: inherit;
  }

  .fp-state,
  .fp-empty {
    padding: 1.25rem 0.5rem;
    text-align: center;
    font-size: 0.8125rem;
    color: rgba(0, 0, 0, 0.55);
  }

  :global(.dark) .fp-state,
  :global(.dark) .fp-empty {
    color: rgba(255, 255, 255, 0.55);
  }

  .fp-empty {
    width: 100%;
    padding: 0.75rem 0;
  }

  .fp-foot {
    display: flex;
  }

  .fp-apply {
    flex: 1;
    height: 2.5rem;
    border-radius: 0.75rem;
    font-size: 0.875rem;
    font-weight: 700;
    color: white;
    background: var(--primary);
    cursor: pointer;
    transition: filter 150ms ease, opacity 150ms ease;
  }

  :global(.dark) .fp-apply {
    color: oklch(0.2 0.02 var(--hue));
  }

  .fp-apply:hover:not(:disabled) {
    filter: brightness(1.06);
  }

  .fp-apply:active:not(:disabled) {
    filter: brightness(0.94);
  }

  .fp-apply:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
</style>
