import assert from 'node:assert/strict'
import { launch, url } from './browser.mjs'

const browser = await launch()
try {
  const page = await browser.newPage()
  const external = []
  const afterLoad = []
  let loaded = false
  await page.route('**/*', route => {
    const req = route.request()
    if (loaded) afterLoad.push(req.method())
    if (!req.url().startsWith(url) || req.method() !== 'GET') {
      external.push(req.method())
      return route.abort()
    }
    return route.continue()
  })
  await page.goto(url + 'test.html')
  await page.evaluate(async () => {
    const { sample } = await import('/ui/sample.js')
    const { runOCR } = await import('/core/ocr.js')
    window.reader = runOCR
    window.example = await sample()
    await document.fonts.load('24px Archivo')
  })
  loaded = true
  await page.context().setOffline(true)

  const sampleResult = await page.evaluate(async () => {
    const { canvas, findings } = window.example
    const progress = []
    const read = await window.reader(canvas, { onProgress: value => progress.push(value) })
    return {
      kinds: read.map(r => r.type),
      coordinates: findings.every(f => read.some(r =>
        f.type === r.type && r.x <= f.x + 16 && r.y <= f.y + 13 &&
        r.x + r.w >= f.x + f.w - 16 && r.y + r.h >= f.y + f.h - 14)),
      progress: progress[0] === 0 && progress.at(-1) === 1 &&
        progress.every((p,i) => p >= (progress[i-1] ?? 0) && p <= 1),
      fields: read.every(r => Object.keys(r).sort().join(',') === 'h,label,type,w,x,y')
    }
  })
  assert.deepEqual(sampleResult, {
    kinds: ['EMAIL','TELEFONE','IP'], coordinates: true, progress: true, fields: true
  })

  // A caixa deve cobrir a tinta de cada valor inteiro incluindo caracteres
  // estreitos, dígitos no início, sublinhados e trechos que descem da linha.
  const checks = await page.evaluate(async () => {
    const results = []
    const rows = [
      ['EMAIL', 'ana.silva@example.com'],
      ['IP', '203.0.113.42'],
      ['TELEFONE', '+55 (11) 95555-0184'],
      ['CPF', '123.456.789-00'],
      ['CARTAO', '4111 1111 1111 1111'],
      ['SEGREDO', 'token=sample_123']
    ]
    const canvas = document.createElement('canvas')
    canvas.width = 700
    canvas.height = 280
    const ctx = canvas.getContext('2d', { willReadFrequently:true })
    for (const [font, dark, jpeg] of [
      ['28px Plex', false, false], ['22px Plex', true, false],
      ['24px Plex', false, true], ['28px Arial', false, false],
      ['22px Consolas', false, false], ['16px monospace', true, false]
    ]) {
      ctx.fillStyle = dark ? '#111714' : '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.font = font
      ctx.fillStyle = dark ? '#f5f6f2' : '#111'
      const expected = rows.map(([type, text], i) => {
        const x = 21, y = 36 + i * 44
        ctx.fillText(text, x, y)
        const lead = type === 'SEGREDO' ? ctx.measureText('token=').width : 0
        const metrics = ctx.measureText(text)
        return {
          type,
          x: x + lead + 1, y: y - metrics.actualBoundingBoxAscent + 1,
          right: x + metrics.actualBoundingBoxRight - 1,
          bottom: y + metrics.actualBoundingBoxDescent - 1
        }
      })
      if (jpeg) {
        const blob = await new Promise(done => canvas.toBlob(done, 'image/jpeg', .9))
        const image = await createImageBitmap(blob)
        ctx.drawImage(image, 0, 0)
        image.close()
      }
      const before = ctx.getImageData(0, 0, canvas.width, canvas.height).data
      const found = await window.reader(canvas)
      const after = ctx.getImageData(0, 0, canvas.width, canvas.height).data
      const missing = expected.filter(e => !found.some(b =>
        b.type === e.type && b.x <= e.x && b.y <= e.y &&
        b.x + b.w >= e.right && b.y + b.h >= e.bottom)).map(e => e.type)
      results.push({ font, dark, jpeg, missing, count:found.length, same:before.every((v,i) => v === after[i]) })
    }
    return results
  })
  for (const check of checks) {
    assert.deepEqual(check.missing, [], JSON.stringify(check))
    assert.equal(check.count, 6, JSON.stringify(check))
    assert.ok(check.same, JSON.stringify(check))
  }
  const panel = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 930
    canvas.height = 235
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#111'
    ctx.fillRect(0,0,canvas.width,canvas.height)
    const texture = ctx.createImageData(200,canvas.height)
    for (let i = 0; i < texture.data.length; i += 4) {
      const v = (i * 7) % 255
      texture.data.set([v,v,v,255],i)
    }
    ctx.putImageData(texture,0,0)
    ctx.fillStyle = '#b1ff36'
    ctx.font = '24px Plex'
    ctx.fillText('admin@example.org   203.0.113.7',220,60)
    ctx.fillText('10.0.0.1',220,128)
    ctx.fillText('token=secret_123',220,196)
    return (await window.reader(canvas)).map(({type}) => type)
  })
  assert.deepEqual(panel, ['EMAIL','IP','IP','SEGREDO'])
  const safety = await page.evaluate(async () => {
    const { canvas } = window.example
    const controller = new AbortController()
    const canceled = await window.reader(canvas, {
      signal: controller.signal,
      onProgress(p) { if (p > 0.2) controller.abort() }
    }).then(() => false, error => error.name === 'AbortError')
    const oversized = await window.reader({width:8193, height:1}).then(() => false, () => true)
    const empty = document.createElement('canvas')
    const blank = await window.reader(empty)
    const retry = await window.reader(canvas)
    return { canceled, oversized, blank: blank.length, retry: retry.length }
  })
  assert.deepEqual(safety, { canceled:true, oversized:true, blank:0, retry:3 })
  assert.deepEqual(external, [])
  assert.deepEqual(afterLoad, [])
  console.log('OCR local OK — cartão fictício, 40 áreas, fundos claro e escuro, JPEG, limites, cancelamento, isolamento e zero requisições durante a leitura offline.')
} finally {
  await browser.close()
}
