import { For, type JSX } from "solid-js";

/** **tebal** dan *miring* ala WhatsApp/Markdown; selain itu teks biasa. Tidak memakai innerHTML, jadi isi pengguna aman. */
const INLINE = /\*\*(.+?)\*\*|\*(.+?)\*/g;

function inline(baris: string): JSX.Element[] {
  const out: JSX.Element[] = [];
  let akhir = 0;
  for (const m of baris.matchAll(INLINE)) {
    if (m.index > akhir) out.push(baris.slice(akhir, m.index));
    out.push(m[1] !== undefined ? <strong>{m[1]}</strong> : <em>{m[2]}</em>);
    akhir = m.index + m[0].length;
  }
  if (akhir < baris.length) out.push(baris.slice(akhir));
  return out;
}

/** Keterangan panjang: paragraf dipisah baris kosong, baris tunggal dipertahankan, **tebal** dan *miring* dirender. */
export function TeksKaya(props: { teks: string }) {
  const paragraf = () =>
    props.teks
      .replace(/\r\n?/g, "\n")
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);
  return <For each={paragraf()}>{(p) => <p style={{ "white-space": "pre-line" }}>{inline(p)}</p>}</For>;
}
