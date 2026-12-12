import I18nKey from "../i18n/i18nKey";
import { i18n } from "../i18n/translation";
import type { ArchiveKind } from "./archive-list.ts";

/** Display name of a content kind, shared by the filter panel and the archive. */
export function getArchiveKindLabel(kind: ArchiveKind): string {
	switch (kind) {
		case "post":
			return i18n(I18nKey.passage);
		case "note":
			return i18n(I18nKey.notes);
		case "essay":
			return i18n(I18nKey.essays);
		default:
			return i18n(I18nKey.fiction);
	}
}
