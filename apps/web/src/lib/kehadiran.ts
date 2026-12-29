/** Di bawah ambang ini kehadiran ditandai rendah; target akademi 80%. */
export const AMBANG = 70;
export const TARGET = 80;
export const koma = (n: number) => String(n).replace(".", ",");
export const tingkat = (p: number | null) => (p === null ? "kosong" : p >= TARGET ? "baik" : p >= AMBANG ? "sedang" : "rendah");
