import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { crc32 } from 'node:zlib'
import { launch, url } from './browser.mjs'

let browser
before(async () => { browser = await launch() })
after(async () => { await browser?.close() })

// Contextos efêmeros. A página só pode ler recursos da origem local na
// abertura. Mesmo o loopback fica indisponível durante a edição e a exportação.
async function editor(t, mobile = false) {
  const context = await browser.newContext({
    viewport: mobile ? {width: 390, height: 844} : {width: 1440, height: 900},
    isMobile: mobile, hasTouch: mobile, reducedMotion: 'reduce', locale: 'pt-BR',
    acceptDownloads: true, serviceWorkers: 'block'
  })
  const unexpected = []
  let loaded = false
  t.after(async () => {
    await context.close()
    assert.deepEqual(unexpected, [], 'Erro de execução ou pedido de rede inesperado')
  })
  await context.route('**/*', route => {
    const request = route.request()
    const target = new URL(request.url())
    if (loaded || target.origin !== new URL(url).origin || target.search || request.method() !== 'GET') {
      unexpected.push(request.method())
      return route.abort()
    }
    return route.continue()
  })
  const page = await context.newPage()
  page.setDefaultTimeout(8000)
  page.on('pageerror', error => unexpected.push(error.name))
  await page.goto(url)
  await page.locator('#sheet').waitFor()
  await page.evaluate(() => document.fonts.ready.then(() => true))
  await context.setOffline(true)
  loaded = true
  return page
}

const action = (page, name) => page.locator('#dialogActions').getByRole('button', {name, exact:true})
async function confirmReview(page, name) {
  const submit = action(page, name)
  await submit.waitFor()
  assert.ok(await submit.isDisabled())
  await page.getByRole('checkbox').check()
  assert.ok(await submit.isEnabled())
  return submit
}

// O download real ocorre na área temporária do navegador de teste. Não há
// gravação na pasta de downloads da pessoa nem contato com sua área de transferência.
async function download(page, button, expectedName) {
  const [file] = await Promise.all([page.waitForEvent('download'), button.click()])
  try {
    assert.equal(file.suggestedFilename(), expectedName)
    const chunks = []
    for await (const chunk of await file.createReadStream()) chunks.push(chunk)
    return Buffer.concat(chunks)
  } finally {
    await file.delete()
  }
}

async function clearSession(page) {
  await page.locator('#clear').click()
  await action(page, 'Limpar sessão').click()
  await page.locator('#blank').waitFor()
  assert.equal(await page.locator('#original').inputValue(), '')
  assert.equal(await page.locator('#result').textContent(), '')
  assert.equal(await page.locator('#input').inputValue(), '')
  assert.equal(await page.locator('#pixels canvas, #items .find, #queue .find, .proof').count(), 0)
  assert.ok(await page.locator('#verify').isDisabled())
  assert.deepEqual(await page.evaluate(async () => [
    localStorage.length, sessionStorage.length, (await indexedDB.databases()).length, (await caches.keys()).length
  ]), [0, 0, 0, 0])
  for (const mode of ['text', 'batch']) {
    await page.locator('[data-mode="' + mode + '"]').click()
    assert.ok(await page.locator('#verify').isDisabled())
    assert.ok(await page.locator('#undo').isDisabled())
    assert.ok(await page.locator('#redo').isDisabled())
  }
}

test('Texto com teclado, seleção manual, edição, histórico, verificação, download e reabertura do TXT', async t => {
  const page = await editor(t)
  const original = page.locator('#original'), result = page.locator('#result')
  const raw = 'Projeto Lua\ncontato@exemplo.test e contato@exemplo.test\nIP=192.0.2.17\n🔒 senha="demonstração"'
  const expected = '[MANUAL_01]\n[EMAIL_01] e [EMAIL_01]\nIP=[IP_01]\n🔒 senha="[SEGREDO_01]"'
  await page.locator('[data-mode="text"]').press('Enter')
  await original.fill(raw)
  assert.equal(await page.locator('#items .find').count(), 4)
  assert.doesNotMatch(await page.locator('aside').innerText(), /contato|192\.0|demonstração/)
  await page.locator('#items .locate').first().press('Enter')
  assert.deepEqual(await original.evaluate(el => [el.selectionStart, el.selectionEnd]), [12, 32])
  await page.keyboard.press('Control+Home')
  await page.keyboard.press('Shift+End')
  await page.locator('#markText').press('Enter')
  assert.equal(await result.textContent(), expected)
  await original.press('Control+Home')
  await page.keyboard.insertText('Relatório · ')
  assert.equal(await result.textContent(), 'Relatório · ' + expected)
  await page.keyboard.press('Control+z')
  assert.equal(await result.textContent(), expected)
  await page.keyboard.press('Control+Shift+z')
  assert.equal(await original.inputValue(), 'Relatório · ' + raw)
  await page.keyboard.press('Control+Enter')
  await page.locator('.proof pre').waitFor()
  const final = 'Relatório · ' + expected
  assert.equal(await page.locator('.proof pre').textContent(), final)
  assert.ok(await action(page, 'Copiar').isDisabled())
  const bytes = await download(page, await confirmReview(page, 'Baixar TXT'), 'protegida.txt')
  assert.deepEqual(bytes, Buffer.from(final, 'utf8'))
  assert.equal(await original.inputValue(), 'Relatório · ' + raw)
  await clearSession(page)
  await page.locator('[data-mode="text"]').click()
  await page.locator('#input').setInputFiles({name:'protegida.txt', mimeType:'text/plain', buffer:bytes})
  await page.waitForFunction(() => document.querySelector('#original').value.length > 0)
  assert.equal(await original.inputValue(), final)
  assert.equal(await result.textContent(), final)
  assert.equal(await page.locator('#items .find').count(), 0)
})

test('Colagem sintética, recusa de texto inválido e preservação da edição anterior', async t => {
  const page = await editor(t)
  const raw = 'análise=demo@exemplo.test\r\nIP=192.0.2.31'
  const accepted = await page.evaluate(text => {
    const data = new DataTransfer()
    data.setData('text/plain', text)
    const event = new ClipboardEvent('paste', {clipboardData:data, bubbles:true, cancelable:true})
    document.body.dispatchEvent(event)
    return event.defaultPrevented
  }, raw)
  assert.ok(accepted)
  await page.locator('#writer').waitFor()
  for (const buffer of [Buffer.alloc(0), Buffer.from([0xc3,0x28]), Buffer.from('binário\0'), Buffer.alloc(250001, 65)]) {
    await page.locator('#input').setInputFiles({name:'amostra.log', mimeType:'text/plain', buffer})
    await page.locator('#modal').waitFor()
    assert.match(await page.locator('#modalTitle').innerText(), /Não foi possível abrir/)
    await action(page, 'Entendi').click()
    assert.equal(await page.locator('#original').inputValue(), raw.replaceAll('\r',''))
    assert.equal(await page.locator('#result').textContent(), 'análise=[EMAIL_01]\nIP=[IP_01]')
    assert.equal(await page.locator('#input').inputValue(), '')
  }
})

test('Celular emulado, código literal, cancelamento, segredo bloqueado e alerta de dado pendente', async t => {
  const page = await editor(t, true)
  const raw = 'const token = "segredo fictício";\r\nconst servidor = "203.0.113.42";\r\n// <img src=x alt="amostra">'
  await page.locator('[data-mode="text"]').tap()
  await page.locator('#input').setInputFiles({name:'exemplo.js', mimeType:'text/javascript', buffer:Buffer.from(raw)})
  const removeSecret = page.getByRole('button', {name:'Remover proteção de Possível segredo'})
  await removeSecret.tap()
  await action(page, 'Cancelar').tap()
  assert.match(await page.locator('#result').textContent(), /\[SEGREDO_01\]/)
  await removeSecret.tap()
  await action(page, 'Remover').tap()
  await page.locator('#verify').tap()
  await page.locator('#dialogBody [role="alert"]').waitFor()
  assert.match(await page.locator('#dialogBody').innerText(), /Exportação bloqueada/)
  assert.equal(await page.locator('.proof, #dialogActions .primary').count(), 0)
  await action(page, 'Voltar').tap()
  await page.locator('#undo').tap()
  await page.getByRole('button', {name:'Remover proteção de Endereço IP'}).tap()
  await action(page, 'Remover').tap()
  await page.locator('#verify').tap()
  await page.locator('.proof pre').waitFor()
  assert.match(await page.locator('#dialogBody').innerText(), /Possíveis dados sensíveis no texto final/)
  assert.equal(await page.locator('#result img, .proof img').count(), 0)
  assert.equal(await page.locator('.proof pre').textContent(), raw.replace('segredo fictício','[SEGREDO_01]').replaceAll('\r',''))
  assert.ok(await page.locator('dialog').evaluate(el => el.scrollWidth <= el.clientWidth))
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await action(page, 'Voltar').tap()
  await page.locator('#clear').tap()
  await action(page, 'Cancelar').tap()
  assert.equal(await page.locator('#original').inputValue(), raw.replaceAll('\r',''))
  await clearSession(page)
})

// Lê os registros do ZIP a partir dos bytes baixados, sem importar o empacotador.
function readMembers(bytes) {
  const end = bytes.length - 22
  assert.equal(bytes.readUInt32LE(end), 0x06054b50)
  const count = bytes.readUInt16LE(end + 10)
  let central = bytes.readUInt32LE(end + 16)
  const members = []
  for (let i = 0; i < count; i++) {
    assert.equal(bytes.readUInt32LE(central), 0x02014b50)
    assert.equal(bytes.readUInt16LE(central + 10), 0)
    const length = bytes.readUInt16LE(central + 28)
    const name = bytes.toString('utf8', central + 46, central + 46 + length)
    const offset = bytes.readUInt32LE(central + 42)
    assert.equal(bytes.readUInt32LE(offset), 0x04034b50)
    const start = offset + 30 + bytes.readUInt16LE(offset + 26) + bytes.readUInt16LE(offset + 28)
    const data = bytes.subarray(start, start + bytes.readUInt32LE(central + 24))
    assert.equal(crc32(data), bytes.readUInt32LE(central + 16))
    members.push({name, data})
    central += 46 + length + bytes.readUInt16LE(central + 30) + bytes.readUInt16LE(central + 32)
  }
  assert.equal(central, end)
  return members
}

test('Lote misto, invalidação após editar, ZIP relido, pixels e texto isolados, limpeza', async t => {
  const page = await editor(t)
  const image = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 320
    c.height = 180
    const ctx = c.getContext('2d')
    ctx.fillStyle = '#dd3032'
    ctx.fillRect(0,0,c.width,c.height)
    return c.toDataURL().split(',')[1]
  })
  // Deixe um documento separado aberto para testar o isolamento da sessão.
  await page.locator('[data-mode="text"]').click()
  const separate = 'outra@exemplo.test e teste@exemplo.test'
  await page.locator('#original').fill(separate)
  await page.locator('[data-mode="batch"]').click()
  const raw = 'destino=teste@exemplo.test\norigem=teste@exemplo.test'
  const expected = 'destino=[EMAIL_01]\norigem=[EMAIL_01]'
  await page.locator('#input').setInputFiles([
    {name:'nome-ficticio.log', mimeType:'text/plain', buffer:Buffer.from(raw)},
    {name:'origem-ficticia.png', mimeType:'image/png', buffer:Buffer.from(image,'base64')}
  ])
  const rows = page.locator('#queue .locate'), verify = page.locator('#verify')
  await rows.nth(1).waitFor()
  assert.equal(await rows.count(), 2)
  assert.doesNotMatch(await page.locator('#queue').innerText(), /fictici|exemplo\.test/)
  assert.ok(await verify.isDisabled())
  await rows.first().click()
  assert.equal(await page.locator('#result').textContent(), expected)
  await verify.click()
  await (await confirmReview(page, 'Adicionar ao lote')).click()
  assert.ok(await verify.isDisabled())
  await rows.nth(1).click()
  assert.equal(await page.locator('#original').inputValue(), '')
  assert.equal(await page.locator('#items .find').count(), 0)
  await page.locator('#overlay').press('Enter')
  await page.keyboard.press('Enter')
  assert.equal(await page.locator('#items .find').count(), 1)
  await verify.click()
  await page.locator('.proof img').waitFor()
  await (await confirmReview(page, 'Adicionar ao lote')).click()
  assert.ok(await verify.isEnabled())
  await rows.first().click()
  await page.locator('#original').fill(raw + '\nregistro=192.0.2.22')
  await page.locator('#backBatch').click()
  assert.ok(await verify.isDisabled())
  assert.match(await rows.nth(1).innerText(), /Cópia verificada/)
  await rows.first().click()
  await verify.click()
  await (await confirmReview(page, 'Adicionar ao lote')).click()
  const zip = await download(page, verify, 'protegidas.zip')
  const members = readMembers(zip)
  assert.deepEqual(members.map(m => m.name), ['protegida-01.txt','protegida-02.png'])
  assert.deepEqual(members[0].data, Buffer.from(expected + '\nregistro=[IP_01]'))
  const png = members[1].data
  assert.equal(png.readUInt8(25), 2, 'PNG em RGB')
  const pixels = await page.evaluate(async data => {
    const image = await createImageBitmap(new Blob([data], {type:'image/png'}))
    const canvas = new OffscreenCanvas(image.width, image.height)
    const ctx = canvas.getContext('2d')
    ctx.drawImage(image,0,0)
    image.close()
    return [canvas.width, canvas.height, ...ctx.getImageData(1,1,1,1).data, ...ctx.getImageData(160,90,1,1).data]
  }, new Uint8Array(png))
  assert.deepEqual(pixels, [320,180,221,48,50,255,8,10,9,255])
  await page.locator('[data-mode="text"]').click()
  assert.equal(await page.locator('#original').inputValue(), separate)
  assert.equal(await page.locator('#result').textContent(), '[EMAIL_01] e [EMAIL_02]')
  await page.locator('[data-mode="batch"]').click()
  assert.equal(await rows.count(), 2)
  await clearSession(page)
})
