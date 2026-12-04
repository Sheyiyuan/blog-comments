/**
 * 注音（Ruby）支持。两种写法最终输出一致：
 *
 *   1) 指令式（表格内安全）：:ruby[汉字]{rt="hànzì"}
 *   2) 简写式：{汉字|hànzì}
 *
 * 产物：<ruby class="md-ruby">汉字<rt>hànzì</rt></ruby>
 *
 * 注意：本插件必须放在 remarkPlugins 中 `parseDirectiveNode` **之后**，
 * 因为它依赖 parseDirectiveNode 已完成的指令解析结果，并会自行接管
 * hName / hProperties，避免被后者覆盖。
 */
import { SKIP, visit } from "unist-util-visit";

const SHORT_FORM = /(?<!\\)\{([^{}|｜\n]+?)[|｜]([^{}|｜\n]+?)\}/g;

/** 构造 <rt> 节点（不参与搜索索引） */
function createRt(value) {
	return {
		type: "textDirective",
		name: "rt",
		data: {
			hName: "rt",
			hProperties: { "data-pagefind-ignore": true },
		},
		children: [{ type: "text", value }],
	};
}

/** 构造 <ruby> 节点 */
function createRuby(base, rt) {
	return {
		type: "textDirective",
		name: "ruby",
		data: {
			hName: "ruby",
			hProperties: { class: "md-ruby" },
		},
		children: [{ type: "text", value: base }, createRt(rt)],
	};
}

/** 把 {词|注音} 拆成节点数组；不匹配时返回 null */
function splitShortForm(value) {
	if (!value.includes("{") && !value.includes("｜")) return null;

	SHORT_FORM.lastIndex = 0;
	const nodes = [];
	let last = 0;
	let match = SHORT_FORM.exec(value);

	while (match) {
		const base = match[1].trim();
		const rt = match[2].trim();

		if (base && rt) {
			if (match.index > last) {
				nodes.push({ type: "text", value: value.slice(last, match.index) });
			}
			nodes.push(createRuby(base, rt));
			last = match.index + match[0].length;
		}

		match = SHORT_FORM.exec(value);
	}

	if (nodes.length === 0) return null;

	if (last < value.length) {
		nodes.push({ type: "text", value: value.slice(last) });
	}

	return nodes;
}

export function remarkRuby() {
	return (tree) => {
		// 1) 指令式：:ruby[汉字]{rt="hànzì"}
		visit(tree, "textDirective", (node) => {
			if (node.name !== "ruby") return;

			const children = node.children ?? [];
			const hasRtChild = children.some(
				(child) => child.type === "textDirective" && child.name === "rt",
			);

			node.data = {
				...(node.data ?? {}),
				hName: "ruby",
				hProperties: { class: "md-ruby" },
			};

			if (hasRtChild) return;

			const attributes = node.attributes ?? {};
			const rt = typeof attributes.rt === "string" ? attributes.rt.trim() : "";

			delete attributes.rt;
			node.attributes = attributes;

			if (!rt) return;

			// 标签为空时（:ruby[]{rt="..."}）退化为普通文本，避免产出空的 <ruby>
			if (children.length === 0) {
				node.type = "text";
				node.value = rt;
				delete node.data;
				delete node.attributes;
				delete node.children;
				return;
			}

			node.children = [...children, createRt(rt)];
		});

		// 2) 简写式：{汉字|hànzì}
		visit(tree, "text", (node, index, parent) => {
			if (!parent || typeof index !== "number") return;
			if (!node.value) return;

			const pieces = splitShortForm(node.value);
			if (!pieces) return;

			parent.children.splice(index, 1, ...pieces);
			return [SKIP, index + pieces.length];
		});
	};
}
