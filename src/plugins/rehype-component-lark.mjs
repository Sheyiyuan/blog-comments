/// <reference types="mdast" />
import { h } from "hastscript";

export const LARK_EMOJIS = {
	get: { src: "/images/lark/get.webp", label: "GET" },
	done: { src: "/images/lark/done.webp", label: "DONE" },
	lgtm: { src: "/images/lark/lgtm.webp", label: "LGTM" },
	thanks: { src: "/images/lark/thanks.webp", label: "Thanks", wide: true },
	ok: { src: "/images/lark/ok.webp", label: "OK", wide: true },
	yes: { src: "/images/lark/yes.webp", label: "Yes", wide: true },
	no: { src: "/images/lark/no.webp", label: "No", wide: true },
	right: { src: "/images/lark/right.webp", label: "✔" },
	wrong: { src: "/images/lark/wrong.webp", label: "❌" },
	plus1: { src: "/images/lark/plus1.webp", label: "+1" },
	minus1: { src: "/images/lark/minus1.webp", label: "-1" },
	typing: { src: "/images/lark/typing.webp", label: "敲键盘" },
	onit: { src: "/images/lark/onit.webp", label: "在做了", wide: true },
	wait: { src: "/images/lark/wait.webp", label: "稍等", wide: true },
};

export const LARK_EMOJI_ALIASES = {
	get: "get",
	收到: "get",
	done: "done",
	完成: "done",
	lgtm: "lgtm",
	我看行: "lgtm",
	thanks: "thanks",
	thank: "thanks",
	thx: "thanks",
	谢谢: "thanks",
	ok: "ok",
	yes: "yes",
	no: "no",
	right: "right",
	check: "right",
	checkmark: "right",
	"✔": "right",
	"✓": "right",
	"✅": "right",
	勾: "right",
	对: "right",
	正确: "right",
	wrong: "wrong",
	cross: "wrong",
	crossmark: "wrong",
	"❌": "wrong",
	"✘": "wrong",
	"×": "wrong",
	叉: "wrong",
	错: "wrong",
	错误: "wrong",
	"+1": "plus1",
	plus1: "plus1",
	plusone: "plus1",
	jiayi: "plus1",
	"-1": "minus1",
	minus1: "minus1",
	minusone: "minus1",
	typing: "typing",
	keyboard: "typing",
	敲键盘: "typing",
	onit: "onit",
	workingonit: "onit",
	在做了: "onit",
	wait: "wait",
	onesecond: "wait",
	稍等: "wait",
};

function normalizeEmojiKey(raw) {
	if (typeof raw !== "string") return null;
	const trimmed = raw.trim().toLowerCase();
	if (!trimmed) return null;
	return LARK_EMOJI_ALIASES[trimmed] ?? null;
}

function extractText(children) {
	if (!Array.isArray(children)) return "";
	let out = "";
	for (const child of children) {
		if (!child) continue;
		if (child.type === "text" && typeof child.value === "string") {
			out += child.value;
		} else if (Array.isArray(child.children)) {
			out += extractText(child.children);
		}
	}
	return out.trim();
}

function resolveEmojiKey(properties, rawText) {
	const explicit = properties?.emoji ?? properties?.type ?? properties?.e;
	const explicitKey = normalizeEmojiKey(explicit);
	if (explicitKey) {
		return { key: explicitKey, user: rawText };
	}

	// Support bare attribute shorthand such as :lark[社亦园]{get} or :lark[社亦园]{lgtm}
	if (properties) {
		for (const propKey of Object.keys(properties)) {
			const matched = normalizeEmojiKey(propKey);
			if (matched) {
				return { key: matched, user: rawText };
			}
		}
	}

	// Support pipe shorthand such as :lark[GET|社亦园], :lark[+1|社亦园], :lark[在做了|社亦园], :lark[✔|社亦园]
	const pipeMatch = rawText.match(/^([^|｜]+?)\s*[|｜]\s*(.*)$/);
	if (pipeMatch) {
		const matched = normalizeEmojiKey(pipeMatch[1]);
		if (matched) {
			return { key: matched, user: pipeMatch[2].trim() };
		}
	}

	// Support emoji-only shorthand such as :lark[LGTM] or :lark[敲键盘]
	const bareKey = normalizeEmojiKey(rawText);
	if (bareKey) {
		return { key: bareKey, user: "" };
	}

	return null;
}

/**
 * Renders a Feishu/Lark-style inline message reaction pill in Markdown/MDX.
 *
 * Supported syntaxes:
 * - `:lark[GET|社亦园]`, `:lark[+1|社亦园]`, `:lark[✔|社亦园]`, `:lark[在做了|社亦园]`
 * - `:lark[社亦园]{lgtm}`, `:lark[社亦园]{emoji=thanks}`
 * - `:lark[敲键盘]`, `:lark{done}` (emoji-only pill)
 *
 * @param {Record<string, unknown>} properties
 * @param {import('mdast').RootContent[]} children
 */
export function LarkReactionComponent(properties = {}, children = []) {
	const rawText = extractText(children);
	const resolved = resolveEmojiKey(properties, rawText);

	if (!resolved) {
		return h("span", { class: "lark-reaction-fallback" }, rawText || "lark");
	}

	const emoji = LARK_EMOJIS[resolved.key];
	const emojiStyle = emoji.wide
		? `background-image: url('${emoji.src}'); width: 1.125rem;`
		: `background-image: url('${emoji.src}')`;

	const parts = [
		h("span", {
			class: "lark-reaction-emoji",
			style: emojiStyle,
			role: "img",
			"aria-label": emoji.label,
		}),
	];

	if (resolved.user) {
		parts.push(
			h("span", { class: "lark-reaction-sep", "aria-hidden": "true" }),
			h("span", { class: "lark-reaction-user" }, resolved.user),
		);
	}

	return h(
		"span",
		{
			class: "lark-reaction-pill",
			"data-lark-emoji": resolved.key,
		},
		parts,
	);
}
