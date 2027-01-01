// Only the visible source is written to the guest. Fence metadata cannot
// supply a shell command, options or a path outside the new working directory.
const runners = new Map([
	["python", ["main.py", "python3"]],
	["py", ["main.py", "python3"]],
	["python3", ["main.py", "python3"]],
	["sh", ["main.sh", "sh"]],
	["shell", ["main.sh", "sh"]],
	["bash", ["main.sh", "bash"]],
	["zsh", ["main.zsh", "zsh"]],
	["lua", ["main.lua", "lua"]],
	["c", ["main.c", "gcc -o main"]],
	["verilog", ["main.v", "iverilog -g2012 -o main.vvp"]],
	["systemverilog", ["main.sv", "iverilog -g2012 -o main.vvp"]],
	["spice", ["main.cir", "ngspice -b"]],
]);

export function runnableFile(language?: string, filename?: string) {
	if (filename === undefined) return;
	const runner = runners.get(language?.toLowerCase() || "");
	if (!runner) return;
	const [fallback, program] = runner;
	const name = filename || fallback;
	if (!/^[\p{L}\p{N}_][\p{L}\p{N}_.-]{0,79}$/u.test(name)) return;
	const suffix = fallback.slice(fallback.lastIndexOf("."));
	if (!name.endsWith(suffix)) return;
	const after =
		suffix === ".c"
			? " && ./main"
			: [".v", ".sv"].includes(suffix)
				? " && vvp main.vvp"
				: "";
	return { name, command: `${program} ${name}${after}` };
}

export type RunnableFile = NonNullable<ReturnType<typeof runnableFile>>;
