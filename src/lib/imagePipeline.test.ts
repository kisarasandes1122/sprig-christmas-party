import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fitWithin, isHeicFile, isImageFile, needsManualOrientation, orientedSize, readJpegInfo } from './imagePipeline'

/** Minimal JPEG header: SOI, APP1/Exif with an orientation tag, SOF0, SOS. */
function jpegHeader({ orientation, width, height, bigEndian = false }: { orientation?: number; width: number; height: number; bigEndian?: boolean }) {
  const bytes: number[] = [0xff, 0xd8]
  const u16 = (v: number, le: boolean) => (le ? [v & 0xff, v >> 8] : [v >> 8, v & 0xff])
  const u32 = (v: number, le: boolean) => (le ? [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, v >>> 24] : [v >>> 24, (v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff])
  if (orientation) {
    const le = !bigEndian
    const tiff = [...(le ? [0x49, 0x49] : [0x4d, 0x4d]), ...u16(42, le), ...u32(8, le),
      ...u16(2, le), // two IFD entries: Make (ignored) then Orientation
      ...u16(0x010f, le), ...u16(2, le), ...u32(4, le), ...u32(0, le),
      ...u16(0x0112, le), ...u16(3, le), ...u32(1, le), ...u16(orientation, le), 0, 0,
      ...u32(0, le)]
    const payload = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff]
    bytes.push(0xff, 0xe1, ...u16(payload.length + 2, false), ...payload)
  }
  bytes.push(0xff, 0xdb, 0x00, 0x04, 0x00, 0x00) // a DQT-ish segment to skip
  bytes.push(0xff, 0xc0, 0x00, 0x11, 0x08, ...u16(height, false), ...u16(width, false), 0x03, ...new Array(9).fill(0))
  bytes.push(0xff, 0xda, 0x00, 0x02)
  return new Uint8Array(bytes)
}

test('reads EXIF orientation and stored size (little and big endian)', () => {
  assert.deepEqual(readJpegInfo(jpegHeader({ orientation: 6, width: 4032, height: 3024 })), { orientation: 6, width: 4032, height: 3024 })
  assert.deepEqual(readJpegInfo(jpegHeader({ orientation: 8, width: 4000, height: 3000, bigEndian: true })), { orientation: 8, width: 4000, height: 3000 })
  assert.deepEqual(readJpegInfo(jpegHeader({ width: 1600, height: 1200 })), { orientation: 1, width: 1600, height: 1200 })
})

test('non-JPEG data is ignored', () => {
  assert.equal(readJpegInfo(new Uint8Array([0x89, 0x50, 0x4e, 0x47])), null)
  assert.equal(readJpegInfo(new Uint8Array([])), null)
})

test('fitWithin keeps the aspect ratio and never upscales', () => {
  assert.deepEqual(fitWithin(4032, 3024, 1600), { width: 1600, height: 1200 })
  assert.deepEqual(fitWithin(3024, 4032, 480), { width: 360, height: 480 })
  assert.deepEqual(fitWithin(800, 600, 1600), { width: 800, height: 600 })
})

test('orientations 5-8 swap width and height', () => {
  assert.deepEqual(orientedSize(4032, 3024, 6), { width: 3024, height: 4032 })
  assert.deepEqual(orientedSize(4032, 3024, 3), { width: 4032, height: 3024 })
})

test('manual rotation only when the browser clearly did not apply EXIF', () => {
  const info = { orientation: 6, width: 4032, height: 3024 }
  assert.equal(needsManualOrientation(info, { width: 3024, height: 4032 }, true), false) // browser rotated
  assert.equal(needsManualOrientation(info, { width: 4032, height: 3024 }, true), true) // it didn't
  assert.equal(needsManualOrientation({ ...info, orientation: 3 }, { width: 4032, height: 3024 }, true), false)
  assert.equal(needsManualOrientation({ ...info, orientation: 3 }, { width: 4032, height: 3024 }, false), true) // old engine
  assert.equal(needsManualOrientation({ ...info, orientation: 1 }, { width: 4032, height: 3024 }, false), false)
  assert.equal(needsManualOrientation(null, { width: 10, height: 10 }, false), false)
})

test('file type sniffing by MIME or extension', () => {
  assert.equal(isImageFile({ name: 'IMG_0001.HEIC', type: '' }), true)
  assert.equal(isImageFile({ name: 'a.jpg', type: 'image/jpeg' }), true)
  assert.equal(isImageFile({ name: 'notes.txt', type: 'text/plain' }), false)
  assert.equal(isImageFile({ name: 'clip.mov', type: 'video/quicktime' }), false)
  assert.equal(isHeicFile({ name: 'x.jpg', type: 'image/heif' }), true)
  assert.equal(isHeicFile({ name: 'IMG_1.heic', type: '' }), true)
  assert.equal(isHeicFile({ name: 'a.jpg', type: 'image/jpeg' }), false)
})
