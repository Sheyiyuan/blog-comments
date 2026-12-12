import type { AstroIntegration } from "@swup/astro";

declare global {
	interface Window {
		// type from '@swup/astro' is incorrect
		swup: AstroIntegration;
		/** 外篇客户端脚本只挂一次全局监听，跨 swup 页面切换复用 */
		__fictionBound?: boolean;
		pagefind: {
			search: (query: string) => Promise<{
				results: Array<{
					id?: string;
					data: () => Promise<SearchResult>;
				}>;
			}>;
			options?: (opts: Record<string, unknown>) => Promise<void>;
		};
	}
}

export interface SearchSubResult {
	title: string;
	url: string;
	excerpt: string;
	anchor?: {
		element: string;
		id: string;
		text: string;
		location: number;
	};
}

export interface SearchResult {
	url: string;
	meta: {
		title: string;
		[key: string]: string;
	};
	excerpt: string;
	content?: string;
	word_count?: number;
	filters?: Record<string, string[]>;
	anchors?: Array<{
		element: string;
		id: string;
		text: string;
		location: number;
	}>;
	weighted_locations?: Array<{
		weight: number;
		balanced_score: number;
		location: number;
	}>;
	locations?: number[];
	raw_content?: string;
	raw_url?: string;
	sub_results?: SearchSubResult[];
}
