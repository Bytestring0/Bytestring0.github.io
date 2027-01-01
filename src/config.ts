export const siteConfig = {
	title: "Bytestring Blog",
	subtitle: "Share",
	siteURL: "https://bytestring.top/",
	lang: "zh_CN",
};

export const profileConfig = {
	name: "Bytestring",
	bio: "我去，不早说",
	links: [
		{ name: "Bilibili", url: "https://space.bilibili.com/407973183" },
		{ name: "GitHub", url: "https://github.com/Bytestring0" },
	],
};

export const licenseConfig = {
	enable: true,
	name: "CC BY-NC-SA 4.0",
	url: "https://creativecommons.org/licenses/by-nc-sa/4.0/",
};

// 文章自己的 permalink 优先；未启用时使用 alias 或笔记路径。
export const permalinkConfig = {
	enable: false,
	format: "%postname%",
};
