import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deflateSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import { block } from '../public/core/png.js'
import { inspectPhoto } from '../public/core/photo.js'
import { png, tiff, photoPNG, tinyJPEG } from './photo-fixture.mjs'
import { launch } from './browser.mjs'

test('assinatura, orientação e presença de campos EXIF, sem conservar os valores ou o nome', async () => {
  for (const le of [false, true]) {
    const file = new File([png(block('eXIf', tiff(le)))], 'NomeFicticio.PNG', { type: 'text/plain' })
    const result = await inspectPhoto(file)
    assert.equal(result.format, 'PNG')
    assert.equal(result.matchesExtension, true)
    assert.deepEqual([result.width, result.height, result.orientation], [7, 4, 6])
    assert.equal(result.partial, false)
    assert.deepEqual(result.fields, {
      orientation: 'read', capture: 'read', offset: 'read', modified: 'read',
      gps: 'read', device: 'read', author: 'read', software: 'read', thumbnail: 'read'
    })
    assert.doesNotMatch(JSON.stringify(result), /Fictici|2024|13:14|-03:00|<b>/)
  }
})

test('extensão divergente, PNG textual, data de modificação, XMP e dados não expandidos', async () => {
  const bytes = png(
    block('tEXt', Buffer.from('Author\0AutorFicticio')),
    block('tIME', Buffer.of(7, 232, 2, 29, 1, 2, 3)),
    block('zTXt', Buffer.concat([Buffer.from('Software\0\0'), deflateSync(Buffer.from('AppFicticio'))])),
    block('iTXt', Buffer.from('XML:com.adobe.xmp\0\0\0\0\0<XMP>Ficticio</XMP>'))
  )
  const result = await inspectPhoto(new File([bytes], 'NomeFicticio.jpeg'))
  assert.equal(result.matchesExtension, false)
  assert.equal(result.fields.capture, 'absent')
  assert.equal(result.fields.modified, 'read')
  assert.equal(result.fields.author, 'read')
  assert.equal(result.fields.software, 'declared')
  assert.ok(result.groups.includes('XMP'))
  assert.equal(result.partial, true)
  assert.doesNotMatch(JSON.stringify(result), /Fictici|2024/)
})

test('IFDs ambíguos, ponteiros, datas inválidas e limites mantêm lacunas explícitas', async () => {
  const inspect = data => inspectPhoto(new Blob([png(block('eXIf', data))]))
  const invalid = await inspect(tiff(true, { date: '2023:02:29 10:00:00', preview: false }))
  assert.equal(invalid.fields.capture, 'unavailable')
  assert.equal(invalid.fields.thumbnail, 'inferred')
  assert.ok(invalid.partial)
  for (const gps of [8, 0xffffffff]) {
    const facts = await inspect(tiff(false, { gps }))
    assert.equal(facts.fields.gps, 'declared')
    assert.equal(facts.fields.thumbnail, 'unavailable')
    assert.ok(facts.partial)
  }
  const tooMany = tiff()
  tooMany.writeUInt16LE(4097, 8)
  for (const data of [tooMany, Buffer.of(73), tiff().subarray(0, 12)]) {
    const facts = await inspect(data)
    assert.equal(facts.fields.author, 'unavailable')
    assert.equal(facts.width, 7)
    assert.ok(facts.partial)
  }
  const truncated = await inspectPhoto(new Blob([png().subarray(0, -5)]))
  assert.ok(truncated.partial)
  assert.equal(truncated.fields.orientation, 'unavailable')
  assert.equal(truncated.width, null)
})

test('GPS exige referências, componentes válidos e os dois conjuntos de racionais completos', async () => {
  const inspect = data => inspectPhoto(new Blob([png(block('eXIf', data))]))
  // Os quatro registros GPS começam nos offsets 182, 194, 206 e 218 do TIFF.
  const lat = tiff().readUInt32LE(202), lon = tiff().readUInt32LE(226)
  for (const mutate of [
    b => b.write('E', 190), b => b.write('S', 214),
    b => b.writeUInt32LE(0, lat + 4), b => b.writeUInt32LE(0, lon + 20),
    b => b.writeUInt32LE(60, lon + 8), b => b.writeUInt32LE(60, lat + 16),
    b => b.writeUInt32LE(90, lat), b => b.writeUInt32LE(181, lon),
    b => b.writeUInt32LE(182, 202), b => b.writeUInt32LE(b.length - 23, 226),
    b => b.writeUInt32LE(2, 198), b => b.writeUInt16LE(3, 180)
  ]) {
    const data = tiff()
    mutate(data)
    const result = await inspect(data)
    assert.equal(result.fields.gps, 'declared')
    assert.ok(result.partial)
  }
  const duplicate = tiff()
  duplicate.writeUInt16LE(0x010f, 22)
  const conflict = await inspect(duplicate)
  assert.equal(conflict.fields.orientation, 'unavailable')
  assert.match(conflict.limits.join(' '), /duplicados/)
  for (const offset of [null, '+14:00', '+14:01', '+23:45', '+02:60', 'texto']) {
    const result = await inspect(tiff(true, { offset }))
    assert.equal(result.fields.capture, 'read')
    assert.equal(result.fields.offset, !offset ? 'absent' : offset === '+14:00' ? 'read' : 'unavailable')
  }
})

test('miniaturas truncadas ou só com marcadores não comprovam a presença de uma prévia legível', async () => {
  for (const mutate of [
    b => b.writeUInt32LE(0xffffffff, 270),
    b => b.writeUInt32LE(tinyJPEG().length - 2, 282),
    b => { b.writeUInt32LE(4, 282); b.set([255, 216, 255, 217], 640) },
    b => b.fill(0, 642, 640 + tinyJPEG().length - 2)
  ]) {
    const data = tiff()
    mutate(data)
    const facts = await inspectPhoto(new Blob([png(block('eXIf', data))]))
    assert.equal(facts.fields.thumbnail, 'declared')
    assert.ok(facts.partial)
  }
  const bytes = tinyJPEG()
  for (const size of [0, 2, 3]) {
    const jfif = Buffer.concat([
      Buffer.of(255, 224, 0, 16 + size), Buffer.from('JFIF\0'), Buffer.of(1, 1, 0, 0, 1, 0, 1, 1, 1), Buffer.alloc(size)
    ])
    const facts = await inspectPhoto(new Blob([bytes.subarray(0, 2), jfif, bytes.subarray(2)]))
    assert.equal(facts.fields.thumbnail, size === 3 ? 'read' : 'declared')
    assert.equal(facts.partial, size < 3)
  }
})

test('arquivos desconhecidos, limite de 40 MiB, interrupção e cancelamento', async () => {
  assert.equal(await inspectPhoto(new File(['texto'], 'imagem.jpg', { type: 'image/jpeg' })), null)
  class Restricted extends Blob {
    reads = 0
    async arrayBuffer() { this.reads++; throw new Error('Falha de leitura') }
  }
  class Large extends Restricted {
    get size() { return 40 * 1024 * 1024 + 1 }
  }
  const large = new Large([png()])
  const result = await inspectPhoto(large)
  assert.ok(result.partial)
  assert.match(result.limits.join(' '), /40 MiB/)
  assert.equal(large.reads, 0)
  assert.equal(result.matchesExtension, null)
  assert.ok((await inspectPhoto(new Restricted([png()]))).partial)
  await assert.rejects(inspectPhoto(new Blob([png()]), { signal: AbortSignal.abort() }), { name: 'AbortError' })
  const controller = new AbortController()
  const pending = inspectPhoto(new Blob([png()]), { signal: controller.signal })
  controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
})

test('JPEG, WebP e PNG reais do navegador, exportação, releitura e comparação por teclado a 320 px', async t => {
  const browser = await launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 320, height: 568 }, reducedMotion: 'reduce' })
  // Somente módulos locais em memória. O navegador permanece offline.
  await page.context().setOffline(true)
  const modules = ['core/png.js', 'core/image-input.js', 'core/image.js', 'core/photo.js', 'ui/photo-review.js']
  const unexpected = []
  await page.route('**/*', route => {
    const path = new URL(route.request().url()).pathname.slice(1)
    if (path === '') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><body></body></html>' })
    if (modules.includes(path)) return route.fulfill({ contentType: 'text/javascript', body: readFileSync(new URL('../public/' + path, import.meta.url)) })
    unexpected.push(path)
    return route.abort()
  })
  await page.goto('http://127.0.0.1/')
  for (const name of ['style.css', 'photo.css']) {
    await page.addStyleTag({ content: readFileSync(new URL('../public/' + name, import.meta.url), 'utf8') })
  }
  const invalidPixels = Buffer.concat([png().subarray(0, 33), block('IDAT', Buffer.of(0)), block('IEND', Buffer.alloc(0))])
  const result = await page.evaluate(async ({ exif, png, tiny, invalid }) => {
    const { inspectPhoto } = await import('./core/photo.js')
    const { openImage, exportImage } = await import('./core/image.js')
    const { renderPhoto } = await import('./ui/photo-review.js')
    const preview = await createImageBitmap(new Blob([Uint8Array.from(tiny)], { type: 'image/jpeg' }))
    if (preview.width !== 1 || preview.height !== 1) throw new Error('Miniatura de teste inválida')
    preview.close()
    const bad = new Blob([Uint8Array.from(invalid)])
    if ((await inspectPhoto(bad)).width !== 7) throw new Error('A ficha tentou expandir o IDAT')
    if (await openImage(bad).then(() => true, () => false)) throw new Error('O editor aceitou IDAT inválido')
    const canvas = document.createElement('canvas')
    canvas.width = 7
    canvas.height = 4
    canvas.getContext('2d').fillRect(0, 0, 2, 2)
    const images = [new File([Uint8Array.from(png)], 'NomeFicticio.png')]
    for (const mime of ['image/jpeg', 'image/webp']) {
      const blob = await new Promise(resolve => canvas.toBlob(resolve, mime))
      const b = new Uint8Array(await blob.arrayBuffer())
      if (mime === 'image/jpeg') {
        const len = exif.length + 8
        const app1 = Uint8Array.from([255, 225, len >> 8, len & 255, 69, 120, 105, 102, 0, 0, ...exif])
        images.push(new File([b.slice(0, 2), app1, b.slice(2)], 'NomeFicticio.jpg'))
      } else {
        if (String.fromCharCode(...b.slice(12, 16)) !== 'VP8X') throw new Error('WebP sem cabeçalho estendido')
        b[20] |= 8
        const chunk = Uint8Array.from([69, 88, 73, 70, 0, 0, 0, 0, ...exif])
        new DataView(chunk.buffer).setUint32(4, exif.length, true)
        new DataView(b.buffer).setUint32(4, b.length + chunk.length - 8, true)
        images.push(new File([b, chunk], 'NomeFicticio.webp'))
      }
    }
    const out = []
    for (const file of images) {
      const facts = await inspectPhoto(file)
      const opened = await openImage(file)
      const { blob } = await exportImage(opened.canvas, {})
      const clean = await inspectPhoto(blob)
      if (Object.values(clean.fields).some(value => value !== 'absent')) throw new Error('Campo copiado')
      if (JSON.stringify(await inspectPhoto(file)) !== JSON.stringify(facts)) throw new Error('Original modificado')
      if (!renderPhoto(facts).textContent.includes('Remova a localização antes de publicar')) throw new Error('GPS sem ação')
      if (renderPhoto(facts, facts).textContent.includes('campos retirados')) throw new Error('Remoção indevida')
      const partial = await inspectPhoto(blob.slice(0, -1))
      if (renderPhoto(facts, partial).querySelector('[data-state=removed]')) throw new Error('Cópia truncada relatou remoção')
      const review = renderPhoto(facts, clean)
      // O navegador pode incluir ICC no WebP. Uma leitura parcial não confirma retirada.
      const gps = [...review.querySelectorAll('tbody tr')].find(row => row.cells[0].textContent === 'Localização GPS')
      if (gps.cells[2].dataset.state !== (facts.partial ? 'absent' : 'removed')) throw new Error('GPS e cobertura incompatíveis')
      if (facts.partial && review.querySelector('[data-state=removed]')) throw new Error('Original parcial relatou remoção')
      document.body.replaceChildren(review)
      out.push([facts.format, facts.fields.gps, facts.matchesExtension,
        clean.format, clean.width, clean.height, clean.fields.gps, clean.groups.length])
    }
    return out
  }, { exif: [...tiff()], png: [...photoPNG()], tiny: [...tinyJPEG()], invalid: [...invalidPixels] })
  assert.deepEqual(result, ['PNG', 'JPEG', 'WebP'].map(type => [type, 'read', true, 'PNG', 4, 7, 'absent', 0]))
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  assert.equal(await page.getByRole('table').isVisible(), true)
  const text = await page.locator('.photo-review').innerText()
  if (text.includes('Leitura parcial')) {
    assert.match(text, /Localização GPS\s+Lido\s+Ausente/)
    assert.match(text, /Nenhuma remoção foi confirmada/)
  } else assert.match(text, /Localização GPS\s+Lido\s+Retirado/)
  assert.doesNotMatch(text, /Fictici|2024|13:14|-03:00/)
  assert.equal(await page.locator('a, img, iframe').count(), 0)
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  assert.deepEqual(unexpected, [])
})
