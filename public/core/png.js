// Perfil de saída deliberadamente pequeno. Nenhum byte de um contêiner de entrada
// é passado ao codificador. Campos de texto são reconstruídos somente após escolha explícita.
const signature = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10)
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1
  return n
})

function crc(bytes, from, until) {
  let c = 0xffffffff
  for (let i = from; i < until; i++) c = crcTable[(c ^ bytes[i]) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function requirePNG(condition) {
  if (!condition) throw new Error('PNG inválido, incompleto ou alterado.')
}

export function* chunks(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
  requirePNG(signature.every((n, i) => n === bytes[i]))
  let start = 8
  for (let count = 0; count < 8192; count++) {
    requirePNG(start + 12 <= bytes.length)
    const size = view.getUint32(start)
    const end = start + 12 + size
    requirePNG(end <= bytes.length)
    const type = String.fromCharCode(...bytes.subarray(start + 4, start + 8))
    requirePNG(/^[a-zA-Z]{2}[A-Z][a-zA-Z]$/.test(type))
    requirePNG(view.getUint32(end - 4) === crc(bytes, start + 4, end - 4))
    yield { type, start, end, data: bytes.subarray(start + 8, end - 4) }
    if (type === 'IEND') {
      requirePNG(size === 0)
      if (end !== bytes.length) throw new Error('Há dados depois do fim do PNG.')
      return
    }
    start = end
  }
  throw new Error('O PNG tem blocos demais.')
}

export function block(name, data) {
  const bytes = new Uint8Array(12 + data.length)
  const view = new DataView(bytes.buffer)
  view.setUint32(0, data.length)
  bytes.set(new TextEncoder().encode(name), 4)
  bytes.set(data, 8)
  view.setUint32(8 + data.length, crc(bytes, 4, 8 + data.length))
  return bytes
}

function records(fields) {
  requirePNG(Array.isArray(fields) && fields.length <= 128)
  const seen = new Set()
  return fields.map(({code, value, retain}) => {
    requirePNG(retain === true && /^img\.[a-z0-9_.-]{1,60}$/i.test(code) && !seen.has(code))
    requirePNG(typeof value === 'string' && value.length > 0 && value.length <= 160 &&
      !/[\p{Cc}\p{Cf}\p{Cs}<>]/u.test(value))
    seen.add(code)
    return new TextEncoder().encode('Redact ' + code + '\0\0\0\0\0' + value)
  })
}

export async function writePNG(canvas, retained = []) {
  const { width, height } = canvas
  const header = new Uint8Array(13)
  const view = new DataView(header.buffer)
  view.setUint32(0, width)
  view.setUint32(4, height)
  header[8] = 8
  header[9] = 2 // RGB sem canal alfa
  const ctx = canvas.getContext('2d')
  let y = 0
  const source = new ReadableStream({
    pull(controller) {
      const lines = Math.min(128, height - y)
      const rgba = ctx.getImageData(0, y, width, lines).data
      const rgb = new Uint8Array((width * 3 + 1) * lines)
      let p = 0, q = 0
      for (let row = 0; row < lines; row++) {
        q++ // filtro 0
        for (let x = 0; x < width; x++, p += 4) {
          requirePNG(rgba[p + 3] === 255)
          rgb[q++] = rgba[p]
          rgb[q++] = rgba[p + 1]
          rgb[q++] = rgba[p + 2]
        }
      }
      controller.enqueue(rgb)
      y += lines
      if (y === height) controller.close()
    }
  })
  const compressed = source.pipeThrough(new CompressionStream('deflate'))
  const data = new Uint8Array(await new Response(compressed).arrayBuffer())
  return new Blob([signature, block('IHDR', header), ...records(retained).map(bytes => block('iTXt', bytes)), block('IDAT', data),
    block('IEND', new Uint8Array())], { type: 'image/png' })
}

// Lê o fluxo em blocos limitados, inclusive quando a entrada é muito compressível.
// A linha é reutilizada. O consumidor só a acessa durante onRow().
export async function readRows(blob, passes, onRow) {
  const stream = blob.stream().pipeThrough(new DecompressionStream('deflate'))
  const reader = stream.getReader()
  const buffer = new Uint8Array(Math.max(...passes.map(pass => pass.stride)))
  let pass = 0, row = 0, pos = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      for (let offset = 0; offset < value.length;) {
        requirePNG(pass < passes.length)
        const { stride, height } = passes[pass]
        const size = Math.min(value.length - offset, stride - pos)
        buffer.set(value.subarray(offset, offset + size), pos)
        pos += size
        offset += size
        if (pos === stride) {
          requirePNG(buffer[0] <= 4)
          onRow?.(buffer, row)
          pos = 0
          if (++row === height) {
            pass++
            row = 0
          }
        }
      }
    }
    requirePNG(pass === passes.length && !pos)
  } catch (error) {
    await reader.cancel().catch(() => {})
    if (error instanceof TypeError) throw new Error('Compressão do PNG inválida.')
    throw error
  }
}

// O leitor de saída aceita somente o perfil produzido aqui, com um único IDAT.
// Além de ler os bytes RGB, testa o decodificador que consumirá o arquivo.
export async function verifyPNG(blob, width, height, checkRow, retained = []) {
  requirePNG(blob instanceof Blob && blob.size <= 40 * 1024 * 1024)
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const blocks = [...chunks(bytes)]
  const expected = records(retained)
  requirePNG(blocks.length === expected.length + 3 && blocks[0].type === 'IHDR' &&
    blocks.at(-2).type === 'IDAT' && blocks.at(-1).type === 'IEND')
  for (const [index, value] of expected.entries()) {
    const {type, data} = blocks[index + 1]
    requirePNG(type === 'iTXt' && value.length === data.length && value.every((b, i) => b === data[i]))
  }
  const header = blocks[0].data
  requirePNG(header.length === 13)
  const view = new DataView(header.buffer, header.byteOffset, 13)
  requirePNG(view.getUint32(0) === width && view.getUint32(4) === height)
  requirePNG([8, 2, 0, 0, 0].every((value, index) => header[8 + index] === value))
  const content = blob.slice(blocks.at(-2).start + 8, blocks.at(-2).end - 4)
  await readRows(content, [{ stride: 1 + width * 3, height }], (row, y) => {
    requirePNG(row[0] === 0)
    checkRow(row.subarray(1), y)
  })
  const bitmap = await createImageBitmap(blob)
  try {
    requirePNG(bitmap.width === width && bitmap.height === height)
  } finally {
    bitmap.close()
  }
}
