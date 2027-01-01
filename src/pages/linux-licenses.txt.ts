import { readFile } from "node:fs/promises";
import { join } from "node:path";

export async function GET() {
	const notices = await Promise.all(
		[
			"node_modules/unkernel/LICENSE-MIT",
			"node_modules/unkernel/LICENSE",
			"node_modules/unkernel/THIRD-PARTY.md",
			"node_modules/@xterm/xterm/LICENSE",
			"node_modules/@xterm/addon-fit/LICENSE",
			"src/assets/linux/rg.LICENSE",
			"src/assets/linux/tools.LICENSE",
			"src/assets/linux/lab.LICENSE",
			"src/assets/linux/sky130.LICENSE",
			"src/assets/linux/jetbrains-mono.LICENSE",
		].map(
			async (path) =>
				`${path}\n\n${await readFile(join(process.cwd(), path), "utf8")}`,
		),
	);
	return new Response(
		[
			"unkernel 0.3.0-261211-8c60aa6 — https://github.com/pithings/unkernel/tree/8c60aa6 (source, patches and setup.sh)",
			"Linux 7.3.8 — https://cdn.kernel.org/pub/linux/kernel/v7.x/linux-7.3.8.tar.xz",
			"BusyBox 1.37.0 — https://busybox.net/downloads/busybox-1.37.0.tar.bz2",
			"ripgrep — https://github.com/BurntSushi/ripgrep (Unlicense), packaged by @vscode/ripgrep-linux-arm64 1.18.0",
			"SkyWater SKY130 nfet_01v8 TT bin 53 — https://github.com/google/skywater-pdk-libs-sky130_fd_pr/tree/main/cells/nfet_01v8",
			...notices,
		].join("\n\n"),
		{ headers: { "Content-Type": "text/plain; charset=utf-8" } },
	);
}
