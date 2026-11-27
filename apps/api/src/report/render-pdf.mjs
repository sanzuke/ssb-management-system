// Dijalankan dengan Node (bukan Bun): membaca HTML dari stdin, menulis PDF ke stdout.
// Mode --multi: stdin berisi larik JSON HTML; stdout berisi larik JSON PDF base64 (satu peluncuran Chromium untuk semuanya).
// Tanpa JavaScript dan tanpa akses jaringan; dokumen adalah HTML statis yang berdiri sendiri.
import { chromium } from "playwright-core";

const chunks = [];
for await (const c of process.stdin) chunks.push(c);
const input = Buffer.concat(chunks).toString("utf8");
const multi = process.argv.includes("--multi");
const docs = multi ? JSON.parse(input) : [input];

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ["--disable-dev-shm-usage"],
});
try {
  const context = await browser.newContext({ javaScriptEnabled: false });
  await context.route("**/*", (route) => (/^(data|about):/.test(route.request().url()) ? route.continue() : route.abort()));
  const out = [];
  for (const html of docs) {
    const page = await context.newPage();
    await page.setContent(html, { waitUntil: "load" });
    out.push(await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true }));
    await page.close();
  }
  if (multi) process.stdout.write(JSON.stringify(out.map((b) => Buffer.from(b).toString("base64"))));
  else process.stdout.write(out[0]);
} finally {
  await browser.close();
}
