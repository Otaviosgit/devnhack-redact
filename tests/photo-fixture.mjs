import { deflateSync } from 'node:zlib'
import { block } from '../public/core/png.js'

export function png(...extra) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(7)
  header.writeUInt32BE(4, 4)
  header.set([8, 2], 8)
  return Buffer.concat([
    Buffer.of(137, 80, 78, 71, 13, 10, 26, 10), block('IHDR', header), ...extra,
    block('IDAT', deflateSync(Buffer.alloc(4 * 22))), block('IEND', Buffer.alloc(0))
  ])
}

// JPEG de um único bloco cinza. Tabelas constantes, DC zero e fim de bloco.
export function tinyJPEG() {
  const segment = (id, ...values) => [255, id, 0, 2 + values.length, ...values]
  const simple = [1, ...Array(15).fill(0), 0]
  return Buffer.of(255, 216,
    ...segment(0xdb, 0, ...Array(64).fill(16)),
    ...segment(0xc0, 8, 0, 1, 0, 1, 1, 1, 17, 0),
    ...segment(0xc4, 0, ...simple, 16, ...simple),
    ...segment(0xda, 1, 1, 0, 0, 63, 0), 63, 255, 217)
}

// Diretórios e dados sintéticos em ambas as ordens de bytes.
export function tiff(le = true, { gps = 180, date = '2024:02:29 13:14:15', preview = true, offset = '-03:00' } = {}) {
  const b = Buffer.alloc(1024)
  const short = (at, n) => le ? b.writeUInt16LE(n, at) : b.writeUInt16BE(n, at)
  const long = (at, n) => le ? b.writeUInt32LE(n, at) : b.writeUInt32BE(n, at)
  b.write(le ? 'II' : 'MM')
  short(2, 42)
  long(4, 8)
  let cursor = 350
  function directory(at, entries, next = 0) {
    short(at, entries.length)
    at += 2
    for (const [id, type, value] of entries) {
      short(at, id)
      short(at + 2, type)
      long(at + 4, type === 2 ? value.length + 1 : type === 5 ? 3 : 1)
      if (type === 3) short(at + 8, value)
      if (type === 4) long(at + 8, value)
      if (type === 2 && value.length < 4) b.write(value, at + 8)
      if (type === 2 && value.length >= 4) {
        long(at + 8, cursor)
        b.write(value, cursor)
        cursor += value.length + 1
      }
      if (type === 5) {
        long(at + 8, cursor)
        for (const component of value) {
          long(cursor, component)
          long(cursor + 4, 1)
          cursor += 8
        }
      }
      at += 12
    }
    long(at, next)
  }
  directory(8, [
    [0x010f, 2, 'CameraFicticia'], [0x0112, 3, 6], [0x0131, 2, 'AppFicticio'],
    [0x0132, 2, '2024:04:01 10:20:30'], [0x013b, 2, '<b>AutorFicticio</b>'],
    [0x8769, 4, 120], [0x8825, 4, gps]
  ], 260)
  directory(120, offset ? [[0x9003, 2, date], [0x9011, 2, offset]] : [[0x9003, 2, date]])
  directory(180, [[1, 2, 'S'], [2, 5, [10, 20, 30]], [3, 2, 'E'], [4, 5, [20, 15, 0]]])
  const thumbnail = tinyJPEG()
  directory(260, preview ? [[0x0201, 4, 640], [0x0202, 4, thumbnail.length]] : [])
  b.set(thumbnail, 640)
  return b
}

export function photoPNG() {
  return png(block('eXIf', tiff()))
}
