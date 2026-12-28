import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { createServer, request } from 'node:http'
import { createAntivirusAPI } from '../local/api.mjs'

// O cliente e o servidor só conversam por loopback. O cabeçalho Host não
// altera o endereço de conexão. Todos os dados e as operações são sintéticos.
const file = Buffer.from([0, 65, 10, 13, 255, 127, 128, 26, 66])
const digest = createHash('sha256').update(file).digest('hex')
const info = {state:'ready', version:'1.5.5', database:'2026-01-01'}
const headers = {'x-redact':'1', 'sec-fetch-site':'same-origin'}
const result = {result:'none', cleanupFailed:false}

async function fixture(t, overrides = {}) {
  const calls = {scans:[], updates:0}
  const server = createServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.closeAllConnections()
    server.close()
  })
  const {port} = server.address()
  const origin = 'http://127.0.0.1:' + port
  const route = createAntivirusAPI({
    origin,
    status: async () => ({...info}),
    scan: async (chunks, options) => {
      if (overrides.stream) return overrides.stream(chunks, options)
      const blocks = []
      for await (const block of chunks) blocks.push(Buffer.from(block))
      const bytes = Buffer.concat(blocks)
      const hash = createHash('sha256').update(bytes).digest('hex')
      calls.scans.push(Buffer.from(bytes))
      try {
        return {hash, ...await (overrides.scan ? overrides.scan(bytes) : result)}
      } finally {
        bytes.fill(0)
      }
    },
    update: async () => {
      calls.updates++
      return overrides.update ? overrides.update() : {result:'updated'}
    }
  })
  server.on('request', (req, res) => route(req, res))

  function send(path, method, fields, body) {
    return new Promise((resolve, reject) => {
      const req = request({hostname:'127.0.0.1', port, method, path, agent:false, headers:fields}, res => {
        let text = ''
        res.setEncoding('utf8')
        res.on('data', chunk => { text += chunk })
        res.on('error', reject)
        res.on('end', () => resolve({code:res.statusCode, headers:res.headers, text}))
      })
      req.on('error', reject)
      req.setTimeout(4000, () => req.destroy(new Error('Tempo excedido na API de teste local.')))
      req.end(body)
    })
  }
  const status = () => send('/local/antivirus', 'GET', headers)
  async function token() {
    const response = await status()
    assert.equal(response.code, 200)
    const {token} = JSON.parse(response.text)
    assert.ok(typeof token === 'string' && token.length > 0)
    return token
  }
  function post(path, token, body = Buffer.alloc(0), extra = {}) {
    const fields = {...headers, origin, 'x-redact-token':token, 'content-length':body.length}
    if (path === '/local/scan') fields['content-type'] = 'application/octet-stream'
    for (const [name, value] of Object.entries(extra)) {
      if (value === null) delete fields[name]
      else fields[name] = value
    }
    return send(path, 'POST', fields, body)
  }
  return {calls, send, status, token, post, origin, port}
}

function refused(response) {
  assert.ok(response.code >= 400 && response.code < 500, 'Recusa esperada, recebido HTTP ' + response.code)
  assert.equal(response.headers['access-control-allow-origin'], undefined)
}

test('API local · disponibilidade sem cache e varredura explícita dos mesmos bytes', async t => {
  let inMemory
  const api = await fixture(t, {scan:async bytes => {
    inMemory = bytes
    return {...result}
  }})
  const status = await api.status()
  assert.equal(status.code, 200)
  assert.match(status.headers['cache-control'] || '', /no-store/)
  const {token, state, version, database} = JSON.parse(status.text)
  assert.deepEqual({state, version, database}, info)
  assert.ok(token)
  assert.deepEqual(api.calls, {scans:[], updates:0})
  const scan = await api.post('/local/scan', token, file)
  assert.equal(scan.code, 200)
  assert.match(scan.headers['cache-control'] || '', /no-store/)
  const report = JSON.parse(scan.text)
  assert.equal(report.hash, digest)
  assert.equal(report.result, 'none')
  assert.ok(!scan.text.includes(token))
  assert.deepEqual(api.calls, {scans:[file], updates:0})
  assert.ok(inMemory.every(byte => byte === 0))
})

test('API local · só a própria origem recebe o token, sem acesso por formulários ou outros sites', async t => {
  const api = await fixture(t)
  for (const fields of [{}, {'x-redact':'1'}, {'sec-fetch-site':'same-origin'},
    {...headers, host:'outra.example.test'}, {...headers, 'sec-fetch-site':'cross-site'}]) {
    const response = await api.send('/local/antivirus', 'GET', fields)
    refused(response)
    assert.doesNotMatch(response.text, /"token"\s*:/)
  }
  for (const path of ['/local/scan', '/local/update']) {
    const body = path === '/local/scan' ? file : Buffer.alloc(0)
    refused(await api.send(path, 'GET', headers))
    for (const fields of [
      {origin:null}, {origin:'null'}, {origin:'https://outra.example.test'},
      {host:'outra.example.test'}, {'sec-fetch-site':'cross-site'},
      {'x-redact':null}, {'x-redact-token':null}, {'x-redact-token':'invalido'}
    ]) refused(await api.post(path, await api.token(), body, fields))
  }
  assert.deepEqual(api.calls, {scans:[], updates:0})
})

test('API local · autorização descartada após o uso, inclusive entre operações de tipos diferentes', async t => {
  const api = await fixture(t)
  const first = await api.token()
  assert.equal((await api.post('/local/scan', first, file)).code, 200)
  refused(await api.post('/local/scan', first, file))
  refused(await api.post('/local/update', first))
  const next = await api.token()
  assert.notEqual(next, first)
  const updated = await api.post('/local/update', next)
  assert.equal(updated.code, 200)
  assert.equal(JSON.parse(updated.text).result, 'updated')
  refused(await api.post('/local/update', next))
  refused(await api.post('/local/scan', next, file))
  const expiring = await api.token()
  const later = Date.now() + 61_000
  const now = t.mock.method(Date, 'now', () => later)
  try {
    refused(await api.post('/local/scan', expiring, file))
  } finally {
    now.mock.restore()
  }
  assert.deepEqual(api.calls, {scans:[file], updates:1})
})

test('API local · recusa tipo ausente ou errado, arquivo vazio, tamanho excessivo e atualização com dados', async t => {
  const api = await fixture(t)
  const empty = Buffer.alloc(0)
  refused(await api.post('/local/scan', await api.token(), file, {'content-type':null}))
  refused(await api.post('/local/scan', await api.token(), file, {'content-type':'text/plain'}))
  refused(await api.post('/local/scan', await api.token(), empty))
  // O cabeçalho excede o limite. O servidor deve recusá-lo antes de receber o corpo.
  refused(await api.post('/local/scan', await api.token(), empty, {'content-length':1024 * 1024 * 1024 + 1}))
  refused(await api.post('/local/update', await api.token(), file))
  assert.deepEqual(api.calls, {scans:[], updates:0})
})

test('API local · só uma operação por vez, inclusive entre análise e atualização', async t => {
  const started = Promise.withResolvers()
  const release = Promise.withResolvers()
  const api = await fixture(t, {scan:async () => {
    started.resolve()
    await release.promise
    return {...result}
  }})
  const first = await api.token()
  const second = await api.token()
  const third = await api.token()
  const current = api.post('/local/scan', first, file)
  try {
    assert.equal(await Promise.race([started.promise, current]), undefined, 'A análise não foi iniciada.')
    assert.equal(JSON.parse((await api.status()).text).state, 'busy')
    assert.equal((await api.post('/local/update', second)).code, 409)
    assert.equal((await api.post('/local/scan', third, file)).code, 409)
    assert.deepEqual(api.calls, {scans:[file], updates:0})
  } finally {
    release.resolve()
    await current
  }
  assert.equal((await current).code, 200)
  assert.equal((await api.post('/local/update', await api.token())).code, 200)
  assert.deepEqual(api.calls, {scans:[file], updates:1})
})

test('API local · falhas do motor não expõem diagnósticos, dados ou tokens e liberam a fila', async t => {
  const fail = async () => { throw Error('detalhe-privado-sintetico') }
  let observed
  const api = await fixture(t, {scan:async bytes => {
    observed = bytes
    return fail()
  }, update:fail})
  for (const path of ['/local/scan', '/local/update']) {
    const token = await api.token()
    const response = await api.post(path, token, path === '/local/scan' ? file : Buffer.alloc(0))
    assert.ok(response.code >= 500 && response.code < 600)
    assert.doesNotMatch(response.text, /detalhe-privado-sintetico|local-api\.test\.mjs/)
    assert.ok(!response.text.includes(token))
    assert.ok(!response.text.includes(digest))
  }
  assert.deepEqual(api.calls, {scans:[file], updates:1})
  assert.ok(observed.every(byte => byte === 0))

  const responses = [{result:'none', cleanupFailed:true}, {result:'valor-interno-sintetico'}, {result:'detection'}]
  const fallback = await fixture(t, {scan:async () => responses.shift()})
  for (const expected of ['incomplete', 'incomplete', 'detection']) {
    const response = await fallback.post('/local/scan', await fallback.token(), file)
    assert.equal(response.code, 200)
    assert.equal(JSON.parse(response.text).result, expected)
    assert.doesNotMatch(response.text, /valor-interno-sintetico/)
  }
})

test('API local · consome o corpo em sequência, limpa os blocos e exige resumo íntegro', async t => {
  const consumed = []
  const api = await fixture(t, {stream: async (parts, {length,signal}) => {
    assert.equal(signal.aborted, false)
    assert.equal(length, file.length)
    for await (const part of parts) consumed.push(part)
    return {result:'none', hash:'texto indevido'}
  }})
  const response = await api.post('/local/scan', await api.token(), file)
  assert.equal(response.code, 200)
  assert.equal(Buffer.concat(consumed).length, file.length)
  assert.ok(consumed.every(block => block.every(b => b === 0)))
  assert.deepEqual(JSON.parse(response.text), {result:'incomplete',cleanupFailed:false})
  const partial = await fixture(t, {stream: async () => ({result:'none',hash:digest})})
  const refused = await partial.post('/local/scan', await partial.token(), file)
  assert.deepEqual(JSON.parse(refused.text), {result:'incomplete',cleanupFailed:false})
})

test('API local · cancela ao desconectar, inclusive com tamanho declarado de 1 GiB', {timeout:8000}, async t => {
  for (const length of [file.length, 1024 * 1024 * 1024]) {
    const started = Promise.withResolvers()
    const cancelled = Promise.withResolvers()
    const api = await fixture(t, {stream: async (parts, options) => {
      const {signal} = options
      signal.addEventListener('abort', () => cancelled.resolve(), {once:true})
      try {
        for await (const part of parts) {
          assert.deepEqual(part,file)
          started.resolve(options.length)
        }
        await cancelled.promise
      } catch {}
      return {result:'incomplete'}
    }})
    const token = await api.token()
    const req = request({
      hostname:'127.0.0.1', port:api.port, method:'POST', path:'/local/scan', agent:false,
      headers:{...headers, origin:api.origin, 'x-redact-token':token,
        'content-type':'application/octet-stream', 'content-length':length}
    })
    req.on('error',()=>{})
    req.end(file)
    try { assert.equal(await started.promise, length) } finally { req.destroy() }
    await cancelled.promise
  }
})
