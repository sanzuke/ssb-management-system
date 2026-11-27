import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { HttpError } from "../errors";

const SCRIPT = fileURLToPath(new URL("./render-pdf.mjs", import.meta.url));
const TIMEOUT_MS = 30_000;
const MAX_PARALLEL = 2;

let running = 0;
const waiting: (() => void)[] = [];
async function slot<T>(fn: () => Promise<T>): Promise<T> {
  if (running >= MAX_PARALLEL) await new Promise<void>((r) => waiting.push(r));
  running++;
  try {
    return await fn();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

function run(input: string, args: string[], timeoutMs: number): Promise<Buffer> {
  return slot(
    () =>
      new Promise<Buffer>((resolve, reject) => {
        const child = spawn(process.env.NODE_BIN || "node", [SCRIPT, ...args], { stdio: ["pipe", "pipe", "pipe"], env: process.env });
        const out: Buffer[] = [];
        const err: Buffer[] = [];
        const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
        child.stdout.on("data", (d) => out.push(d));
        child.stderr.on("data", (d) => err.push(d));
        child.on("error", (e) => {
          clearTimeout(timer);
          reject(e);
        });
        child.on("close", (code) => {
          clearTimeout(timer);
          if (code === 0) resolve(Buffer.concat(out));
          else reject(new Error(`render PDF gagal (kode ${code}): ${Buffer.concat(err).toString().slice(0, 500)}`));
        });
        child.stdin.end(input);
      }),
  );
}

/** Mengubah HTML menjadi PDF lewat proses Node + Chromium (Playwright). Dibatasi dua proses sekaligus dan 30 detik. */
export async function renderPdf(html: string): Promise<Uint8Array> {
  const buf = await run(html, [], TIMEOUT_MS);
  if (buf.subarray(0, 4).toString() !== "%PDF") throw new Error("render PDF gagal: keluaran bukan PDF");
  return new Uint8Array(buf);
}

/** Beberapa dokumen HTML menjadi beberapa PDF dalam satu peluncuran Chromium (batas waktu 90 detik). */
export async function renderPdfs(htmls: string[]): Promise<Uint8Array[]> {
  const raw = JSON.parse((await run(JSON.stringify(htmls), ["--multi"], 90_000)).toString()) as string[];
  if (raw.length !== htmls.length) throw new Error("render PDF gagal: jumlah dokumen tidak cocok");
  return raw.map((b) => new Uint8Array(Buffer.from(b, "base64")));
}

export const reportUnavailable = () => new HttpError(503, "report_unavailable", "Rapor belum bisa dibuat sekarang. Coba lagi sebentar lagi.");
