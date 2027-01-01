import { createKernel, type FsTree, type KernelHandle } from "unkernel/web";
import rgUrl from "../../assets/linux/rg-aarch64.gz?url";
import shellUrl from "../../assets/linux/shell-aarch64.tgz?url";
import toolsUrl from "../../assets/linux/tools-aarch64.tgz?url";
import zshrc from "../../assets/linux/init.zsh?raw";
import runtime from "../../assets/linux/runtime-aarch64.tgz?url";
import python from "../../assets/linux/python-aarch64.tgz?url";
import gcc from "../../assets/linux/gcc-aarch64.tgz?url";
import binutils from "../../assets/linux/binutils-aarch64.tgz?url";
import vim from "../../assets/linux/vim-aarch64.tgz?url";
import iverilog from "../../assets/linux/iverilog-aarch64.tgz?url";
import yosys from "../../assets/linux/yosys-aarch64.tgz?url";
import spice from "../../assets/linux/spice-aarch64.tgz?url";
import gtk from "../../assets/linux/gtk-aarch64.tgz?url";

const examples = import.meta.glob<string>("../../assets/linux/examples/*", {
	eager: true,
	query: "?raw",
	import: "default",
});

export async function boot(signal: AbortSignal) {
	// Rootfs and scratch files live in guest RAM. Pages are allocated on first use.
	const vm = await createKernel({ worker: true, memoryMiB: 1024, signal });
	if (signal.aborted) {
		await vm.stop();
		throw signal.reason;
	}
	signal.addEventListener("abort", () => void vm.stop(), { once: true });
	return vm;
}

interface Article {
	title: string;
	category: string;
	url: string;
	text: string;
}

function filename(value: string) {
	return (
		value
			.trim()
			.replace(/[\x00-\x1f/\\]/g, "_")
			.replace(/^[.-]+/, "_")
			.slice(0, 75) || "_"
	);
}

async function mountBlog(
	vm: KernelHandle,
	signal: AbortSignal,
	open: (url: string) => void,
) {
	const response = await fetch("/api/terminal.json", { signal });
	if (!response.ok) throw Error(`文章索引 HTTP ${response.status}`);
	const posts: Article[] = await response.json();
	const articles: Record<string, FsTree> = Object.create(null);
	const routes = new Map<string, string>();
	for (const post of posts) {
		const category = filename(post.category);
		const folder = (articles[category] ??= Object.create(null));
		const title = filename(post.title);
		let name = `${title}.txt`;
		for (let i = 2; name in folder; i++) name = `${title}-${i}.txt`;
		folder[name] = `${post.title}\n${post.url}\n\n${post.text}\n`;
		const url = new URL(post.url, location.origin);
		if (url.origin === location.origin)
			routes.set(`/blog/articles/${category}/${name}`, url.pathname);
	}
	await vm.mount(
		"/blog",
		{
			articles,
			"README.txt": [
				"tree /blog/articles             查看公开文章",
				"rg -n 时序 /blog/articles       搜索正文",
				"open 文件路径                  在博客中打开文章",
				"toc                           列出当前文章的章节",
				"goto 3                        跳到目录中第 3 节",
				"cd /workspace                  临时读写目录",
				"blog / lab                    进入文章目录 / 工作区",
				"Tab / Shift+Tab               补全、选择下一项 / 上一项",
				"Ctrl+R / →                    搜索历史 / 接受灰色建议",
				"Ctrl+Shift+C / V              复制选区 / 粘贴",
				"nvim main.c   ·   :w 保存   :q 退出   :vsp 分窗   Ctrl+W w 切换",
				"gcc main.c -o main && ./main   ·   python3 script.py",
				"git · nano · htop · jq · fzf · tmux · sqlite3 · lua · tcc",
				"首次调用开发工具时从本站加载，虚拟机不访问外网。",
				"cd /workspace/examples",
				"make sim      Icarus Verilog 仿真，生成 counter.vcd",
				"make wave     GTKWave 查看波形，窗口内可切回终端",
				"make synth    Yosys 综合，生成 netlist.v",
				"make mos      SKY130 NMOS 直流扫描，生成 transfer.dat",
				"busybox --list                 查看内置工具",
				"最小化保留当前会话；关闭终端或刷新网页将清空本次修改。\n",
			].join("\n"),
		},
		{ readOnly: true },
	);
	// 只接受已挂载文件的路径，绝不把命令参数作为 URL 或宿主命令执行。
	await vm.addCommand("open", ({ args, cwd }) => {
		const arg = args.join(" ");
		const parts: string[] = [];
		for (const part of `${arg.startsWith("/") ? "" : cwd}/${arg}`.split(
			"/",
		)) {
			if (part === "..") parts.pop();
			else if (part && part !== ".") parts.push(part);
		}
		const url = routes.get(`/${parts.join("/")}`);
		if (!url || signal.aborted)
			return "用法：open /blog/articles/分类/文章.txt\n";
		open(url);
		return 0;
	});
}

async function install(
	vm: KernelHandle,
	signal: AbortSignal,
	name: string,
	url: string,
) {
	const response = await fetch(url, { signal });
	if (!response.ok) throw Error(`${name} HTTP ${response.status}`);
	// 开发服务器可能已解压，不能根据文件后缀判断。
	let bytes = new Uint8Array(await response.arrayBuffer());
	if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
		const stream = new Blob([bytes])
			.stream()
			.pipeThrough(new DecompressionStream("gzip"));
		bytes = new Uint8Array(await new Response(stream).arrayBuffer());
	}
	signal.throwIfAborted();
	const dir = `/mnt/${name}`;
	const source = await vm.mount(dir, { bundle: bytes }, { readOnly: true });
	try {
		const command =
			name === "rg"
				? `cp ${dir}/bundle /usr/local/bin/rg && chmod 755 /usr/local/bin/rg`
				: `/bin/tar -xf ${dir}/bundle -C /`;
		const result = await vm.exec("sh", ["-ec", command]);
		if (result.exitCode !== 0) throw Error(result.stderr);
	} finally {
		await source.unmount();
	}
}

const archives = {
	runtime,
	python,
	gcc,
	binutils,
	vim,
	iverilog,
	yosys,
	spice,
	gtk,
};
type Archive = keyof typeof archives;
const commands: Record<string, Archive[]> = {
	python: ["python"],
	python3: ["python"],
	gcc: ["binutils", "gcc"],
	cc: ["binutils", "gcc"],
	nvim: ["vim"],
	iverilog: ["iverilog"],
	vvp: ["iverilog"],
	yosys: ["python", "yosys"],
	ngspice: ["spice"],
	gtkwave: ["gtk"],
};

async function setupLab(
	vm: KernelHandle,
	signal: AbortSignal,
	display: () => Promise<void>,
) {
	const loaded = new Map<Archive, Promise<void>>();
	function load(key: Archive) {
		if (!loaded.has(key)) {
			const task = install(vm, signal, key, archives[key]).catch(
				(err) => {
					loaded.delete(key);
					throw err;
				},
			);
			loaded.set(key, task);
		}
		return loaded.get(key)!;
	}
	// The host only selects known local archives. Programs, arguments and pipes stay in Linux.
	await vm.addCommand("lab-load", async ({ args, stderr, isTTY }) => {
		const name = args[0];
		if (!Object.hasOwn(commands, name)) return 2;
		try {
			if (
				isTTY.stderr &&
				commands[name].some((key) => !loaded.has(key))
			) {
				const writer = stderr.getWriter();
				try {
					await writer.write(`正在加载 ${name}…\n`);
				} finally {
					writer.releaseLock();
				}
			}
			await load("runtime");
			for (const key of commands[name]) await load(key);
			return 0;
		} catch (err) {
			console.warn(name, err);
			return 1;
		}
	});
	await vm.addCommand("lab-display", async () => {
		await load("runtime");
		await load("gtk");
		await display();
		return 0;
	});
	const launchers = Object.fromEntries(
		Object.keys(commands).map((name) => [
			name,
			`#!/bin/sh
set -e
if [ ! -e /run/lab-${name} ]; then
  /run/kw/bin/lab-load ${name} || { echo '加载失败，请重试' >&2; exit 1; }
  touch /run/lab-${name}
fi
${name === "gtkwave" ? "lab-display\nexport GDK_BACKEND=broadway BROADWAY_DISPLAY=:0 XDG_RUNTIME_DIR=/tmp/gtk" : ""}
exec /usr/bin/${name} "$@"
`,
		]),
	);
	const files = Object.fromEntries(
		Object.entries(examples).map(([path, body]) => [
			path
				.split("/")
				.pop()!
				.replace(/\.txt$/, ""),
			body.replaceAll("\r", ""),
		]),
	);
	const source = await vm.mount(
		"/mnt/lab",
		{
			launchers,
			examples: files,
			zshrc: zshrc.replaceAll("\r", ""),
		},
		{ readOnly: true },
	);
	try {
		const result = await vm.exec("sh", [
			"-ec",
			`
			mkdir -p /workspace/examples /usr/local/bin /usr/share/git-core/templates
			mkdir -m 700 /tmp/gtk
			cp /mnt/lab/zshrc /root/.zshrc
			cp /mnt/lab/examples/* /workspace/examples/
			cp /mnt/lab/launchers/* /usr/local/bin/
			chmod 755 /usr/local/bin/*
			ln -sf /lib/ld-musl-aarch64.so.1 /usr/lib/libc.so
			ln -sf /usr/bin/abc /usr/bin/yosys-abc
			hostname mizuki
		`,
		]);
		if (result.exitCode) throw Error(result.stderr);
	} finally {
		await source.unmount();
	}
}

export async function prepare(
	vm: KernelHandle,
	signal: AbortSignal,
	open: (url: string) => void,
	display: () => Promise<void>,
) {
	await setupLab(vm, signal, display);
	const results = await Promise.allSettled([
		mountBlog(vm, signal, open),
		install(vm, signal, "shell", shellUrl),
		install(vm, signal, "tools", toolsUrl),
		install(vm, signal, "rg", rgUrl),
	]);
	const errors = [
		"文章挂载失败",
		"Zsh 加载失败，已回退到 ash",
		"扩展工具加载失败",
		"rg 不可用，请使用 grep -r",
	];
	const warnings = results.flatMap((result, i) => {
		if (result.status === "fulfilled") return [];
		console.warn(result.reason);
		return [errors[i]];
	});
	return {
		shell: results[1].status === "fulfilled" ? "/bin/zsh" : "/bin/sh",
		warnings,
	};
}
