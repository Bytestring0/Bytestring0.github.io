import type { CollectionEntry } from "astro:content";
import { permalinkConfig } from "../config";
import { generatePermalinkSlug } from "./permalink-utils";

export function removeFileExtension(id: string): string {
	return id.replace(/\.(md|mdx|markdown)$/i, "");
}

export function getPostUrl(post: CollectionEntry<"posts">): string {
	const path = post.data.permalink || permalinkConfig.enable
		? generatePermalinkSlug(post)
		: `posts/${post.data.alias || removeFileExtension(post.id)}`;
	return `/${import.meta.env.BASE_URL}/${path}/`.replace(/\/+/g, "/");
}
