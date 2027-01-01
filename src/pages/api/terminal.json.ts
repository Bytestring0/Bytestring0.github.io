import { parse } from "node-html-parser";
import { getSortedPosts } from "../../utils/content-utils";
import { initPostIdMap } from "../../utils/permalink-utils";
import { getPostUrl } from "../../utils/url-utils";

// 只导出公开正文的可读文本，不提供 vault 路径、源文件、frontmatter 或附件。
export async function GET() {
	const posts = await getSortedPosts();
	initPostIdMap(posts);
	const articles = posts
		.filter(
			({ data }) =>
				!data.draft && data.publish !== false && !data.encrypted,
		)
		.map((post) => {
			// 保留高亮代码的实际文本，而不是把 <pre> 中的标签当作源码。
			const html = parse(post.rendered?.html ?? "", {
				blockTextElements: { script: true, style: true },
			});
			// Keep the source once, without the visual and MathML duplicates.
			for (const formula of html.querySelectorAll(".katex")) {
				const tex = formula.querySelector("annotation");
				if (tex) formula.replaceWith(tex);
			}
			for (const el of html.querySelectorAll(
				"script,style,template,noscript,[hidden],.anchor,.katex-html,.gutter,svg",
			))
				el.remove();
			return {
				title: post.data.title,
				category: post.data.category || "未分类",
				url: getPostUrl(post),
				text: html.structuredText || post.data.description || "",
			};
		});
	return Response.json(articles);
}
