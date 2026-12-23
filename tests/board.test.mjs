import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { launch, url } from './browser.mjs'

let browser
before(async () => { browser = await launch() })
after(async () => { await browser?.close() })

// Cada cenário abre o aplicativo em um perfil efêmero distinto. As únicas
// entradas são o exemplo distribuído e um PNG criado em memória no teste.
async function editor(t, mobile = false) {
  const page = await browser.newPage({
    viewport: mobile ? {width:390, height:844} : {width:1440, height:900},
    isMobile:mobile, hasTouch:mobile, deviceScaleFactor:mobile ? 3 : 1,
    locale:'pt-BR', reducedMotion:'reduce'
  })
  const unexpected = []
  page.setDefaultTimeout(8000)
  page.on('pageerror', error => unexpected.push(error.name))
  await page.route('**/*', route => {
    const req = route.request()
    if (!req.url().startsWith(url) || req.method() !== 'GET') {
      unexpected.push(req.method())
      return route.abort()
    }
    return route.continue()
  })
  t.after(async () => {
    await page.context().close()
    assert.deepEqual(unexpected, [], 'Exceção da página ou pedido fora da origem local')
  })
  await page.goto(url)
  await page.locator('#sheet').waitFor()
  assert.equal(await page.locator('#sheet.intro, #pixels .anim').count(), 0)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  return page
}

async function openPNG(page, bytes) {
  if (!bytes) {
    bytes = Buffer.from(await page.evaluate(() => {
      const surface = document.createElement('canvas')
      surface.width = 640
      surface.height = 360
      const ctx = surface.getContext('2d')
      ctx.fillStyle = '#df4237'
      ctx.fillRect(0,0,surface.width,surface.height)
      return surface.toDataURL().split(',')[1]
    }), 'base64')
  }
  const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20)
  await page.locator('#input').setInputFiles({
    name:'captura-ficticia.png', mimeType:'image/png', buffer:bytes
  })
  await page.locator('#pixels canvas[width="' + width + '"][height="' + height + '"]').waitFor()
  assert.match(await page.locator('#dimensions').textContent(), /PNG/)
  assert.equal(await page.locator('#items .find').count(), 0)
}

const dimensions = page => page.locator('#pixels canvas').evaluate(c => [c.width, c.height])
const original = [223,66,55,255]
async function pixel(page, x, y) {
  return page.locator('#pixels canvas').evaluate((canvas, [x,y]) =>
    [...canvas.getContext('2d').getImageData(x,y,1,1).data], [x,y])
}

async function covered(page, x, y) {
  const rgba = await pixel(page,x,y)
  assert.notDeepEqual(rgba, original, 'A área marcada continuou exposta')
  assert.equal(rgba[3], 255)
}

// As posições estão em frações da imagem visível. O mesmo gesto deve
// funcionar ao reduzir o canvas no celular e ao alterar a escala no desktop.
async function drag(page, session, x0, y0, x1, y1) {
  const r = await page.locator('#overlay').boundingBox()
  const at = fraction => ({
    x:Math.round(r.x + r.width * (x0 + fraction * (x1 - x0))),
    y:Math.round(r.y + r.height * (y0 + fraction * (y1 - y0)))
  })
  const a = at(0), b = at(1)
  if (!session) {
    await page.mouse.move(a.x,a.y)
    await page.mouse.down()
    await page.mouse.move(b.x,b.y,{steps:6})
    await page.mouse.up()
    return
  }
  const dispatch = (type, p) => session.send('Input.dispatchTouchEvent', {
    type, touchPoints:p ? [{...p, id:1, radiusX:3, radiusY:3}] : []
  })
  await dispatch('touchStart',a)
  for (let i = 1; i <= 6; i++) await dispatch('touchMove', at(i/6))
  // Simule a parada do dedo antes de soltá-lo. Um movimento instantâneo
  // vira um gesto de inércia no Chromium e descarta o próximo toque.
  await page.waitForTimeout(180)
  await dispatch('touchEnd')
}

for (const mobile of [false,true]) {
  test((mobile ? 'Celular emulado com toque' : 'Desktop com mouse') +
    ' — abrir, marcar, desfazer, refazer, mover, recortar e ampliar', async t => {
    const page = await editor(t,mobile)
    const session = mobile ? await page.context().newCDPSession(page) : null
    const press = selector => mobile ? page.locator(selector).tap() : page.locator(selector).click()
    await openPNG(page)
    assert.ok(await page.locator('#undo').isDisabled())
    await press('button[data-tool="mask"]')
    await drag(page,session,.20,.25,.47,.45)
    await page.locator('.box.active').waitFor()
    await covered(page,210,126)
    assert.deepEqual(await pixel(page,400,200),original)
    await press('#undo')
    assert.deepEqual(await pixel(page,210,126),original)
    await press('#redo')
    await covered(page,210,126)

    await press('button[data-tool="select"]')
    await drag(page,session,.34,.35,.60,.55)
    assert.deepEqual(await pixel(page,210,126),original)
    await covered(page,384,198)

    await press('button[data-tool="crop"]')
    await drag(page,session,.10,.10,.90,.90)
    await page.locator('.box.trim').waitFor()
    assert.deepEqual(await dimensions(page),[640,360])
    await press('#context [aria-label="Aplicar"]')
    const [w,h] = await dimensions(page)
    assert.ok(Math.abs(w - 512) <= 4 && Math.abs(h - 288) <= 4)
    await covered(page,320,162)
    assert.deepEqual(await pixel(page,12,12),original)
    await press('#undo')
    assert.deepEqual(await dimensions(page),[640,360])
    await press('#redo')
    assert.deepEqual(await dimensions(page),[w,h])

    const sheet = page.locator('#sheet')
    const fit = await sheet.boundingBox()
    await press('#plus')
    const enlarged = await sheet.boundingBox()
    assert.ok(enlarged.width > fit.width * 1.2)
    await press('button[data-tool="hand"]')
    await drag(page,session,.4,.5,.55,.5)
    assert.ok((await sheet.boundingBox()).x > enlarged.x + 20)
    await press('#fit')
    assert.ok(Math.abs((await sheet.boundingBox()).x - fit.x) < 1)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))

    await press('#verify')
    await page.locator('.proof img').waitFor()
    const confirm = '#dialogActions .primary'
    assert.ok(await page.locator(confirm).isDisabled())
    await press('.review input[type="checkbox"]')
    const [download] = await Promise.all([page.waitForEvent('download'), press(confirm)])
    assert.equal(download.suggestedFilename(),'protegida.png')
    const chunks = []
    for await (const chunk of await download.createReadStream()) chunks.push(chunk)
    await download.delete()
    const bytes = Buffer.concat(chunks)
    assert.deepEqual([...bytes.subarray(0,8)],[137,80,78,71,13,10,26,10])
    assert.equal(bytes[25],2, 'O PNG precisa ser RGB sem canal alfa')
    assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)],[w,h])

    await press('#clear')
    await press('#dialogActions .primary')
    await page.locator('#blank').waitFor()
    await openPNG(page,bytes)
    assert.ok(await page.locator('#undo').isDisabled())
    assert.deepEqual(await pixel(page,320,162),[8,10,9,255])
    assert.deepEqual(await pixel(page,12,12),original)
  })
}

test('Teclado — criar, ajustar, mover e restaurar uma tarja sem apontador', async t => {
  const page = await editor(t)
  await openPNG(page)
  const key = value => page.keyboard.press(value)
  await key('r')
  assert.ok(await page.locator('#overlay').evaluate(e => e.matches(':focus-visible')))
  await key('Enter')
  await key('Shift+ArrowRight')
  await key('Alt+Shift+ArrowDown')
  assert.equal(await page.locator('#context .mono').textContent(),'256 × 46')
  await key('Enter')
  assert.deepEqual(await pixel(page,197,163),original)
  await covered(page,203,206)
  assert.deepEqual(await pixel(page,203,209),original)
  await key('Shift+ArrowRight')
  assert.deepEqual(await pixel(page,203,206),original)
  await key('Control+z')
  await covered(page,203,206)
  await key('Control+Shift+z')
  assert.deepEqual(await pixel(page,203,206),original)
  await key('Escape')
  assert.ok(await page.locator('#context').isHidden())
  await key('c')
  await key('Enter')
  await key('Escape')
  assert.deepEqual(await dimensions(page),[640,360])
  assert.equal(await page.locator('.box.trim').count(),0)
})

test('Arrastar e colar imagens sintéticas sem consultar a área de transferência do sistema', async t => {
  const page = await editor(t)
  for (const event of ['drop','paste']) {
    await page.evaluate(async type => {
      const canvas = document.createElement('canvas')
      canvas.width = type === 'drop' ? 412 : 450
      canvas.height = 200
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#df4237'
      ctx.fillRect(0,0,canvas.width,canvas.height)
      const data = new DataTransfer()
      const blob = await new Promise(resolve => canvas.toBlob(resolve))
      data.items.add(new File([blob],'exemplo.png',{type:'image/png'}))
      const input = type === 'drop'
        ? new DragEvent('drop',{dataTransfer:data, cancelable:true})
        : new ClipboardEvent('paste',{clipboardData:data, cancelable:true})
      window.dispatchEvent(input)
    },event)
    if (event === 'paste') await page.locator('#dialogActions .primary').click()
    const width = event === 'drop' ? 412 : 450
    await page.locator('#pixels canvas[width="' + width + '"]').waitFor()
    assert.deepEqual(await pixel(page,20,20),original)
  }
  await page.locator('#input').setInputFiles({
    name:'formato-falso.png', mimeType:'image/png', buffer:Buffer.from('<svg/>')
  })
  await page.locator('#modal').waitFor()
  assert.match(await page.locator('#modalTitle').innerText(),/Não foi possível abrir/i)
  await page.keyboard.press('Escape')
  assert.deepEqual(await dimensions(page),[450,200])
  assert.deepEqual(await pixel(page,20,20),original)
})

test('Anotação visível, estilos opacos e confirmação para excluir uma tarja', async t => {
  const page = await editor(t)
  await openPNG(page)
  await page.keyboard.press('t')
  await page.keyboard.press('Enter')
  await page.locator('#dialogBody input[name="text"]').fill('Nota fictícia')
  await page.locator('#dialogActions .primary').click()
  assert.deepEqual(await pixel(page,193,163),[177,255,54,255])
  await page.locator('button[data-tool="mask"]').click()
  await drag(page,null,.27,.42,.70,.60)
  const swatches = page.locator('#swatches button')
  assert.equal(await swatches.count(),5)
  const patterns = new Set()
  for (const swatch of await swatches.all()) {
    await swatch.click()
    assert.equal(await swatch.getAttribute('aria-pressed'),'true')
    const result = await page.locator('#pixels canvas').evaluate(c => {
      const data = c.getContext('2d').getImageData(184,160,224,48).data
      let opaque = true, different = true, checksum = 1
      for (let i = 0; i < data.length; i += 4) {
        if (data[i+3] !== 255) opaque = false
        if (data[i] === 223 && data[i+1] === 66 && data[i+2] === 55) different = false
        checksum = Math.imul(checksum,31) + data[i]
      }
      return { opaque, different, checksum }
    })
    assert.ok(result.opaque && result.different)
    patterns.add(result.checksum)
  }
  assert.equal(patterns.size,5)
  await page.locator('#context [aria-label="Excluir"]').click()
  await page.locator('#modal').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('#modal').waitFor({state:'hidden'})
  await covered(page,432,195)
  await page.locator('#context [aria-label="Excluir"]').click()
  await page.locator('#dialogActions .primary').click()
  assert.deepEqual(await pixel(page,432,195),original)
  assert.deepEqual(await pixel(page,193,163),[177,255,54,255])
})

test('OCR no exemplo do editor — inspeção sem exibir valores', async t => {
  const page = await editor(t)
  await page.locator('#ocr').click()
  await page.locator('#ocrStatus').waitFor()
  await page.locator('#ocr:enabled').waitFor()
  const items = page.locator('#items .find')
  assert.equal(await items.count(),3)
  const text = await page.locator('#items').innerText()
  assert.match(text,/E-mail/i)
  assert.match(text,/Telefone/i)
  assert.match(text,/IP/)
  assert.doesNotMatch(text,/@|192\.0\.2|95555/)
  assert.match(await page.locator('#ocrStatus').innerText(), /err|omi|imprecis/i)
  const pending = items.filter({hasText:'Pendente'})
  assert.equal(await pending.count(),1)
  await pending.locator('.locate').click()
  await page.locator('#overlay .box.active').waitFor()
  await page.locator('#context [aria-label="Proteger"]').click()
  assert.equal(await pending.count(),0)
  await page.locator('#undo').click()
  assert.equal(await pending.count(),1)
})
