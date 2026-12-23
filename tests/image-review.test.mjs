import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { launch, url } from './browser.mjs'

let browser, page
before(async () => {
  browser = await launch()
  page = await browser.newPage()
  await page.goto(url + 'test.html')
  await page.addStyleTag({ url: url + 'style.css' })
  await page.evaluate(async () => {
    const { review } = await import('/ui/review.js')
    const { sample, sampleText } = await import('/ui/sample.js')
    const { detectText } = await import('/core/text.js')
    const source = await sample()
    window.image = {
      kind: 'image', source, crop: { x: 0, y: 0, w: 1080, h: 792 },
      masks: source.findings, pending: [], notes: [], scanned: true, ignored: 0
    }
    window.textJob = {
      kind: 'text', text: sampleText, ranges: detectText(sampleText), pending: [], ignored: 0
    }
    const dialog = document.createElement('dialog')
    dialog.id = 'modal'
    dialog.className = 'wide'
    dialog.innerHTML = '<div class="dialog-heading"><h2></h2></div><div id="dialogBody"></div><div id="dialogActions"></div>'
    document.body.append(dialog)
    const body = document.getElementById('dialogBody')
    const actions = document.getElementById('dialogActions')
    const revoke = URL.revokeObjectURL.bind(URL)
    window.revoked = 0
    URL.revokeObjectURL = value => { revoked++; revoke(value) }

    // Nunca toca na área de transferência ou na pasta de downloads da pessoa.
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText(value) { window.copied = value },
        async write(items) { window.copied = await items[0].getType('image/png') }
      }
    })
    window.show = (job, batch = false) => {
      window.saved = window.copied = null
      return review(job, {
        modal(title) {
          dialog.querySelector('h2').textContent = title
          body.replaceChildren()
          actions.replaceChildren()
          dialog.showModal()
          return { body, actions }
        },
        close: () => dialog.close(),
        notify: () => {},
        save: (blob, name) => { window.saved = { blob, name } },
        addToBatch: batch ? entry => { window.saved = entry } : null
      })
    }
    await document.fonts.ready
  })
  await page.context().setOffline(true)
})
after(async () => { await browser?.close() })

test('o diálogo exige revisão, amplia o PNG final e libera a URL após baixar', async () => {
  await page.evaluate(() => show(image))
  const img = page.locator('.proof img')
  assert.equal(await img.evaluate(el => el.naturalWidth), 1080)
  await img.focus()
  await page.keyboard.press('Enter')
  assert.equal(await img.getAttribute('aria-pressed'), 'true')
  await img.click()
  const download = page.getByRole('button', { name: 'Baixar PNG' })
  assert.equal(await download.isDisabled(), true)
  await page.getByRole('checkbox').check()
  await download.click()
  const output = await page.evaluate(() => [saved.name, saved.blob.type, revoked])
  assert.deepEqual(output, ['protegida.png', 'image/png', 1])
})

test('cópia de texto usa apenas o resultado verificado e não interpreta marcação', async () => {
  await page.evaluate(() => show({ ...textJob, text: textJob.text + '\n<svg onload="void(0)">' }))
  assert.equal(await page.locator('.proof svg').count(), 0)
  const preview = await page.locator('.proof pre').textContent()
  assert.match(preview, /\[SEGREDO_01\]/)
  assert.doesNotMatch(preview, /example.com/)
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Copiar' }).click()
  assert.equal(await page.evaluate(() => copied), preview)
})

test('segredo ignorado ou parcialmente coberto bloqueia a saída e a prévia', async () => {
  for (const partial of [true, false]) {
    await page.evaluate(partial => show({
      ...textJob, text: 'senha=ficticia', ignored: 1,
      ranges: partial ? [{ start: 2, end: 8, type: 'MANUAL' }] : []
    }), partial)
    assert.match(await page.locator('dialog').innerText(), /Exportação bloqueada/)
    assert.equal(await page.locator('.proof').count(), 0)
    assert.equal(await page.locator('#dialogActions button').count(), 1)
    await page.getByRole('button', { name: 'Voltar' }).click()
  }
})

test('fechar durante a geração de PNG não sobrescreve uma nova revisão', async () => {
  await page.evaluate(async () => {
    const pending = show(image)
    document.getElementById('modal').close()
    await show(textJob)
    await pending
  })
  assert.equal(await page.locator('.proof img').count(), 0)
  assert.equal(await page.locator('.proof pre').count(), 1)
  await page.keyboard.press('Escape')
})

test('lote em largura de celular tem alertas, confirmação e apenas a ação coletiva', async () => {
  await page.setViewportSize({ width: 360, height: 760 })
  await page.evaluate(() => show({
    ...image, scanned: false, masks: [], pending: image.masks
  }, true))
  assert.ok(await page.locator('.warn:visible').count() >= 3)
  assert.equal(await page.locator('dialog').evaluate(d => d.scrollWidth <= d.clientWidth), true)
  assert.equal(await page.locator('#dialogActions button').count(), 2)
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Adicionar ao lote' }).click()
  assert.deepEqual(await page.evaluate(() => [saved.extension, saved.blob.type]), ['png', 'image/png'])
})
