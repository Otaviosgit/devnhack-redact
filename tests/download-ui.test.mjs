import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { launch, url } from './browser.mjs'

let browser
before(async () => { browser = await launch() })
after(async () => { await browser?.close() })

// Permite somente a carga inicial em loopback. Mantém a interceptação mesmo
// offline para denunciar tentativas de rede, inclusive para a própria origem.
async function editor(t, mobile = false, startDownloads = false) {
  const context = await browser.newContext({
    viewport: mobile ? {width: 390, height: 844} : {width: 1440, height: 900},
    isMobile: mobile, hasTouch: mobile, reducedMotion: 'reduce', locale: 'pt-BR',
    serviceWorkers: 'block', acceptDownloads: false
  })
  const unexpected = []
  let loaded = false
  t.after(async () => {
    await context.close()
    assert.deepEqual(unexpected, [], 'A triagem tentou abrir, baixar, acessar a rede ou gerou erro')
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
  page.setDefaultTimeout(30000)
  page.on('pageerror', error => unexpected.push(error.name))
  page.on('popup', () => unexpected.push('popup'))
  page.on('download', () => unexpected.push('download'))
  page.on('websocket', () => unexpected.push('websocket'))
  await page.goto(startDownloads ? url+'#downloads' : url)
  await page.locator(startDownloads ? '#pickDownload' : '#sheet').waitFor()
  await page.evaluate(() => document.fonts.ready.then(() => true))
  await page.evaluate(() => {
    document.addEventListener('securitypolicyviolation', () => {
      throw new Error('Tentativa bloqueada pela política de conteúdo')
    })
  })
  loaded = true
  await context.setOffline(true)
  return page
}

// Inclui atributos, textos ocultos e campos de formulário. Os marcadores são
// fictícios e o teste não imprime o DOM, o link nem o conteúdo do arquivo.
async function absent(page, ...markers) {
  const found = await page.evaluate(values => {
    const fields = [...document.querySelectorAll('input, textarea')].map(el => el.value)
    const contents = [document.documentElement.outerHTML, ...fields].join('\n')
    return values.some(value => contents.includes(value))
  }, markers)
  assert.equal(found, false, 'Um dado privado permaneceu no DOM')
  assert.equal(page.url(), url)
  assert.deepEqual(await page.evaluate(async () => [
    localStorage.length, sessionStorage.length, (await indexedDB.databases()).length, (await caches.keys()).length
  ]), [0, 0, 0, 0])
}

async function report(page, verdict) {
  await page.locator('#downloadReport').waitFor()
  assert.equal(await page.locator('#verdict').innerText(), verdict)
  assert.equal(await page.locator('#downloadReport a, #downloadReport iframe, #downloadReport object').count(), 0)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  assert.ok(await page.locator('#downloads').evaluate(el => el.scrollWidth <= el.clientWidth))
}

const tab = (page, mode) => page.locator('[data-mode="' + mode + '"]')
const sample = {name:'arquivo-privado-845.txt', mimeType:'text/plain', buffer:Buffer.from('Amostra sintética 6531\r\n')}
const sha = value => createHash('sha256').update(value).digest('hex')
const digest = sha(sample.buffer)
const another = sha('outro exemplo')
const list = {name:'lista-privada-722.txt', mimeType:'text/plain', buffer:Buffer.from(digest + '\n' + another)}

test('Downloads por teclado preserva a edição de texto e a imagem após o exemplo de extensão dupla', async t => {
  const page = await editor(t)
  await tab(page, 'text').press('Enter')
  const original = 'Teste local com contato@exemplo.test'
  await page.locator('#original').fill(original)
  const result = await page.locator('#result').textContent()
  assert.match(result, /\[EMAIL_01\]/)
  await tab(page, 'downloads').press('Enter')
  assert.equal(await tab(page, 'downloads').getAttribute('aria-pressed'), 'true')
  assert.ok(await page.locator('#desk').isHidden())
  assert.ok(await page.locator('#verify').isHidden())
  await page.locator('#downloadDemo').press('Enter')
  await report(page, 'Não abra agora')
  assert.match(await page.locator('#alerts').innerText(), /Extensão dupla/)
  await page.locator('#forgetResult').press('Enter')
  await page.locator('#pickDownload').waitFor()
  assert.ok(await page.locator('#downloadReport').isHidden())
  assert.equal(await page.locator('#alerts').textContent(), '')
  await tab(page, 'image').press('Enter')
  await page.locator('#sheet').waitFor()
  assert.ok(await page.locator('#downloads').isHidden())
  await tab(page, 'text').press('Enter')
  assert.equal(await page.locator('#original').inputValue(), original)
  assert.equal(await page.locator('#result').textContent(), result)
})

test('SHA-256 independente, comparação e remoção inclusive em campos ocultos, sem rede', async t => {
  const page = await editor(t)
  await tab(page, 'downloads').click()
  const choosing = page.waitForEvent('filechooser')
  await page.locator('#pickDownload').click()
  const chooser = await choosing
  assert.equal(await chooser.element().getAttribute('id'), 'candidate')
  assert.equal(chooser.isMultiple(), true, 'Verificação permite também a escolha em lote')
  await chooser.setFiles(sample)
  await report(page, 'Resultado inconclusivo')
  assert.equal(await page.locator('#digest').innerText(), digest)
  assert.ok(await page.locator('#checked').isHidden())
  await page.locator('#technical > summary').press('Enter')
  assert.ok(await page.locator('#checked').isVisible())
  assert.match(await page.locator('#checked').innerText(), /SHA-256/)
  assert.match(await page.locator('#omitted').innerText(), /Sem varredura antivírus/)
  await absent(page, sample.name, 'Amostra sintética')
  for (const [value, message, verdict] of [
    [digest.slice(1), /64 caracteres/, 'Resultado inconclusivo'],
    [digest.toUpperCase(), /Coincide/, 'Resultado inconclusivo'],
    [another, /Diferente/, 'Não abra agora']
  ]) {
    await page.locator('#expectedHash').fill(value)
    await page.locator('#compareHash').click()
    assert.match(await page.locator('#match').innerText(), message)
    await report(page, verdict)
  }
  await page.locator('#forgetResult').click()
  await page.locator('#pickDownload').waitFor()
  assert.ok(await page.locator('#hashPanel').isHidden())
  assert.equal(await page.locator('#match').textContent(), '')
  await absent(page, digest, another, sample.name)
})

test('Cancelar uma leitura iniciada por arraste impede que o resultado atrasado substitua o seguinte', async t => {
  const page = await editor(t)
  await tab(page, 'downloads').click()
  // Atrasa apenas a leitura do arquivo fictício, sem temporizadores nem arquivos em disco.
  await page.evaluate(() => {
    const transfer = new DataTransfer()
    transfer.items.add(new File(['texto de demonstração'], 'anterior-142.pdf.js'))
    const read = File.prototype.arrayBuffer
    File.prototype.arrayBuffer = function () {
      File.prototype.arrayBuffer = read
      return new Promise(resolve => { window.finishRead = async () => resolve(await read.call(this)) })
    }
    window.dispatchEvent(new DragEvent('drop', {dataTransfer:transfer, cancelable:true}))
  })
  await page.waitForFunction(() => typeof window.finishRead === 'function')
  await page.locator('#cancelDownload').click()
  await page.locator('#pickDownload').waitFor()
  await page.locator('#candidate').setInputFiles(sample)
  await report(page, 'Resultado inconclusivo')
  await page.evaluate(() => window.finishRead())
  assert.equal(await page.locator('#digest').innerText(), digest)
  await report(page, 'Resultado inconclusivo')
  await absent(page, 'anterior-142', 'texto de demonstração', sha('texto de demonstração'))
})

test('Lista local no celular identifica os bytes, pode ser descartada e sai junto com a sessão', async t => {
  const page = await editor(t, true)
  await tab(page, 'downloads').tap()
  await page.locator('#listDetails summary').tap()
  const load = async () => {
    await page.locator('#indicators').setInputFiles(list)
    await page.locator('#listStatus').filter({hasText:'2 hashes na lista local'}).waitFor()
    await absent(page, list.name, another)
    await page.locator('#candidate').setInputFiles(sample)
    await report(page, 'Não abra agora')
    assert.match(await page.locator('#alerts').innerText(), /lista/i)
  }
  await load()
  await page.locator('#clearList').tap()
  assert.ok(await page.locator('#clearList').isHidden())
  await report(page, 'Resultado inconclusivo')
  await page.locator('#forgetResult').tap()
  await load()
  await page.locator('#clearDownloads').tap()
  await page.locator('#dialogActions').getByRole('button', {name:'Cancelar', exact:true}).tap()
  await report(page, 'Não abra agora')
  await page.locator('#clearDownloads').tap()
  await page.locator('#dialogActions').getByRole('button', {name:'Limpar sessão', exact:true}).tap()
  await page.locator('#blank').waitFor()
  await absent(page, sample.name, digest, list.name, another)
  await tab(page, 'downloads').tap()
  await page.locator('#pickDownload').waitFor()
  await page.locator('#candidate').setInputFiles(sample)
  await report(page, 'Resultado inconclusivo')
})

test('Link no celular mostra o destino sem navegar, exibir partes privadas ou manter a URL original', async t => {
  const page = await editor(t, true)
  await tab(page, 'downloads').tap()
  await page.locator('#byLink').tap()
  assert.equal(await page.locator('#byLink').getAttribute('aria-pressed'), 'true')
  const host = 'destino.example.test'
  const hidden = ['isca-414', 'senha-422', 'caminho-823', 'amostra-613', 'fragmento-175']
  await page.locator('#candidateLink').fill('https://isca-414:senha-422@' + host + '/caminho-823?token=amostra-613#fragmento-175')
  await page.locator('#checkLink').tap()
  await report(page, 'Não abra agora')
  assert.ok((await page.locator('#reportTop').innerText()).includes(host))
  assert.ok(await page.locator('#hashPanel').isHidden())
  await absent(page, ...hidden)
  await page.locator('#forgetResult').tap()
  await page.locator('#candidateLink').waitFor()
  await absent(page, ...hidden, host)
  await page.locator('#candidateLink').fill('http://example.test/')
  await page.locator('#checkLink').tap()
  await report(page, 'Confirme o endereço antes de entrar')
  assert.match(await page.locator('#alerts').innerText(), /Conexão HTTP/)
  await page.locator('#byFile').tap()
  await page.locator('#pickDownload').waitFor()
  assert.equal(await page.locator('#candidateLink').inputValue(), '')
})

test('Atalho Downloads, atualização de lista e cópia explícita sem área de transferência real',async t=>{
  const page=await editor(t,false,true)
  await page.locator('#pickDownload').waitFor()
  await page.evaluate(()=>{
    window.copies=[]
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copies.push(text)}}})
  })
  await page.locator('#candidate').setInputFiles(sample)
  await report(page,'Resultado inconclusivo')
  assert.deepEqual(await page.evaluate(()=>window.copies),[])
  await page.locator('#copyDigest').click()
  assert.deepEqual(await page.evaluate(()=>window.copies),[digest])
  await page.locator('#indicators').setInputFiles(list)
  await page.waitForFunction(()=>document.getElementById('verdict').textContent==='Não abra agora')
  assert.match(await page.innerText('#listStatus'),/presente/)
  await page.locator('#candidate').setInputFiles({...sample,buffer:Buffer.from('outro arquivo')})
  await page.waitForFunction(()=>document.getElementById('listStatus').textContent.includes('Sem correspondência'))
  await report(page,'Resultado inconclusivo')
  await page.locator('#indicators').setInputFiles({...list,buffer:Buffer.from(digest+'\nlinha inválida')})
  await page.waitForFunction(()=>document.getElementById('listStatus').textContent.includes('inválida'))
  await page.locator('#candidate').setInputFiles(sample)
  await report(page,'Resultado inconclusivo')
  assert.doesNotMatch(await page.innerText('#checked'),/lista local/)
  await page.locator('#byLink').click()
  await page.locator('#candidateLink').fill('https://sem-eco.test/'.padEnd(4097,'a'))
  await page.locator('#checkLink').click()
  assert.match(await page.innerText('#inspectStatus'),/4.096/)
  assert.ok(await page.locator('#downloadReport').isHidden())
  await tab(page,'image').click()
  assert.equal(await page.locator('#candidateLink').inputValue(),'')
})
