import { createServer } from "vite";
import { connect } from "node:net";
function listening(port) {
  return new Promise((resolve) => {
    const s = connect(port, "127.0.0.1");
    s.once("connect", () => {
      s.end();
      resolve(true);
    });
    s.once("error", () => resolve(false));
  });
}
const open = process.argv.includes("--open");
const url = "http://127.0.0.1:5173/";
if (await listening(5173)) {
  const page = await fetch(url)
    .then((r) => r.text())
    .catch(() => "");
  if (!page.includes("<title>Sowrdio")) throw Error("Port 5173 is occupied");
  if (open) {
    const { execFile } = await import("node:child_process");
    execFile("rundll32.exe", ["url.dll,FileProtocolHandler", url]);
  }
  console.log("Sowrdio is already running at", url);
} else {
  if (await listening(2567)) throw Error("Port 2567 is occupied");
  await import("./server/index.ts");
  const vite = await createServer({
    server: { host: "127.0.0.1", port: 5173, strictPort: true, open },
  });
  await vite.listen();
  vite.printUrls();
}
