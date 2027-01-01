import { visit } from "unist-util-visit";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

async function reserveImageSpace(props) {
	try {
		const file = new URL(`../../public${props.src}`, import.meta.url);
		const meta = await sharp(fileURLToPath(file)).metadata();
		const { width, height } = meta.autoOrient ?? meta;
		if (width && height) {
			props.width = width;
			props.height = height;
		}
	} catch {
		// 浏览器可能支持构建环境无法识别的格式，保留原始图片地址。
	}
}

export function rehypeImageWidth() {
	const regex = / w-([0-9]+)%/;

	return async (tree) => {
		const pending = [];
		let first = true;
		visit(tree, "element", (node, index, parent) => {
			if (node.tagName !== "img") return;
			const props = node.properties;
			if (/^\/_obsidian\/[a-f0-9]{24}\.(png|jpe?g|webp|gif|avif)$/i.test(props?.src)) {
				if (!first) props.loading ??= "lazy";
				first = false;
				if (!props.width && !props.height && !regex.test(props.alt || ""))
					pending.push(reserveImageSpace(props));
			}
			if (props?.alt) {
				const alt = node.properties.alt;
				const match = alt.match(regex);

				if (match) {
					const width = match[1];
					node.properties.alt = alt.replace(regex, "").trim();
					node.properties.style = `width: ${width}%; display: block; margin: 0 auto;`;
					// Remove width and height attributes if they were set by Astro optimization
					delete node.properties.width;
					delete node.properties.height;

					const figureChildren = [node];

					if (node.properties.title) {
						const figcaption = {
							type: "element",
							tagName: "figcaption",
							properties: {
								style: "text-align: center; margin-top: 0.5em; font-size: 0.9em; color: #666;",
							},
							children: [
								{
									type: "text",
									value: node.properties.title,
								},
							],
						};
						figureChildren.push(figcaption);
					}

					const figure = {
						type: "element",
						tagName: "figure",
						properties: {
							style: "margin: 1em 0;",
						},
						children: figureChildren,
					};

					if (parent && index !== undefined) {
						parent.children[index] = figure;
					}
				}
			}
		});
		await Promise.all(pending);
	};
}

