import { getCollection } from "astro:content";
import { initPostIdMap } from "./permalink-utils";
import { getPostUrl } from "./url-utils";

export async function getSortedPosts() {
	const posts = await getCollection("posts", ({ data }) =>
		data.publish !== false && (!import.meta.env.PROD || !data.draft),
	);
	return posts.sort(({ data: a }, { data: b }) => {
		if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
		if (a.pinned && a.priority !== b.priority)
			return (a.priority ?? Infinity) - (b.priority ?? Infinity);
		return +b.published - +a.published;
	});
}

export async function getSortedPostsList() {
	const posts = await getSortedPosts();
	initPostIdMap(posts);
	return posts.map((post) => ({
		id: post.id,
		data: post.data,
		url: getPostUrl(post),
	}));
}
