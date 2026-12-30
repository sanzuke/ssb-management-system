import { expect, test } from "bun:test";
import { imageSize } from "./image-size";

const sof = [0xff, 0xc0, 0x00, 0x0b, 0x08, 0x04, 0x6a, 0x06, 0x40, 0x01, 0x01, 0x11, 0x00]; // tinggi 1130, lebar 1600
const exif = (orientation: number, little: boolean) => {
  const b = new Uint8Array(36);
  const v = new DataView(b.buffer);
  v.setUint16(0, 0xffe1);
  v.setUint16(2, 34);
  b.set([0x45, 0x78, 0x69, 0x66, 0, 0], 4); // "Exif"
  v.setUint16(10, little ? 0x4949 : 0x4d4d);
  v.setUint16(12, 42, little);
  v.setUint32(14, 8, little);
  v.setUint16(18, 1, little);
  v.setUint16(20, 0x0112, little);
  v.setUint16(22, 3, little);
  v.setUint32(24, 1, little);
  v.setUint16(28, orientation, little);
  return [...b];
};
const jpeg = (...segments: number[][]) => Uint8Array.from([0xff, 0xd8, ...segments.flat()]);

test("JPEG: ukuran dibaca dari SOF, rotasi EXIF menukar lebar dan tinggi", () => {
  expect(imageSize(jpeg(sof))).toEqual({ width: 1600, height: 1130 });
  expect(imageSize(jpeg(exif(3, true), sof))).toEqual({ width: 1600, height: 1130 });
  expect(imageSize(jpeg(exif(6, true), sof))).toEqual({ width: 1130, height: 1600 });
  expect(imageSize(jpeg(exif(8, false), sof))).toEqual({ width: 1130, height: 1600 });
});

test("berkas terpotong atau bukan gambar menghasilkan null", () => {
  expect(imageSize(Uint8Array.from([0x89, 0x50, 0x4e, 0x47]))).toBeNull();
  expect(imageSize(jpeg([0xff, 0xe1, 0x00]))).toBeNull();
  expect(imageSize(jpeg(exif(6, true).slice(0, 16)))).toBeNull();
  expect(imageSize(new Uint8Array())).toBeNull();
  expect(imageSize(new TextEncoder().encode("%PDF-1.7 bukan gambar"))).toBeNull();
});
