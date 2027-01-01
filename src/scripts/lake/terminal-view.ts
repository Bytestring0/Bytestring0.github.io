import { Terminal, type ITheme } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import type { KernelHandle } from "unkernel/web";
import type { prepare } from "./linux";

function colors(screen: HTMLElement): ITheme {
	const dark = document.documentElement.dataset.theme === "dark";
	const style = getComputedStyle(screen);
	const color = (name: string) => style.getPropertyValue(name).trim();
	return {
		// Only the window paints the frosted backdrop, including behind the viewport.
		background: color("--term-bg") + "00",
		foreground: color("--term-ink"),
		cursor: color("--term-accent"),
		cursorAccent: color("--term-bg"),
		selectionBackground: dark ? "#38486c" : "#c2d9fa",
		black: "#151928",
		brightBlack: dark ? "#98a9bf" : "#526580",
		red: dark ? "#ff8395" : "#b12d47",
		green: dark ? "#a4df83" : "#28703d",
		yellow: dark ? "#f6c67a" : "#90550a",
		blue: dark ? "#86b4ff" : "#245db2",
		magenta: dark ? "#ce9aff" : "#7b48a3",
		cyan: color("--term-accent"),
		brightBlue: dark ? "#a5c9ff" : "#1467b0",
		brightCyan: color("--term-accent"),
		brightGreen: dark ? "#bbf398" : "#2c7346",
		brightRed: dark ? "#ffa4b3" : "#ae2943",
	};
}

function clipboard(
	term: Terminal,
	screen: HTMLElement,
	signal: AbortSignal,
	notify: (text: string) => void,
) {
	async function copy() {
		const text = term.getSelection();
		if (!text) return notify("请先选中终端文字");
		try {
			await navigator.clipboard.writeText(text);
			notify("已复制");
		} catch {
			notify("无法访问剪贴板，请用浏览器的复制命令");
		}
	}
	async function paste() {
		term.focus();
		try {
			const text = await navigator.clipboard.readText();
			if (!signal.aborted && screen.getClientRects().length)
				term.paste(text);
		} catch {
			notify("请按 Ctrl+V 或 ⌘V 粘贴");
		}
	}
	return { copy, paste };
}

interface ShellOptions {
	screen: HTMLElement;
	title: HTMLElement;
	signal: AbortSignal;
	cwd: string;
	command?: string;
	notify: (text: string) => void;
	onExit: () => void;
}

export async function connect(
	vm: KernelHandle,
	{ shell: program, warnings }: Awaited<ReturnType<typeof prepare>>,
	{ screen, signal, onExit, title, cwd, notify, command }: ShellOptions,
) {
	const panel = screen.closest<HTMLElement>("#lake-terminal")!;
	const isZsh = program === "/bin/zsh";
	const defaultSize = innerWidth < 700 ? 14 : 15;
	const fontFamily = getComputedStyle(screen)
		.getPropertyValue("--term-font")
		.trim();
	// Measure the Latin cell first. Wide glyphs use two cells, so the full CJK
	// fallback can load on demand without blocking the prompt or changing columns.
	await document.fonts
		.load(`${defaultSize}px "Lake Terminal"`)
		.catch(() => {});
	signal.throwIfAborted();
	const term = new Terminal({
		allowTransparency: true,
		theme: colors(screen),
		fontFamily,
		fontSize: defaultSize,
		fontWeight: 400,
		fontWeightBold: 550,
		lineHeight: 1.2,
		scrollback: 5000,
		cursorStyle: "bar",
		cursorWidth: 2,
		cursorBlink: !matchMedia("(prefers-reduced-motion: reduce)").matches,
		rightClickSelectsWord: true,
	});
	const fit = new FitAddon();
	term.loadAddon(fit);
	const resize = new ResizeObserver(() => {
		if (screen.clientWidth && screen.clientHeight && !signal.aborted)
			fit.fit();
	});
	const theme = new MutationObserver(() => {
		term.options.theme = colors(screen);
	});
	signal.addEventListener(
		"abort",
		() => {
			resize.disconnect();
			theme.disconnect();
			term.dispose();
		},
		{ once: true },
	);
	term.open(screen);
	if (screen.clientWidth) fit.fit();
	const shell = await vm.spawn(program, ["-i"], {
		cwd,
		cols: term.cols,
		rows: term.rows,
		signal,
		env: {
			TERM: "xterm-256color",
			SHELL: program,
			LANG: "C.UTF-8",
			PS1: "mizuki:\\w $ ",
		},
	});
	void shell.ended.catch(onExit);
	const close = () => void shell.close().catch(() => {});
	if (signal.aborted) close();
	else signal.addEventListener("abort", close, { once: true });
	signal.throwIfAborted();
	function updateTitle(value: string) {
		title.title = value.slice(0, 120);
		title.textContent = title.title;
		title.dataset.short = title.title.split("/").pop() || "/";
	}
	updateTitle(cwd);
	term.onTitleChange(updateTitle);
	for (const warning of warnings) term.writeln(warning);
	term.onResize(({ cols, rows }) => shell.resize(cols, rows));
	const { copy, paste } = clipboard(term, screen, signal, notify);
	term.attachCustomKeyEventHandler((event) => {
		if (
			event.type !== "keydown" ||
			event.isComposing ||
			event.altKey ||
			!(event.ctrlKey || event.metaKey)
		)
			return true;
		const key = event.key.toLowerCase();
		if (
			key === "c" &&
			(event.shiftKey || event.metaKey || term.hasSelection())
		)
			void copy();
		else if (key === "v" && event.shiftKey) void paste();
		else if (key === "v")
			return false; // 浏览器的原生 paste 事件交给 xterm。
		else if (["+", "=", "-", "0"].includes(key)) {
			const size =
				(term.options.fontSize ?? defaultSize) + (key === "-" ? -1 : 1);
			term.options.fontSize =
				key === "0" ? defaultSize : Math.min(26, Math.max(10, size));
			fit.fit();
			notify(`${term.options.fontSize} px`);
		} else return true;
		event.preventDefault();
		return false;
	});
	// Keep at most one worker write in flight. Preserve ordering across paste and key repeats.
	let pending = "";
	let writing = false;
	async function flushInput() {
		writing = true;
		try {
			while (pending && !signal.aborted) {
				const input = pending;
				pending = "";
				await shell.write(input);
			}
		} catch {
			onExit();
		} finally {
			writing = false;
		}
	}
	const ctrl = panel.querySelector<HTMLButtonElement>('[data-send="Ctrl"]')!;
	term.onData((data) => {
		if (!screen.hidden && ctrl.getAttribute("aria-pressed") === "true") {
			ctrl.setAttribute("aria-pressed", "false");
			if (/^[a-z]$/i.test(data))
				data = String.fromCharCode(
					data.toUpperCase().charCodeAt(0) - 64,
				);
		}
		pending += data;
		if (!writing) void flushInput();
	});
	// 首次提示符出来再撤下加载状态。按输出速率消费 PTY，避免刷屏压垮主线程。
	let ready!: () => void;
	const firstPrompt = new Promise<void>((resolve) => {
		ready = resolve;
	});
	const prompt = term.parser.registerOscHandler(133, (value) => {
		if (value === "B") ready();
		return value === "B";
	});
	const timeout = setTimeout(ready, 15000);
	signal.addEventListener("abort", ready, { once: true });
	let queuedBytes = 0;
	void shell.output
		.pipeTo(
			new WritableStream({
				write(chunk: Uint8Array) {
					// Batch small PTY fragments into xterm's write queue. Only
					// block the reader when a large output burst needs draining.
					queuedBytes += chunk.byteLength;
					let drained: (() => void) | undefined;
					const wait =
						queuedBytes > 64 * 1024
							? new Promise<void>((resolve) => {
									drained = resolve;
								})
							: undefined;
					term.write(chunk, () => {
						queuedBytes -= chunk.byteLength;
						if (!isZsh) ready();
						drained?.();
					});
					return wait;
				},
			}),
			{ signal },
		)
		.then(onExit, onExit);
	resize.observe(screen);
	theme.observe(document.documentElement, {
		attributeFilter: ["data-theme"],
	});
	await firstPrompt;
	clearTimeout(timeout);
	prompt.dispose();
	signal.throwIfAborted();
	if (command) await shell.write(command + "\r");
	return {
		copy,
		paste,
		input: (data: string) => term.input(data),
		focus() {
			fit.fit();
			term.focus();
		},
	};
}
