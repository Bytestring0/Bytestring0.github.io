import type { RunnableFile } from "./runnable";
import type { KernelHandle } from "unkernel/web";
import { navigate } from "astro:transitions/client";

const panel = document.querySelector<HTMLElement>("#lake-terminal")!;
const toggle = document.querySelector<HTMLButtonElement>(
	"[data-terminal-toggle]",
)!;
const screens = panel.querySelector<HTMLElement>(".terminal-screens")!;
const strip = panel.querySelector<HTMLElement>(".terminal-tabs")!;
const template = panel.querySelector<HTMLTemplateElement>(
	"[data-tab-template]",
)!;
const state = panel.querySelector<HTMLElement>(".terminal-state")!;
const message = state.querySelector<HTMLElement>("[role=status]")!;
const retry = panel.querySelector<HTMLButtonElement>("[data-retry]")!;
const supported =
	typeof WebAssembly !== "undefined" &&
	"Suspending" in WebAssembly &&
	"promising" in WebAssembly &&
	typeof Worker !== "undefined";

interface Tab {
	button: HTMLElement;
	screen: HTMLElement;
	controller: AbortController;
	view?: Awaited<ReturnType<typeof import("./terminal-view").connect>>;
}
const tabs: Tab[] = [];
let active: Tab | undefined;
let controller: AbortController | undefined;
let session: ReturnType<typeof start> | undefined;
let clearing = false;
const ctrl = panel.querySelector<HTMLButtonElement>('[data-send="Ctrl"]')!;
const setCtrl = (on: boolean) => ctrl.setAttribute("aria-pressed", String(on));
const desktop = panel.querySelector<HTMLElement>(".terminal-desktop")!;
const switchView = panel.querySelector<HTMLButtonElement>("[data-display]")!;
function displayMode(visible: boolean) {
	panel.classList.toggle("show-display", visible);
	switchView.textContent = visible ? "终端" : "GTKWave";
	desktop.inert = !visible;
	screens.inert = visible;
	if (panel.hidden) return;
	if (visible) desktop.querySelector("iframe")?.focus();
	else active?.view?.focus();
}
switchView.addEventListener("click", () => displayMode(desktop.inert));

function status(text: string, canRetry = false) {
	state.hidden = false;
	state.classList.toggle("loading", !canRetry && supported);
	message.textContent = text;
	retry.hidden = !canRetry;
}

function dispose(tab: Tab) {
	tab.controller.abort();
	tab.screen.remove();
	tab.button.remove();
}
function release() {
	controller?.abort();
	controller = undefined;
	session = undefined;
	active = undefined;
	for (const tab of tabs.splice(0)) dispose(tab);
	switchView.hidden = true;
	displayMode(false);
}
function minimize() {
	setKeys(false);
	panel.hidden = true;
	panel.dispatchEvent(new Event("terminal-visibility"));
	toggle.setAttribute("aria-expanded", "false");
	toggle.focus({ preventScroll: true });
}
function failure(error: unknown, signal: AbortSignal) {
	if (signal.aborted) return;
	console.warn("Linux 终端", error);
	release();
	const message =
		error instanceof Error && error.name === "StorageError"
			? error.message
			: "Linux 启动失败，请检查网络或浏览器兼容性。";
	status(message, true);
}

function reveal() {
	panel.hidden = false;
	panel.dispatchEvent(new Event("terminal-visibility"));
	toggle.setAttribute("aria-expanded", "true");
	setKeys(false);
}
function show() {
	if (!active) return newTab();
	reveal();
	displayMode(!desktop.inert);
}

async function start(signal: AbortSignal) {
	const timeout = setTimeout(
		() => failure(Error("Linux 启动超时"), signal),
		90_000,
	);
	try {
		const [{ boot, prepare }, { connect }] = await Promise.all([
			import("./linux"),
			import("./terminal-view"),
		]);
		signal.throwIfAborted();
		status("正在连接浏览器数据盘…");
		const { vm, clear } = await boot(signal, notify);
		void vm.exited.then(() => {
			if (signal.aborted) return;
			release();
			status("Linux 已关机", true);
		});
		status("正在挂载文章，加载 Zsh 和工具包…");
		let display: Promise<void> | undefined;
		const config = await prepare(
			vm,
			signal,
			(url) => {
				if (panel.hidden || signal.aborted) return;
				minimize();
				void navigate(url);
			},
			async () => {
				signal.throwIfAborted();
				display ??= import("./terminal-display").then(
					({ startDisplay }) =>
						startDisplay(vm, desktop, signal, (visible) => {
							if (signal.aborted) return;
							switchView.hidden = !visible;
							displayMode(visible);
						}),
				);
				try {
					await display;
				} catch (error) {
					display = undefined;
					throw error;
				}
				signal.throwIfAborted();
				if (!switchView.hidden) displayMode(true);
			},
		);
		signal.throwIfAborted();

		await registerReadingCommands(vm, signal);
		await vm.addCommand("clear-cache", ({ args, isTTY }) => {
			if (
				args.length ||
				!isTTY.stdout ||
				panel.hidden ||
				signal.aborted ||
				clearing
			)
				return "请在可见终端中直接输入 clear-cache。\n";
			if (
				!window.confirm(
					"永久清空本浏览器的 Linux 数据盘？所有终端将关闭，/workspace 和 /root 下的文件、配置和历史记录都会删除。此操作无法撤销。",
				)
			)
				return "已取消，文件保留。\n";
			clearing = true;
			const reset = clear();
			release();
			status("正在清空 Linux 数据盘…");
			void reset
				.then(
					() => status("Linux 数据盘已清空。", true),
					() => status("清空失败，请重新打开终端检查文件。", true),
				)
				.finally(() => {
					clearing = false;
				});
			return 0;
		});
		return { vm, config, connect };
	} catch (error) {
		failure(error, signal);
		throw error;
	} finally {
		clearTimeout(timeout);
	}
}

function select(tab: Tab) {
	active = tab;
	setCtrl(false);
	for (const item of tabs) {
		item.screen.hidden = item !== tab;
		item.button
			.querySelector("[data-select-tab]")!
			.setAttribute("aria-pressed", String(item === tab));
	}
	tab.button.scrollIntoView({ block: "nearest", inline: "nearest" });
	if (tab.view) state.hidden = true;
	else status(session ? "正在打开终端…" : "正在启动 Linux…");
	displayMode(false);
}
function closeTab(tab: Tab) {
	const i = tabs.indexOf(tab);
	if (i < 0) return;
	tabs.splice(i, 1);
	dispose(tab);
	if (active !== tab) return;
	if (tabs.length) select(tabs[Math.min(i, tabs.length - 1)]);
	else {
		minimize();
		release();
	}
}

function newTab(run?: RunnableFile & { source: string }) {
	reveal();
	if (clearing) return;
	if (!supported)
		return status("当前浏览器不支持 WebAssembly JSPI，请使用新版浏览器。");
	const button = template.content.firstElementChild!.cloneNode(
		true,
	) as HTMLElement;
	const screen = document.createElement("div");
	screen.className = "terminal-screen";
	screen.inert = true;
	const tab: Tab = { button, screen, controller: new AbortController() };
	const title = button.querySelector<HTMLElement>("[data-directory]")!;
	title.textContent = run?.name ?? "Linux";
	button
		.querySelector("[data-select-tab]")!
		.addEventListener("click", () => select(tab));
	button
		.querySelector("[data-close-tab]")!
		.addEventListener("click", () => closeTab(tab));
	tabs.push(tab);
	strip.append(button);
	screens.append(screen);
	select(tab);
	controller ??= new AbortController();
	session ??= start(controller.signal);
	void openShell(tab, title, session, run);
}
async function openShell(
	tab: Tab,
	title: HTMLElement,
	ready: ReturnType<typeof start>,
	run?: RunnableFile & { source: string },
) {
	const { signal } = tab.controller;
	try {
		const { vm, config, connect } = await ready;
		signal.throwIfAborted();
		let cwd = "/workspace";
		if (run) {
			// Source travels over stdin, never through the interactive shell or a command argument.
			const result = await vm.exec(
				"sh",
				[
					"-ec",
					'dir=$(mktemp -d /workspace/run-XXXXXX); cat > "$dir/$1"; echo "$dir"',
					"run",
					run.name,
				],
				{
					input: run.source + "\n",
					signal,
				},
			);
			if (result.exitCode !== 0) throw Error(result.stderr);
			cwd = result.stdout.trim();
		}
		signal.throwIfAborted();
		if (tab === active) status("正在打开终端…");
		const view = await connect(vm, config, {
			screen: tab.screen,
			signal,
			title,
			cwd,
			notify,
			onExit: () => closeTab(tab),
			command: run?.command,
		});
		signal.throwIfAborted();
		tab.view = view;
		tab.screen.inert = false;
		if (tab === active) {
			state.hidden = true;
			if (!panel.hidden && desktop.inert) view.focus();
		}
	} catch (error) {
		if (signal.aborted) return;
		console.warn("Linux 终端", error);
		closeTab(tab);
		reveal();
		if (!active) status("无法打开终端，请重试。", true);
		else notify("无法打开新标签");
	}
}
export function runInTerminal(file: RunnableFile, source: string) {
	newTab({ ...file, source });
}
panel
	.querySelector("[data-new-tab]")!
	.addEventListener("click", () => newTab());

async function registerReadingCommands(vm: KernelHandle, signal: AbortSignal) {
	function chapters() {
		const flow = document.querySelector("[data-reading-flow]");
		if (!flow || signal.aborted) return [];
		const links = document.querySelectorAll<HTMLAnchorElement>(
			'[data-reader-toc]:not([hidden]) nav a[data-reading-anchor][href^="#"]',
		);
		return [...links].filter((link) => {
			try {
				return flow.contains(
					document.getElementById(
						decodeURIComponent(link.hash.slice(1)),
					),
				);
			} catch {
				return false;
			}
		});
	}
	const empty = "请先打开一篇有目录的文章。\n";
	await vm.addCommand("toc", () => {
		const links = chapters();
		if (!links.length) return empty;
		return links
			.map((link, i) => {
				const depth = Number(link.style.getPropertyValue("--depth"));
				const indent = "  ".repeat(Math.max(0, Math.min(depth, 6) - 1));
				const label = link.textContent
					?.replace(/[\x00-\x1f\x7f-\x9f]/g, " ")
					.trim();
				return `${i + 1}  ${indent}${label}\n`;
			})
			.join("");
	});
	await vm.addCommand("goto", ({ args }) => {
		const links = chapters();
		if (!links.length) return empty;
		const link = links[Number(args[0]) - 1];
		if (args.length !== 1 || !/^[1-9]\d*$/.test(args[0]) || !link)
			return "用法：goto 序号，输入 toc 查看目录。\n";
		if (panel.hidden) return "请在终端窗口中操作。\n";
		minimize();
		link.click();
		return 0;
	});
}

let noticeTimer = 0;
function notify(text: string) {
	const notice = panel.querySelector<HTMLElement>(".terminal-notice")!;
	clearTimeout(noticeTimer);
	notice.textContent = text;
	notice.hidden = false;
	noticeTimer = window.setTimeout(() => (notice.hidden = true), 2400);
}
for (const action of ["copy", "paste"] as const) {
	panel.querySelector(`[data-${action}]`)!.addEventListener("click", () => {
		setKeys(false);
		active?.view?.focus();
		void active?.view?.[action]();
	});
}
const sequences: Record<string, string> = {
	Esc: "\x1b",
	Tab: "\t",
	"↑": "\x1b[A",
	"↓": "\x1b[B",
	"→": "\x1b[C",
	"←": "\x1b[D",
};
for (const button of panel.querySelectorAll<HTMLButtonElement>("[data-send]")) {
	button.addEventListener("pointerdown", (event) => event.preventDefault());
	button.addEventListener("click", () => {
		active?.view?.focus();
		if (button === ctrl)
			setCtrl(ctrl.getAttribute("aria-pressed") !== "true");
		else active?.view?.input(sequences[button.dataset.send!]);
	});
}

// 桌面端可将窗口拖到文章旁边，移动端则为软键盘保留空间。
const header = panel.querySelector("header")!;
const compact = matchMedia("(max-width: 760px), (max-height: 480px)");
header.addEventListener("pointerdown", (event) => {
	if (
		compact.matches ||
		panel.classList.contains("is-maximized") ||
		!event.isPrimary ||
		event.button ||
		(event.target as Element).closest("a,button")
	)
		return;
	const { left, top } = panel.getBoundingClientRect();
	const dx = event.clientX - left,
		dy = event.clientY - top;
	header.setPointerCapture(event.pointerId);
	const move = (e: PointerEvent) => {
		if (e.pointerId !== event.pointerId) return;
		panel.style.left = `${Math.max(0, Math.min(innerWidth - panel.offsetWidth, e.clientX - dx))}px`;
		panel.style.top = `${Math.max(0, Math.min(innerHeight - panel.offsetHeight, e.clientY - dy))}px`;
	};
	header.addEventListener("pointermove", move);
	header.addEventListener(
		"lostpointercapture",
		() => header.removeEventListener("pointermove", move),
		{ once: true },
	);
});
function fitWindow() {
	panel.style.removeProperty("left");
	panel.style.removeProperty("top");
	const viewport = window.visualViewport;
	if (!viewport) return;
	panel.style.setProperty("--screen-height", `${viewport.height}px`);
	panel.style.setProperty(
		"--keyboard",
		`${Math.max(0, innerHeight - viewport.height - viewport.offsetTop)}px`,
	);
}
window.addEventListener("resize", fitWindow);
window.visualViewport?.addEventListener("resize", fitWindow);
fitWindow();

function toggleTerminal() {
	if (panel.hidden) void show();
	else minimize();
}
const keys = panel.querySelector<HTMLElement>(".terminal-keys")!;
const keyButton = panel.querySelector<HTMLButtonElement>("[data-keys]")!;
const maximize = panel.querySelector<HTMLButtonElement>("[data-maximize]")!;
function setKeys(visible: boolean) {
	keys.hidden = !visible;
	keyButton.setAttribute("aria-expanded", String(visible));
}
function toggleMaximize() {
	const expanded = panel.classList.toggle("is-maximized");
	maximize.setAttribute("aria-pressed", String(expanded));
	displayMode(!desktop.inert);
}
keyButton.addEventListener("click", () => setKeys(keys.hidden));
document.addEventListener("pointerdown", (event) => {
	if (
		!keys.hidden &&
		!keys.contains(event.target as Node) &&
		!keyButton.contains(event.target as Node)
	)
		setKeys(false);
});
header.addEventListener("dblclick", (event) => {
	if (!(event.target as Element).closest("button,a")) toggleMaximize();
});
maximize.addEventListener("click", toggleMaximize);
// 在 xterm 和页面的快捷键之前拦截窗口操作，其余按键留给当前程序。
window.addEventListener(
	"keydown",
	(event) => {
		if (event.isComposing || event.repeat) return;
		if (
			(event.ctrlKey || event.metaKey) &&
			!event.altKey &&
			event.code === "Backquote"
		) {
			event.preventDefault();
			event.stopPropagation();
			toggleTerminal();
		} else if (event.key === "Escape" && !keys.hidden) {
			event.preventDefault();
			event.stopPropagation();
			setKeys(false);
			active?.view?.focus();
		}
	},
	{ capture: true },
);
toggle.addEventListener("click", toggleTerminal);
panel.querySelector("[data-minimize]")!.addEventListener("click", minimize);
panel.querySelector("[data-poweroff]")!.addEventListener("click", () => {
	minimize();
	release();
});
retry.addEventListener("click", () => void show());
// Escape 与 Ctrl+C 等按键归终端（vi、less），不触发阅读器和导航快捷键。
panel.addEventListener("keydown", (event) => event.stopPropagation());
document.addEventListener("astro:before-swap", () => {
	if (!panel.hidden) minimize();
});
window.addEventListener("pagehide", (event) => {
	if (!event.persisted) release();
});
