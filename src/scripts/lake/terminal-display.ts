import type { KernelHandle, GuestSocket } from "unkernel/web";
import client from "../../assets/linux/broadway.js?raw";

// GTK 3 Broadway speaks binary WebSocket frames on guest loopback only.
// vm.connect transports that stream over vsock, without a network backend.
async function bridge(
	socket: GuestSocket,
	port: MessagePort,
	onVisible: (visible: boolean) => void,
) {
	const reader = socket.readable.getReader();
	const writer = socket.writable.getWriter();
	let chunk: Uint8Array = new Uint8Array();
	async function read(size: number) {
		const data = new Uint8Array(size);
		for (let i = 0; i < size; ) {
			if (!chunk.length) {
				const next = await reader.read();
				if (next.done) throw Error("GTK 显示连接已断开");
				chunk = next.value;
			}
			const n = Math.min(size - i, chunk.length);
			data.set(chunk.subarray(0, n), i);
			i += n;
			chunk = chunk.subarray(n);
		}
		return data;
	}
	const key = btoa(
		String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))),
	);
	await writer.write(
		new TextEncoder().encode(
			[
				"GET /socket HTTP/1.1",
				"Host: localhost:8080",
				"Upgrade: websocket",
				"Connection: Upgrade",
				"Sec-WebSocket-Version: 13",
				"Sec-WebSocket-Protocol: broadway",
				"Sec-WebSocket-Key: " + key,
				"",
				"",
			].join("\r\n"),
		),
	);
	let header = "";
	while (!header.endsWith("\r\n\r\n")) {
		header += String.fromCharCode((await read(1))[0]);
		if (header.length > 8192) throw Error("GTK 显示握手无效");
	}
	if (!/^HTTP\/1\.[01] 101 /.test(header)) throw Error(header.slice(0, 64));
	// Broadway input consists of short, fixed-size pointer, key and geometry events.
	port.onmessage = ({ data }) => {
		if (typeof data === "boolean") return onVisible(data);
		if (!(data instanceof ArrayBuffer) || data.byteLength > 125) return;
		const bytes = new Uint8Array(data);
		const frame = new Uint8Array(bytes.length + 6);
		frame.set([0x82, 0x80 | bytes.length]);
		crypto.getRandomValues(frame.subarray(2, 6));
		for (let i = 0; i < bytes.length; i++)
			frame[i + 6] = bytes[i] ^ frame[2 + (i % 4)];
		void writer.write(frame).catch(() => socket.close());
	};
	while (true) {
		const [type, length] = await read(2);
		if (type === 0x88) return;
		if (type !== 0x82 || length > 127) throw Error("GTK 显示帧无效");
		const size =
			length === 126
				? new DataView((await read(2)).buffer).getUint16(0)
				: length === 127
					? Number(
							new DataView((await read(8)).buffer).getBigUint64(
								0,
							),
						)
					: length;
		if (size > 32 * 1024 * 1024) throw Error("GTK 显示帧过大");
		const data = await read(size);
		port.postMessage(data.buffer, [data.buffer]);
	}
}

export async function startDisplay(
	vm: KernelHandle,
	host: HTMLElement,
	signal: AbortSignal,
	onVisible: (visible: boolean) => void,
) {
	signal.throwIfAborted();
	const server = await vm.spawn("broadwayd", ["-a", "127.0.0.1", ":0"], {
		env: { XDG_RUNTIME_DIR: "/tmp/gtk" },
		signal,
	});
	void server.ended.catch(() => {});
	const output = server.output.getReader();
	let banner = "";
	while (!banner.includes("Listening on")) {
		const { value, done } = await output.read();
		if (done) throw Error(banner || "GTK 启动失败");
		banner += new TextDecoder().decode(value);
	}
	output.releaseLock();
	signal.throwIfAborted();
	void server.output.pipeTo(new WritableStream(), { signal }).catch(() => {});
	// Keep GTK's document-level input handlers and styles out of the blog.
	const frame = document.createElement("iframe");
	frame.sandbox.add("allow-scripts");
	frame.title = "GTKWave";
	frame.srcdoc = `<!doctype html><meta charset="utf-8">
	<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'">
	<style>body{margin:0;overflow:auto;background:#202632}canvas{touch-action:none}</style>
	<body><script>${client}
	window.addEventListener('message', function (event) {
		if (event.source !== parent || !event.ports.length) return;
		const port = event.ports[0];
		inputSocket = {send: data => port.postMessage(data, [data])};
		let visible = false;
		port.onmessage = e => {
			handleMessage(e.data);
			const next = Object.values(surfaces).some(s => s.visible && !s.isTemp);
			if (visible !== next) port.postMessage(visible = next);
		};
	}, {once:true});
	</script>`;
	let connection: AbortController | undefined;
	signal.addEventListener(
		"abort",
		() => {
			connection?.abort();
			frame.remove();
		},
		{ once: true },
	);
	// Astro may reparent the persisted panel. Each new iframe document needs a fresh port.
	frame.addEventListener(
		"load",
		async () => {
			connection?.abort();
			const session = (connection = new AbortController());
			const { port1, port2 } = new MessageChannel();
			frame.contentWindow?.postMessage(null, "*", [port2]);
			let socket: GuestSocket | undefined;
			try {
				socket = await vm.connect(8080);
				session.signal.throwIfAborted();
				session.signal.addEventListener(
					"abort",
					() => void socket?.close(),
					{ once: true },
				);
				await bridge(socket, port1, onVisible);
			} catch (err) {
				if (!session.signal.aborted) {
					onVisible(false);
					console.warn("GTKWave", err);
				}
			} finally {
				port1.close();
				await socket?.close();
			}
		},
		{ signal },
	);
	host.append(frame);
}
