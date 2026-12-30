export type ImageSize = { width: number; height: number };

/** Orientasi EXIF (1-8) dari segmen APP1 JPEG; 1 bila tidak ada. */
function exifOrientation(v: DataView, start: number, end: number): number {
  if (start + 14 > end || v.getUint32(start) !== 0x45786966) return 1; // "Exif"
  const tiff = start + 6;
  const little = v.getUint16(tiff) === 0x4949;
  const ifd = tiff + v.getUint32(tiff + 4, little);
  if (ifd + 2 > end) return 1;
  const count = v.getUint16(ifd, little);
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12;
    if (entry + 12 > end) break;
    if (v.getUint16(entry, little) === 0x0112) return v.getUint16(entry + 8, little);
  }
  return 1;
}

function jpegSize(v: DataView): ImageSize | null {
  let orientation = 1;
  let i = 2;
  while (i + 4 <= v.byteLength) {
    if (v.getUint8(i) !== 0xff) return null;
    const marker = v.getUint8(i + 1);
    if (marker === 0xff) {
      i++; // byte pengisi
      continue;
    }
    if (marker === 0xda || marker === 0xd9) return null;
    const length = v.getUint16(i + 2);
    if (length < 2) return null;
    if (marker === 0xe1 && orientation === 1) orientation = exifOrientation(v, i + 4, Math.min(i + 2 + length, v.byteLength));
    // SOF0-SOF15, kecuali DHT (C4), JPG (C8), dan DAC (CC)
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      const height = v.getUint16(i + 5);
      const width = v.getUint16(i + 7);
      return orientation >= 5 && orientation <= 8 ? { width: height, height: width } : { width, height };
    }
    i += 2 + length;
  }
  return null;
}

function webpSize(v: DataView): ImageSize | null {
  const u24 = (o: number) => v.getUint8(o) | (v.getUint8(o + 1) << 8) | (v.getUint8(o + 2) << 16);
  switch (v.getUint32(12)) {
    case 0x56503858: // "VP8X"
      return { width: u24(24) + 1, height: u24(27) + 1 };
    case 0x5650384c: {
      // "VP8L"
      const bits = v.getUint32(21, true);
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    case 0x56503820: // "VP8 "
      return { width: v.getUint16(26, true) & 0x3fff, height: v.getUint16(28, true) & 0x3fff };
    default:
      return null;
  }
}

/** Ukuran tampil PNG, JPEG (termasuk rotasi EXIF dari foto ponsel), atau WebP; null bila tidak terbaca. */
export function imageSize(bytes: Uint8Array): ImageSize | null {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    if (v.getUint32(0) === 0x89504e47) return { width: v.getUint32(16), height: v.getUint32(20) };
    if (v.getUint16(0) === 0xffd8) return jpegSize(v);
    if (v.getUint32(0) === 0x52494646 && v.getUint32(8) === 0x57454250) return webpSize(v);
  } catch (e) {
    if (!(e instanceof RangeError)) throw e; // berkas terpotong
  }
  return null;
}
