import {after, before, test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {launch, url} from './browser.mjs'
import {assets} from '../resources.mjs'

let browser
before(async () => { browser = await launch() })
after(async () => { await browser?.close() })

const sample = {name:'arquivo-ficticio-715.txt', mimeType:'text/plain', buffer:Buffer.from('Texto fictício 715\r\n')}
const second = {name:'outro-ficticio-902.txt', mimeType:'text/plain', buffer:Buffer.from('Segundo arquivo fictício 902')}
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const origin = new URL(url).origin
const resources = new Set(['/', ...assets.map(name => '/' + name)])

// Somente a aplicação estática pode chegar ao servidor de loopback, durante
// o carregamento inicial. Até os pedidos de atualização são simulados aqui.
async function editor(t, mobile = false) {
  const context = await browser.newContext({
    viewport:mobile ? {width:390, height:844} : {width:1440, height:900},
    isMobile:mobile, hasTouch:mobile, locale:'pt-BR', reducedMotion:'reduce',
    serviceWorkers:'block', acceptDownloads:false
  })
  const unexpected = []
  const api = {
    calls:[], scans:[], state:'ready', result:'none', wrongHash:false, unavailable:false,
    hold:null, cleanupFailed:false
  }
  const tokens = new Set()
  let loaded = false
  t.after(async () => {
    await context.close()
    assert.deepEqual(unexpected, [], 'Requisição, conteúdo, credencial ou interação inesperada')
  })
  await context.route('**/*', async route => {
    const req = route.request()
    const target = new URL(req.url())
    const {pathname} = target
    function deny(reason) {
      unexpected.push(reason)
      return route.abort()
    }
    if (target.origin !== origin || target.search) return deny('destino ou parâmetros inesperados')
    if (!loaded && req.method() === 'GET' && resources.has(pathname)) return route.continue()
    const fields = await req.allHeaders()
    const body = req.postDataBuffer() ?? Buffer.alloc(0)
    if (fields['x-redact'] !== '1' || fields.authorization || fields.cookie || fields['content-disposition'] ||
        ['ficticio-',sha(sample.buffer),sha(second.buffer)].some(marker => JSON.stringify(fields).includes(marker))) {
      return deny('cabeçalhos inesperados')
    }
    api.calls.push(pathname)
    if (pathname === '/local/antivirus' && req.method() === 'GET' && !body.length) {
      if (api.unavailable) return route.abort('internetdisconnected')
      const token = sha(String(api.calls.length))
      tokens.add(token)
      const state = api.state
      return route.fulfill({json:{
        token, state, version:state === 'missing' ? null : '1.5.5',
        serial:['missing','empty'].includes(state) ? null : 40001,
        database:['missing','empty'].includes(state) ? null : new Date().toISOString()
      }})
    }
    if (req.method() !== 'POST' || fields.origin !== origin || !tokens.delete(fields['x-redact-token'])) return deny('autorização inválida')
    if (pathname === '/local/update' && !body.length) {
      api.state = 'ready'
      return route.fulfill({json:{result:'updated'}})
    }
    if (pathname !== '/local/scan' || fields['content-type'] !== 'application/octet-stream') return deny('rota ou tipo inesperado')
    api.scans.push(body)
    const hash = api.wrongHash ? sha('referência diferente') : sha(body)
    const result = api.result
    if (api.hold) await api.hold.promise
    await route.fulfill({json:{result, hash, cleanupFailed:api.cleanupFailed}})
  })
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  page.on('pageerror', error => unexpected.push(error.name))
  for (const event of ['websocket','popup','download']) page.on(event, () => unexpected.push(event))
  await page.goto(url + '#downloads')
  await page.locator('#pickDownload').waitFor()
  await page.evaluate(() => document.fonts.ready.then(() => true))
  loaded = true
  await context.setOffline(true)
  return {page, api}
}

async function select(page, data = sample) {
  await page.locator('#candidate').setInputFiles(data)
  await page.locator('#digest').filter({hasText:sha(data.buffer)}).waitFor()
  await page.locator('#runClam').waitFor()
}

async function result(page, pattern) {
  await page.locator('#clamResult').filter({hasText:pattern}).waitFor()
  assert.ok(await page.locator('#downloads').evaluate(el => el.scrollWidth <= el.clientWidth))
}

test('ClamAV no navegador · seleção local, envio por teclado e alertas de nome preservados', async t => {
  const {page, api} = await editor(t)
  await select(page, {...sample, name:'arquivo-ficticio-715.pdf.js'})
  assert.deepEqual(api.calls, [])
  assert.match(await page.innerText('#clamNotice'), /temporária/i)
  assert.match(await page.innerText('#alerts'), /Extensão dupla/)
  await page.locator('#runClam').press('Enter')
  await result(page, /Nenhuma ameaça detectada/i)
  assert.match(await page.innerText('#clamResult'), /não garante segurança/i)
  assert.deepEqual(api.calls, ['/local/antivirus','/local/scan'])
  assert.deepEqual(api.scans, [sample.buffer])
  assert.equal(await page.innerText('#verdict'), 'Não abra agora')
  assert.match(await page.innerText('#alerts'), /Extensão dupla/)
  await page.click('#technical > summary')
  assert.match(await page.innerText('#omitted'), /Alcance do antivírus/)
  assert.doesNotMatch(await page.innerText('#omitted'), /Sem varredura antivírus/)
  await page.locator('#forgetResult').click()
  assert.doesNotMatch(await page.textContent('#clamResult'), /Nenhuma ameaça detectada/i)
  assert.deepEqual(await page.evaluate(async () =>
    [localStorage.length, sessionStorage.length, (await indexedDB.databases()).length, (await caches.keys()).length]
  ), [0,0,0,0])
})

test('ClamAV no navegador · um alerta simulado altera o veredito no celular', async t => {
  const {page, api} = await editor(t, true)
  api.result = 'detection'
  await select(page)
  assert.equal(await page.innerText('#verdict'), 'Resultado inconclusivo')
  await page.locator('#runClam').tap()
  await result(page, /Ameaça detectada/i)
  assert.match(await page.innerText('#clamResult'), /falso positivo/i)
  assert.equal(await page.innerText('#verdict'), 'Não abra agora')
  assert.deepEqual(api.scans, [sample.buffer])
  await page.locator('#byLink').tap()
  assert.ok(await page.locator('#runClam').isHidden())
  assert.doesNotMatch(await page.textContent('#clamResult'), /Ameaça detectada/i)
  await page.fill('#candidateLink','https://destino.example.test/documento')
  await page.tap('#checkLink')
  assert.equal(await page.innerText('#verdict'),'Confirme o endereço antes de entrar')
  assert.doesNotMatch(await page.innerText('#downloadReport'),/ClamAV|YARA-X|antivírus/i)
})

test('ClamAV no navegador · alteração, hash divergente, resíduos e indisponibilidade ficam inconclusivos', async t => {
  const {page, api} = await editor(t)
  await select(page)
  // Reproduz uma alteração entre a primeira leitura e o clique, sem escrever no disco.
  await page.evaluate(() => {
    const read = File.prototype.arrayBuffer
    File.prototype.arrayBuffer = async function () {
      File.prototype.arrayBuffer = read
      return new Uint8Array([0,1,2,3,4,5]).buffer
    }
  })
  await page.locator('#runClam').click()
  await result(page, /inconclusiva/i)
  assert.match(await page.innerText('#clamResult'), /não correspondem/i)
  assert.deepEqual(api.calls, ['/local/antivirus'])
  api.wrongHash = true
  await page.locator('#runClam').click()
  await result(page, /inconclusiva/i)
  assert.doesNotMatch(await page.innerText('#clamResult'), /Nenhuma ameaça detectada/i)
  assert.deepEqual(api.scans, [sample.buffer])
  api.wrongHash = false
  api.cleanupFailed = true
  await page.locator('#runClam').click()
  await result(page, /resíduos temporários/i)
  assert.match(await page.innerText('#clamResult'), /inconclusiva/i)
  await select(page, second)
  api.unavailable = true
  await page.locator('#runClam').click()
  await result(page, /inconclusiva/i)
  assert.match(await page.innerText('#clamResult'), /auxiliar local/i)
  assert.deepEqual(api.scans, [sample.buffer, sample.buffer])
  assert.equal(api.calls.at(-1), '/local/antivirus')
})

test('ClamAV no navegador · base indisponível ou operação em curso impedem o envio de dados', async t => {
  const {page, api} = await editor(t)
  for (const state of ['empty','stale','missing','busy']) {
    api.state = state
    await select(page)
    await page.locator('#runClam').click()
    await result(page, /inconclusiva/i)
    await page.locator('#forgetResult').click()
  }
  assert.deepEqual(api.calls, Array(4).fill('/local/antivirus'))
  assert.deepEqual(api.scans, [])
})

test('ClamAV no navegador · configurações consultam o estado e só atualizam após ação, sem arquivo', async t => {
  const {page, api} = await editor(t, true)
  api.state = 'stale'
  await select(page)
  assert.deepEqual(api.calls, [])
  await page.locator('#clamSettings summary').tap()
  await page.locator('#updateClam').waitFor()
  assert.deepEqual(api.calls, ['/local/antivirus'])
  assert.match(await page.innerText('#clamStatus'), /fora do prazo/i)
  assert.match(await page.innerText('#updateNotice'), /internet/i)
  const updated = page.waitForResponse(url + 'local/update')
  await page.locator('#updateClam').tap()
  await updated
  await page.locator('#clamStatus').filter({hasText:/Atualização concluída/i}).waitFor()
  assert.match(await page.innerText('#clamStatus'), /1\.5\.5.*40001/)
  assert.deepEqual(api.calls.filter(path => path !== '/local/antivirus'), ['/local/update'])
  assert.deepEqual(api.scans, [])
  assert.equal(await page.innerText('#digest'), sha(sample.buffer))
})

test('ClamAV no navegador · uma resposta tardia não é aplicada a outro arquivo', async t => {
  const {page, api} = await editor(t)
  api.hold = Promise.withResolvers()
  api.result = 'detection'
  await select(page)
  const sent = page.waitForRequest(url + 'local/scan')
  try {
    await page.locator('#runClam').click()
    await sent
    await select(page, second)
  } finally {
    api.hold.resolve()
    api.hold = null
  }
  api.result = 'none'
  await page.locator('#runClam').click()
  await result(page, /Nenhuma ameaça detectada/i)
  assert.deepEqual(api.scans, [sample.buffer, second.buffer])
  assert.equal(await page.innerText('#digest'), sha(second.buffer))
  assert.notEqual(await page.innerText('#verdict'), 'Não abra agora')
})

test('ClamAV no navegador · cancelar descarta a resposta e permite nova tentativa', async t => {
  const {page, api} = await editor(t)
  api.hold = Promise.withResolvers()
  api.result = 'detection'
  await select(page)
  const sent = page.waitForRequest(url + 'local/scan')
  try {
    await page.locator('#runClam').click()
    await sent
    await page.locator('#cancelClam').press('Enter')
    await result(page, /Varredura cancelada/)
    assert.ok(await page.locator('#cancelClam').isHidden())
    assert.ok(await page.locator('#runClam').isEnabled())
  } finally {
    api.hold.resolve()
    api.hold = null
  }
  api.result = 'none'
  await page.locator('#runClam').click()
  await result(page, /Nenhuma ameaça detectada/i)
  assert.deepEqual(api.scans, [sample.buffer, sample.buffer])
  const old=(await page.innerText('#scopeLimit')).includes('mais de 30 dias')
  assert.equal(await page.innerText('#verdict'),old?'Resultado inconclusivo':'Sem alertas nesta análise')
})
