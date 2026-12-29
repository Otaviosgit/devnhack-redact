import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {inflateSync,deflateSync} from 'node:zlib'
import {launch} from './browser.mjs'
import {png,photoPNG,tiff,tinyJPEG} from './photo-fixture.mjs'
import {block} from '../public/core/png.js'

const local = path => readFileSync(new URL('../public/' + path, import.meta.url), 'utf8')
const names = ['core/privacy.js','core/text.js','core/still-privacy.js','core/document-privacy.js','core/media-privacy.js','core/text-residue.js','core/svg-privacy.js','core/pixel-review.js', 'core/image-fields.js','ui/field-picker.js', 'core/image-input.js', 'core/png.js', 'core/photo.js', 'core/image.js', 'ui/photo-review.js', 'ui/compare.js']
const file = (buffer, suffix = 'png') => ({ name: 'NomePrivado.' + suffix, mimeType: 'application/octet-stream', buffer })
const focused = page => page.evaluate(() => document.activeElement.id)

async function setup(t) {
  const browser = await launch()
  const page = await browser.newPage({
    viewport:{width:320,height:568}, reducedMotion:'reduce', serviceWorkers:'block'
  })
  const unexpected = []
  t.after(async () => {
    await browser.close()
    assert.deepEqual(unexpected, [])
  })
  page.setDefaultTimeout(5000)
  page.on('pageerror', e => unexpected.push(e.message))
  await page.context().setOffline(true)
  let locked = false
  await page.route('**/*', route => {
    const request = new URL(route.request().url())
    const path = request.pathname.slice(1)
    if (!locked && request.origin === 'http://127.0.0.1') {
      if (!path) {
        const modal = local('index.html').match(/<dialog id="modal"[\s\S]*?<\/dialog>/)[0]
        return route.fulfill({ contentType:'text/html', body:'<!doctype html><html lang="pt-BR"><meta charset="utf-8"><body><button id="compareCopies">Conferir a cópia</button><textarea>Edição preservada</textarea>' + modal })
      }
      if (names.includes(path)) return route.fulfill({ contentType:'text/javascript', body:local(path) })
    }
    unexpected.push(path)
    return route.abort()
  })
  await page.goto('http://127.0.0.1/')
  for (const name of ['style.css','photo.css']) await page.addStyleTag({ content:local(name) })
  await page.evaluate(async () => {
    const {compareCopies} = await import('./ui/compare.js')
    window.image = await import('./core/image.js')
    const get = id => document.getElementById(id)
    const dialog = get('modal')
    get('close').onclick = () => dialog.close()
    get('compareCopies').onclick = () => compareCopies((title,{wide}) => {
      const body = get('dialogBody'), actions = get('dialogActions')
      body.replaceChildren()
      actions.replaceChildren()
      get('modalTitle').textContent = title
      dialog.classList.toggle('wide',wide)
      if (!dialog.open) dialog.showModal()
      return {body,actions}
    })
  })
  locked = true
  await page.focus('#compareCopies')
  await page.keyboard.press('Enter')
  assert.equal(await focused(page), 'pickOriginal')
  return page
}

async function compare(page, original, copy, kind) {
  await page.setInputFiles('#compareOriginal', original)
  assert.equal(await focused(page), 'pickCopy')
  await page.setInputFiles('#compareCopy', copy)
  assert.equal(await focused(page), 'compareRun')
  await page.keyboard.press('Enter')
  await page.waitForSelector('#compareStatus[data-kind=' + kind + ']')
  assert.equal(await focused(page), 'compareStatus')
  const text = await page.innerText('#dialogBody')
  assert.doesNotMatch(text,/NomePrivado|Fictici|2024|13:14|-03:00|protegida\.png/)
  assert.equal(await page.locator('#comparePanel :is(a,img,iframe)').count(),0)
  assert.ok(await page.evaluate(() => {
    const dialog = document.getElementById('modal')
    return dialog.scrollWidth <= dialog.clientWidth + 1 && dialog.getBoundingClientRect().width <= innerWidth &&
      [...dialog.querySelectorAll('input')].every(i => !i.value)
  }))
  return text
}

test('Reabre um PNG exportado, confirma GPS retirado, preserva o editor e o foco a 320 px', async t => {
  const page = await setup(t)
  const copy = Buffer.from(await page.evaluate(async original => {
    const {canvas} = await window.image.openImage(new Blob([Uint8Array.from(original)]))
    const {blob} = await window.image.exportImage(canvas,{})
    return [...new Uint8Array(await blob.arrayBuffer())]
  }, [...photoPNG()]))
  // Confere tamanho e linhas do IDAT fora dos leitores do produto.
  assert.equal(copy.readUInt32BE(16),4)
  assert.equal(copy.readUInt32BE(20),7)
  assert.equal(copy.toString('ascii',37,41),'IDAT')
  assert.equal(inflateSync(copy.subarray(41,41 + copy.readUInt32BE(33))).length,7 * (1 + 3 * 4))
  const text = await compare(page,file(photoPNG()),file(copy),'checked')
  assert.match(text,/Localização GPS\s+Lido\s+Retirado/)
  assert.match(text,/cópia selecionada/)
  assert.match(text,/não prova que os arquivos mostram a mesma foto/)
  assert.equal(await page.locator('[data-state=removed]').count(),9)
  await page.keyboard.press('Escape')
  await page.waitForSelector('#comparePanel',{state:'detached'})
  assert.equal(await focused(page),'compareCopies')
  assert.equal(await page.inputValue('textarea'),'Edição preservada')
  await page.keyboard.press('Enter')
  assert.equal(await page.innerText('#compareReport'),'')
  assert.ok(await page.isDisabled('#compareRun'))
})

test('Aceita original JPEG e WebP, com limites explícitos para leitura parcial e dados remanescentes', async t => {
  const page = await setup(t)
  const webp = Buffer.from(await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 3
    canvas.height = 5
    const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/webp'))
    return [...new Uint8Array(await blob.arrayBuffer())]
  }))
  for (const [buffer,suffix,format] of [[tinyJPEG(),'jpg','JPEG'],[webp,'webp','WebP']]) {
    const text = await compare(page,file(buffer,suffix),file(png()),'checked')
    assert.match(text,new RegExp('Tipo lido\\s+' + format))
  }
  const longText = png(block('tEXt',Buffer.from('Author\0'+'X'.repeat(600))))
  assert.match(await compare(page,file(longText),file(png()),'warning'),/parcial/)
  const partial = png(block('eXIf',tiff()),block('zTXt',Buffer.from('Teste\0')))
  assert.match(await compare(page,file(partial),file(png()),'warning'),/Nenhuma remoção foi confirmada/)
  assert.equal(await page.locator('[data-state=removed]').count(),0)
  const retained = png(block('tEXt',Buffer.from('Author\0AutorFicticio')))
  const text = await compare(page,file(photoPNG()),file(retained),'warning')
  assert.match(text,/Autoria ou direitos\s+Lido\s+Lido/)
  assert.equal(await page.locator('[data-state=removed]').count(),0)
})

test('Bloqueia cópia com CRC, compressão, filtros, dimensões, extensão ou perfil incorretos', async t => {
  const page = await setup(t)
  const raw = png()
  const invalid = Buffer.from(raw)
  invalid[48] ^= 1
  const idat = data => Buffer.concat([raw.subarray(0,33), block('IDAT',data), raw.subarray(-12)])
  const header = Buffer.from(raw.subarray(16,29))
  header.writeUInt32BE(8193)
  const large = Buffer.concat([raw.subarray(0,8),block('IHDR',header),raw.subarray(33)])
  const filter = Buffer.alloc(4 * 22)
  filter[0] = 1
  for (const candidate of [file(invalid),file(large),file(idat(Buffer.of(0))),file(idat(deflateSync(filter))),
      file(idat(deflateSync(Buffer.alloc(99)))),file(raw,'jpg'),file(raw.subarray(0,-1)),file(tinyJPEG(),'jpg')]) {
    await compare(page,file(photoPNG()),candidate,'warning')
    assert.equal(await page.locator('[data-state=removed]').count(),0)
  }
  await page.setInputFiles('#compareOriginal',file(Buffer.alloc(0)))
  assert.match(await page.innerText('#compareStatus'),/40 MiB/)
  await page.evaluate(() => {
    const transfer = new DataTransfer()
    transfer.items.add(new File([new Uint8Array(40*1024*1024+1)], 'NomePrivado.png'))
    const input = document.getElementById('compareCopy')
    input.files = transfer.files
    input.dispatchEvent(new Event('change'))
  })
  assert.match(await page.innerText('#compareStatus'),/40 MiB/)
  assert.ok(await page.isDisabled('#compareRun'))
})

test('Cancelar, fechar ou substituir o diálogo descarta uma leitura atrasada', async t => {
  const page = await setup(t)
  for (const action of ['cancelar','fechar','substituir']) {
    await page.setInputFiles('#compareOriginal',file(photoPNG()))
    await page.setInputFiles('#compareCopy',file(png()))
    await page.evaluate(() => {
      const read = Blob.prototype.arrayBuffer
      Blob.prototype.arrayBuffer = function () {
        Blob.prototype.arrayBuffer = read
        return new Promise(resolve => { window.release = () => resolve(read.call(this)) })
      }
    })
    await page.keyboard.press('Enter')
    await page.waitForFunction(() => !!window.release)
    assert.equal(await focused(page),'compareCancel')
    if (action === 'cancelar') {
      await page.keyboard.press('Enter')
      assert.match(await page.innerText('#compareStatus'),/cancelada/)
    } else if (action === 'fechar') {
      await page.keyboard.press('Escape')
      await page.waitForSelector('#comparePanel',{state:'detached'})
      await page.keyboard.press('Enter')
    } else {
      await page.evaluate(() => document.getElementById('compareCopies').click())
    }
    await page.evaluate(async () => {
      window.release()
      delete window.release
      await new Promise(requestAnimationFrame)
    })
    assert.equal(await focused(page),'pickOriginal')
    assert.equal(await page.innerText('#compareReport'),'')
    assert.ok(await page.isDisabled('#compareRun'))
  }
  await compare(page,file(photoPNG()),file(png()),'checked')
})

test('Compara um vetor simples remontando a cópia, distingue alteração nos pixels descritos', async t => {
  const page=await setup(t)
  const root='<svg xmlns="http://www.w3.org/2000/svg" width="30" height="40">'
  const shape='<rect width="10" height="20"/>'
  const original=file(Buffer.from(root+'<title>Nota sob revisão</title>'+shape+'</svg>'),'svg')
  const valid=file(Buffer.from([root,shape,'</svg>'].join('\n')),'svg')
  const different=file(Buffer.from([root,shape.replace('10','11'),'</svg>'].join('\n')),'svg')
  assert.match(await compare(page,original,valid,'checked'),/byte a byte/)
  assert.match(await compare(page,original,different,'warning'),/diverge/)
})
