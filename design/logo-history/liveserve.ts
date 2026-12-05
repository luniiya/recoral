// Static server with live reload: any change in the served folder reloads
// open pages. Usage: bun liveserve.ts <dir> <port>
import { watch } from "fs";
import { join, normalize } from "path";
const [dir, port] = [process.argv[2], Number(process.argv[3] ?? 7270)];
const clients = new Set<ReadableStreamDefaultController>();
let timer: Timer | undefined;
watch(dir, { recursive: true }, () => {
  clearTimeout(timer);
  timer = setTimeout(() => {
    for (const c of clients) try { c.enqueue("data: reload\n\n"); } catch {}
  }, 150);
});
const snippet = `<script>new EventSource("/__reload").onmessage=()=>location.reload()</script>`;
Bun.serve({
  port, hostname: "0.0.0.0",
  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === "/__reload") {
      let ctl: ReadableStreamDefaultController;
      return new Response(new ReadableStream({
        start(c) { ctl = c; clients.add(c); c.enqueue(": hi\n\n"); },
        cancel() { clients.delete(ctl); },
      }), { headers: { "content-type": "text/event-stream", "cache-control": "no-cache" } });
    }
    let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, "");
    if (path.endsWith("/")) path += "index.html";
    const file = Bun.file(join(dir, path));
    if (!(await file.exists())) return new Response("not found", { status: 404 });
    const headers = { "cache-control": "no-store" };
    if (path.endsWith(".html")) {
      const html = (await file.text()).replace("</body>", snippet + "</body>");
      return new Response(html, { headers: { ...headers, "content-type": "text/html; charset=utf-8" } });
    }
    return new Response(file, { headers });
  },
});
console.log(`serving ${dir} on :${port} with live reload`);
