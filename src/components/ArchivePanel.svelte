<script lang="ts">
import Icon from "@iconify/svelte";
import { onMount } from "svelte";

import I18nKey from "../i18n/i18nKey";
import { i18n } from "../i18n/translation";
import {
	type ArchiveKind,
	type ArchiveListItem,
	filterArchiveItems,
} from "../utils/archive-list";
import {
	buildFilterHref,
	emptySelection,
	type FilterSelection,
	parseFilterQuery,
	withoutKind,
	withToggledCategory,
	withToggledTag,
	withToggledUncategorized,
} from "../utils/filter-core";
import { getArchiveKindLabel } from "../utils/filter-labels";
import { navigateSite } from "../utils/navigate";
import { url } from "../utils/url-utils";

export let sortedPosts: ArchiveListItem[] = [];

let selection: FilterSelection = emptySelection();

type Post = ArchiveListItem;

const kindLabel: Record<ArchiveKind, string> = {
	post: getArchiveKindLabel("post"),
	note: getArchiveKindLabel("note"),
	essay: getArchiveKindLabel("essay"),
	fiction: getArchiveKindLabel("fiction"),
};

interface ActiveChip {
	key: string;
	prefix: string;
	label: string;
	next: FilterSelection;
}

function buildActiveChips(sel: FilterSelection): ActiveChip[] {
	const chips: ActiveChip[] = [];
	for (const kind of sel.kinds) {
		chips.push({
			key: `type:${kind}`,
			prefix: "范围",
			label: getArchiveKindLabel(kind),
			next: withoutKind(sel, kind),
		});
	}
	for (const category of sel.categories) {
		chips.push({
			key: `category:${category}`,
			prefix: i18n(I18nKey.categories),
			label: category,
			next: withToggledCategory(sel, category),
		});
	}
	if (sel.uncategorized) {
		chips.push({
			key: "uncategorized",
			prefix: i18n(I18nKey.categories),
			label: i18n(I18nKey.uncategorized),
			next: withToggledUncategorized(sel),
		});
	}
	for (const tag of sel.tags) {
		chips.push({
			key: `tag:${tag}`,
			prefix: i18n(I18nKey.tags),
			label: tag,
			next: withToggledTag(sel, tag),
		});
	}
	return chips;
}

function navigateTo(next: FilterSelection) {
	navigateSite(url(buildFilterHref("all", next)));
}

interface Group {
	year: number;
	posts: Post[];
}

let groups: Group[] = [];

$: activeChips = buildActiveChips(selection);
$: total = groups.reduce((sum, group) => sum + group.posts.length, 0);

function formatDate(date: Date) {
	const month = (date.getMonth() + 1).toString().padStart(2, "0");
	const day = date.getDate().toString().padStart(2, "0");
	return `${month}-${day}`;
}

function toDate(value: Date | string) {
	if (value instanceof Date) return value;
	return new Date(value);
}

function formatTag(tagList: string[]) {
	return tagList.map((t) => `#${t}`).join(" ");
}

onMount(async () => {
	selection = parseFilterQuery(window.location.search);

	let filteredPosts: Post[] = filterArchiveItems(sortedPosts, selection);

	const grouped = filteredPosts.reduce(
		(acc, post) => {
			const published = toDate(post.data.published);
			const year = published.getFullYear();
			if (!acc[year]) {
				acc[year] = [];
			}
			acc[year].push({
				...post,
				data: {
					...post.data,
					published,
				},
			});
			return acc;
		},
		{} as Record<number, Post[]>,
	);

	const groupedPostsArray = Object.keys(grouped).map((yearStr) => ({
		year: Number.parseInt(yearStr, 10),
		posts: grouped[Number.parseInt(yearStr, 10)],
	}));

	groupedPostsArray.sort((a, b) => b.year - a.year);

	groups = groupedPostsArray;
});
</script>

<div class="card-base onload-animation px-8 py-6" style="animation-delay: var(--content-delay);">
    {#if activeChips.length > 0}
        <div class="flex flex-wrap items-center gap-2 pb-4 mb-2 border-b border-dashed border-[var(--line-divider)]">
            <span class="text-sm text-50">当前筛选</span>
            {#each activeChips as chip (chip.key)}
                <button
                    type="button"
                    aria-label={`移除筛选 ${chip.prefix}：${chip.label}`}
                    on:click={() => navigateTo(chip.next)}
                    class="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-sm cursor-pointer transition
                        bg-[var(--btn-regular-bg)] hover:bg-[var(--btn-regular-bg-hover)] active:bg-[var(--btn-regular-bg-active)]
                        text-[var(--btn-content)] dark:text-white/80"
                >
                    <span class="opacity-60">{chip.prefix}</span>
                    <span class="font-medium">{chip.label}</span>
                    <Icon icon="material-symbols:close-rounded" class="text-base opacity-70" />
                </button>
            {/each}
            <button
                type="button"
                on:click={() => navigateTo(emptySelection())}
                class="text-sm font-medium px-2 py-1 rounded-lg cursor-pointer text-[var(--primary)] hover:bg-[var(--btn-plain-bg-hover)] transition"
            >
                清除全部
            </button>
            <span class="ml-auto text-sm text-50">
                共 <b class="text-[var(--primary)] tabular-nums">{total}</b> 篇
            </span>
        </div>
    {/if}
    {#if groups.length === 0}
        <div class="flex flex-col items-center justify-center gap-3 py-8 text-center">
            <img src="/icons/32.webp" alt="放大镜搜索" width="80" height="80" class="w-20 h-20 object-contain select-none" />
            <p class="text-75">没有找到匹配的条目。</p>
        </div>
    {/if}
    {#each groups as group}
        <div>
            <div class="flex flex-row w-full items-center h-[3.75rem]">
                <div class="w-[15%] md:w-[10%] transition text-2xl font-bold text-right text-75">
                    {group.year}
                </div>
                <div class="w-[15%] md:w-[10%]">
                    <div
                            class="h-3 w-3 bg-none rounded-full outline outline-[var(--primary)] mx-auto
                  -outline-offset-[2px] z-50 outline-3"
                    ></div>
                </div>
                <div class="w-[70%] md:w-[80%] transition text-left text-50">
                    {group.posts.length} {i18n(group.posts.length === 1 ? I18nKey.postCount : I18nKey.postsCount)}
                </div>
            </div>

            {#each group.posts as post}
                <a
                    href={post.url}
                        aria-label={post.data.title}
                        class="group btn-plain !block h-10 w-full rounded-lg hover:text-[initial]"
                >
                    <div class="flex flex-row justify-start items-center h-full">
                        <!-- date -->
                        <div class="w-[15%] md:w-[10%] transition text-sm text-right text-50">
                                {formatDate(toDate(post.data.published))}
                        </div>

                        <!-- dot and line -->
                        <div class="w-[15%] md:w-[10%] relative dash-line h-full flex items-center">
                            <div
                                    class="transition-all mx-auto w-1 h-1 rounded group-hover:h-5
                       bg-[oklch(0.5_0.05_var(--hue))] group-hover:bg-[var(--primary)]
                       outline outline-4 z-50
                       outline-[var(--card-bg)]
                       group-hover:outline-[var(--btn-plain-bg-hover)]
                       group-active:outline-[var(--btn-plain-bg-active)]"
                            ></div>
                        </div>

                        <!-- post title -->
                        <div
                                class="w-[70%] md:max-w-[65%] md:w-[65%] text-left font-bold
                     group-hover:translate-x-1 transition-all group-hover:text-[var(--primary)]
                     text-75 pr-8 whitespace-nowrap overflow-ellipsis overflow-hidden"
                        >
                            <span class="mr-2 font-medium text-30">{kindLabel[post.kind]}</span>{post.data.title}
                        </div>

                        <!-- tag list -->
                        <div
                                class="hidden md:block md:w-[15%] text-left text-sm transition
                     whitespace-nowrap overflow-ellipsis overflow-hidden text-30"
                        >
                            {formatTag(post.data.tags)}
                        </div>
                    </div>
                </a>
            {/each}
        </div>
    {/each}
</div>
