import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { crc32, deflateSync, inflateSync } from 'node:zlib'
import { launch, url } from './browser.mjs'

let browser, page
const calls = []
before(async () => {
  browser = await launch()
  page = await browser.newPage()
  await page.goto(url + 'test.html')
  await page.evaluate(async () => {
    window.core = await import('/core/image.js')
    await document.fonts.load('24px Plex')
  })
  page.on('request', r => calls.push(r.method()))
  await page.context().setOffline(true)
})
after(async () => {
  await browser?.close()
  assert.deepEqual(calls, [], 'O núcleo de imagem não deve fazer pedidos de rede.')
})

const int = n => {
  const bytes = Buffer.alloc(4)
  bytes.writeUInt32BE(n)
  return bytes
}
const block = (name, data) => {
  const payload = Buffer.concat([Buffer.from(name), data])
  return Buffer.concat([int(data.length), payload, int(crc32(payload))])
}
const png = (width, height, raw, extra = [], opts = {}) => Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  block('IHDR', Buffer.concat([int(width), int(height), Buffer.from([
    opts.depth ?? 8, opts.color ?? 6, 0, 0, opts.interlace ?? 0
  ])])),
  ...extra,
  block('IDAT', deflateSync(raw)),
  block('IEND', Buffer.alloc(0))
])

function exif(orientation, label = 'A') {
  return Buffer.concat([
    Buffer.from([73,73,42,0,8,0,0,0,2,0]),
    Buffer.from([18,1,3,0,1,0,0,0,orientation,0,0,0]),
    Buffer.from([59,1,2,0,2,0,0,0,label.charCodeAt(0),0,0,0]),
    Buffer.alloc(4)
  ])
}

function sample({ variant = false, outside = false, orientation = 1 } = {}) {
  const raw = []
  for (let y = 0; y < 5; y++) {
    raw.push(0)
    for (let x = 0; x < 7; x++) {
      if (x === 1 && y === 0) raw.push(variant ? 11 : 84, 0, 7, 0)
      else if (x === 4 && y === 2) raw.push(variant ? 11 : 84, 22, 7, 255)
      else if (x === 1 && y === 1 && outside) raw.push(123, 222, 7, 255)
      else raw.push(10 + x, 55 + y, 34, 255)
    }
  }
  const extra = [
    block('eXIf', exif(orientation, variant ? 'X' : 'Y')),
    block('iTXt', Buffer.from('XML:com.adobe.xmp\0\0\0\0\0<xmp>fixture-' + variant + '</xmp>'))
  ]
  return png(7, 5, Buffer.from(raw), extra)
}

const edits = { crop: { x: 0, y: 0, w: 7, h: 5 }, masks: [{ x: 3, y: 1, w: 3, h: 2, style: 'solid' }] }

async function exported(file) {
  const result = await page.evaluate(async ({ bytes, edits }) => {
    const image = await core.openImage(new Blob([Uint8Array.from(bytes)]))
    const output = await core.exportImage(image.canvas, edits)
    const reopen = await core.openImage(output.blob)
    const checks = await core.verifyImage(output.blob, edits)
    return {
      bytes: [...new Uint8Array(await output.blob.arrayBuffer())],
      metadata: image.metadata, outputMetadata: reopen.metadata, checks
    }
  }, { bytes: [...file], edits })
  return { ...result, bytes: Buffer.from(result.bytes) }
}

test('igualdade byte a byte com variação de EXIF, XMP, área opaca protegida e RGB invisível', async () => {
  const a = await exported(sample())
  const b = await exported(sample({ variant: true }))
  const c = await exported(sample({ outside: true }))
  assert.deepEqual(a.bytes, b.bytes)
  assert.notDeepEqual(a.bytes, c.bytes)
  assert.deepEqual(a.outputMetadata, [])
  assert.deepEqual(a.metadata.map(f => f.label), ['EXIF', 'Orientação', 'Autoria', 'XMP'])
  assert.doesNotMatch(JSON.stringify(a.metadata), /fixture/)
  assert.equal(a.bytes[25], 2)
  const pixels = inflateSync(a.bytes.subarray(41, 41 + a.bytes.readUInt32BE(33)))
  assert.deepEqual([...pixels.subarray(4, 7)], [255, 255, 255])
  for (let y = 0; y < 5; y++) for (let x = 0; x < 7; x++) {
    const index = 22 * y + 1 + x * 3
    const hidden = y >= 1 && y < 3 && x >= 3 && x < 6
    assert.equal(pixels.readUIntBE(index, 3) === 0x080a09, hidden)
  }
})

test('as oito orientações EXIF são aplicadas exatamente uma vez', async () => {
  const corners = [[10,55], [16,55], [10,59], [16,59]]
  const order = [[0,1,2,3], [1,0,3,2], [3,2,1,0], [2,3,0,1],
    [0,2,1,3], [2,0,3,1], [3,1,2,0], [1,3,0,2]]
  for (let i = 0; i < 8; i++) {
    const result = await page.evaluate(async bytes => {
      const image = await core.openImage(new Blob([Uint8Array.from(bytes)]))
      const output = await core.exportImage(image.canvas, {})
      const { canvas, width: w, height: h } = await core.openImage(output.blob)
      const ctx = canvas.getContext('2d')
      const corners = [[0,0], [w-1,0], [0,h-1], [w-1,h-1]].map(([x,y]) =>
        [...ctx.getImageData(x, y, 1, 1).data.slice(0, 2)])
      return [w, h, corners]
    }, [...sample({ orientation: i + 1 })])
    assert.deepEqual(result, [i < 4 ? 7 : 5, i < 4 ? 5 : 7, order[i].map(j => corners[j])])
  }
})

test('JPEG com EXIF e WebP estático têm decodificação local e saída RGB', async () => {
  const images = await page.evaluate(async exif => {
    const canvas = document.createElement('canvas')
    canvas.width = 73
    canvas.height = 32
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = 'red'
    ctx.fillRect(0, 0, 35, 32)
    const result = []
    for (const type of ['image/jpeg', 'image/webp']) {
      const file = await new Promise(resolve => canvas.toBlob(resolve, type))
      const original = new Uint8Array(await file.arrayBuffer())
      let modified
      if (type === 'image/jpeg') {
        const app1 = Uint8Array.from([255, 225, 0, 8 + exif.length, 69,120,105,102,0,0, ...exif])
        modified = new Blob([original.slice(0, 2), app1, original.slice(2)])
      } else {
        original[20] |= 8 // VP8X com EXIF
        const chunk = Uint8Array.from([69,88,73,70,exif.length,0,0,0, ...exif])
        const view = new DataView(original.buffer)
        view.setUint32(4, original.length + chunk.length - 8, true)
        modified = new Blob([original, chunk])
      }
      const input = await core.openImage(modified)
      const output = await core.exportImage(input.canvas, {})
      const clean = await core.openImage(output.blob)
      result.push([input.format, clean.width, clean.height, clean.metadata,
        clean.canvas.getContext('2d').getImageData(15, 10, 1, 1).data[0] > 210])
    }
    return result
  }, [...exif(6)])
  assert.deepEqual(images, [['JPEG', 32, 73, [], true], ['WebP', 32, 73, [], true]])
})

test('tarjas nas bordas e sobrepostas, escala fracionária, recorte e anotação', async () => {
  const count = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 277
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = 'red'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    const crop = { x: 35, y: 42, w: 452, h: 215 }
    const notes = [{ x: 120, y: 52, text: 'Exemplo local' }]
    const outputs = new Set()
    for (const style of ['solid', 'terminal', 'glitch', 'matrix', 'devnhack']) {
      const masks = [
        { x: 0, y: 0, w: 100, h: 90, style },
        { x: 180, y: 60, w: 120, h: 44, style },
        { x: 99.9, y: 70.1, w: 114.3, h: 38.3, style: 'matrix' },
        { x: 460, y: 173.1, w: 52, h: 94, style },
        { x: 35.5, y: 256.5, w: .3, h: .1, style },
        { x: 0, y: 266, w: 10, h: 10, style }
      ]
      const edits = { crop, notes, masks }
      const out = await core.exportImage(canvas, edits)
      const checks = await core.verifyImage(out.blob, edits)
      if (!checks.at(-1).endsWith('(5)')) throw new Error('Contagem inesperada.')
      const mismatch = masks.map(m => ({ ...m, style: style === 'solid' ? 'glitch' : 'solid' }))
      const rejected = await core.verifyImage(out.blob, { ...edits, masks: mismatch })
        .then(() => false, error => error.message.includes('cobertura'))
      if (!rejected) throw new Error('O verificador aceitou uma decoração divergente.')
      const clean = await core.openImage(out.blob)
      if (clean.width !== 452 || clean.height !== 215) throw new Error('Recorte inesperado.')
      const painted = clean.canvas.getContext('2d')
      for (const [x, y] of [[0,0], [0,214], [451,214], [64,28], [179,66]]) {
        const [r,g,b] = painted.getImageData(x, y, 1, 1).data
        if (r === 255 && g === 0 && b === 0) throw new Error('Pixel exposto.')
      }
      if (painted.getImageData(86, 11, 1, 1).data[1] !== 255) throw new Error('Anotação ausente.')
      outputs.add(clean.canvas.toDataURL())
    }
    return outputs.size
  })
  assert.equal(count, 5)
})

test('o verificador bloqueia adulteração com CRC válido, truncamento, metadados e lixo após IEND', async () => {
  const { bytes } = await exported(sample())
  const raw = inflateSync(bytes.subarray(41, 41 + bytes.readUInt32BE(33)))
  const rgb = { color: 2 }
  const crcError = Buffer.from(bytes)
  crcError[44] ^= 1
  const withText = png(7, 5, raw, [block('tEXt', Buffer.from('label\0dummy'))], rgb)
  raw[2 * 22 + 1 + 4 * 3] ^= 1
  const tampered = png(7, 5, raw, [], rgb)
  const bad = [tampered, crcError, withText, bytes.subarray(0, -1),
    Buffer.concat([bytes, Buffer.of(1)]), png(6, 5, raw, [], rgb)]
  const errors = await page.evaluate(async ({ files, edits }) => {
    const errors = []
    for (const file of files) {
      try { await core.verifyImage(new Blob([Uint8Array.from(file)]), edits) }
      catch (error) { errors.push(error.message) }
    }
    return errors
  }, { files: bad.map(file => [...file]), edits })
  assert.equal(errors.length, bad.length)
  assert.match(errors[0], /cobertura/)
  assert.match(errors[4], /depois do fim/)
})

test('validação de assinaturas, contêineres, animações e limites antes da edição', async () => {
  const rgba = Buffer.alloc(5)
  const bad = [
    Buffer.alloc(0), Buffer.from('<svg/>'), Buffer.from('GIF89a'), Buffer.of(255,216,255,217),
    png(1, 1, rgba, [block('acTL', Buffer.alloc(8))]),
    Buffer.concat([sample(), Buffer.of(1)]), png(8193, 1, rgba), png(4096, 4096, rgba),
    png(1, 1, Buffer.alloc(4)), png(1, 1, Buffer.alloc(6)),
    png(1, 1, Buffer.of(5,0,0,0,0)),
    Buffer.concat([Buffer.from('RIFF'), Buffer.of(12,0,0,0), Buffer.from('WEBPANIM'), Buffer.alloc(4)])
  ]
  const result = await page.evaluate(async files => {
    const errors = []
    const inputs = files.map(file => new Blob([Uint8Array.from(file)], { type: 'image/png' }))
    inputs.push(new Blob([new Uint8Array(40 * 1024 * 1024 + 1)]))
    for (const input of inputs) {
      try { await core.openImage(input) }
      catch (error) { errors.push(error.message) }
    }
    return errors
  }, bad.map(file => [...file]))
  assert.equal(result.length, bad.length + 1)
  assert.match(result[4], /Animações/)
  assert.match(result[5], /depois do fim/)
  assert.match(result[6], /8.192/)
  assert.match(result[7], /12.582.912/)
  assert.match(result.at(-1), /40 MiB/)
})
