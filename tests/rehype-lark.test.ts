import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
	LARK_EMOJIS,
	LarkReactionComponent,
} from "../src/plugins/rehype-component-lark.mjs";

test("all registered lark emojis have corresponding local asset files", () => {
	for (const [key, emoji] of Object.entries(LARK_EMOJIS)) {
		const filePath = path.join(process.cwd(), "public", emoji.src);
		assert.ok(
			fs.existsSync(filePath),
			`missing asset for "${key}": ${filePath}`,
		);
	}
	assert.equal(Object.keys(LARK_EMOJIS).length, 14);
});

test("renders pipe shorthand :lark[GET|社亦园] with emoji, separator, and user", () => {
	const node = LarkReactionComponent({}, [
		{ type: "text", value: "GET|社亦园" },
	]);
	assert.equal(node.tagName, "span");
	assert.deepEqual(node.properties.className, ["lark-reaction-pill"]);
	assert.equal(node.properties.dataLarkEmoji, "get");
	assert.equal(node.children.length, 3);
	assert.equal(node.children[0].properties.ariaLabel, "GET");
	assert.match(
		String(node.children[0].properties.style),
		/\/images\/lark\/get\.webp/,
	);
	assert.equal(node.children[2].children[0].value, "社亦园");
});

test("supports symbol, +/-1, and Chinese aliases in pipe shorthand", () => {
	const cases = [
		["LGTM|社亦园", "lgtm", "LGTM"],
		["Thanks|社亦园", "thanks", "Thanks"],
		["OK|社亦园", "ok", "OK"],
		["Yes|社亦园", "yes", "Yes"],
		["No|社亦园", "no", "No"],
		["✔|社亦园", "right", "✔"],
		["Right|社亦园", "right", "✔"],
		["❌|社亦园", "wrong", "❌"],
		["WRONG|社亦园", "wrong", "❌"],
		["lGtM|社亦园", "lgtm", "LGTM"],
		["+1|社亦园", "plus1", "+1"],
		["-1|社亦园", "minus1", "-1"],
		["敲键盘|社亦园", "typing", "敲键盘"],
		["在做了|社亦园", "onit", "在做了"],
		["稍等|社亦园", "wait", "稍等"],
	];
	for (const [input, expectedKey, expectedLabel] of cases) {
		const node = LarkReactionComponent({}, [{ type: "text", value: input }]);
		assert.equal(node.properties.dataLarkEmoji, expectedKey);
		assert.equal(node.children[0].properties.ariaLabel, expectedLabel);
		assert.equal(node.children[2].children[0].value, "社亦园");
	}
});

test("renders bare attribute shorthand :lark[社亦园]{done}", () => {
	const node = LarkReactionComponent({ done: "" }, [
		{ type: "text", value: "社亦园" },
	]);
	assert.equal(node.properties.dataLarkEmoji, "done");
	assert.equal(node.children.length, 3);
	assert.equal(node.children[0].properties.ariaLabel, "DONE");
	assert.equal(node.children[2].children[0].value, "社亦园");
});

test("renders emoji-only pill when no username is supplied", () => {
	const node = LarkReactionComponent({}, [{ type: "text", value: "敲键盘" }]);
	assert.equal(node.properties.dataLarkEmoji, "typing");
	assert.equal(node.children.length, 1);
	assert.equal(node.children[0].properties.ariaLabel, "敲键盘");
});

test("falls back safely on unknown emoji key", () => {
	const node = LarkReactionComponent({}, [
		{ type: "text", value: "UNKNOWN|社亦园" },
	]);
	assert.deepEqual(node.properties.className, ["lark-reaction-fallback"]);
});
