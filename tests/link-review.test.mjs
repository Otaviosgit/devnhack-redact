import assert from 'node:assert/strict'
import test from 'node:test'
import { inspectLink } from '../public/core/link-review.js'

const alerts = input => inspectLink(input).findings.filter(a => a.level !== 'limit').map(a => a.title)
const site = 'https://example.test/'

test('Link HTTPS simples preserva o host normalizado e declara limites, sem atestar segurança', () => {
  const report = inspectLink('  HTTPS://WWW.EXAMPLE.TEST:443/guia.pdf?v=123  ')
  assert.deepEqual(Object.keys(report).sort(), ['findings','host','port','protocol'])
  assert.equal(report.host, 'www.example.test')
  assert.equal(report.protocol, 'https')
  assert.equal(report.port, '')
  assert.deepEqual(report.findings.map(a => a.level), ['limit'])
  assert.match(report.findings[0].detail, /vírus.*desconhecidos/)
  assert.deepEqual(alerts(site + 'pasta@exemplo/figura.png?contato=nome@example.test'), [])
})

test('Relatório não inclui credenciais, caminho, dados de consulta ou de fragmento', () => {
  const report = inspectLink('https://disfarce.example.test:segredo@real.example.test/pasta-ficticia/<img>?token=amostra#senha=ficticia')
  assert.equal(report.host, 'real.example.test')
  assert.equal(report.findings[0].level, 'danger')
  assert.match(report.findings[0].title, /@/)
  assert.match(JSON.stringify(report), /token de acesso/)
  assert.doesNotMatch(JSON.stringify(report), /disfarce|segredo|pasta-ficticia|img|amostra|senha|ficticia|[<>]/)
  for (const finding of report.findings) {
    assert.match(finding.code,/^[a-z]+\.[a-z.]+$/i)
    assert.deepEqual(Object.keys(finding).sort(), ['code','detail','level','scope','title'])
    assert.ok(['open','both','share'].includes(finding.scope))
    assert.doesNotMatch(JSON.stringify(finding), /real\.example\.test/)
  }
  assert.equal(alerts('https://@example.test/').length, 1)
})

test('Protocolos, portas, IPv4 e IPv6 reservados para documentação', () => {
  const report = inspectLink('http://192.0.2.17:8080/download')
  assert.equal(report.protocol, 'http')
  assert.equal(report.host, '192.0.2.17')
  assert.equal(report.port, '8080')
  assert.deepEqual(report.findings.map(a => a.level), ['warning','warning','warning','limit'])
  assert.deepEqual(alerts('http://example.test:80/'), ['Conexão HTTP'])
  assert.deepEqual(alerts('https://[2001:db8::1]/'), ['Endereço IP direto'])
  assert.equal(inspectLink('https://[2001:db8::1]/').host, '[2001:db8::1]')
})

test('IDN, controles, direção de escrita e barras ambíguas recebem alertas', () => {
  const idn = inspectLink('https://café.example.test/')
  assert.equal(idn.host, 'xn--caf-dma.example.test')
  assert.deepEqual(alerts('https://' + idn.host), ['Domínio internacionalizado'])
  assert.deepEqual(alerts('https://caf%C3%A9.example.test/'), ['Domínio internacionalizado'])
  for (const s of ['fatura\u202e.png','a\u200bb','%E2%80%8B','%09','%0a','%00']) {
    assert.match(inspectLink(site+s).findings[0].title, /invisíveis/)
  }
  const awkward = inspectLink('https://download.example.test\\@outro.example.test')
  assert.equal(awkward.host,'download.example.test')
  assert.match(awkward.findings[0].title,/Barra invertida/)
})

test('Sinaliza padrões de destino indireto e de acesso temporário sem consultar o destino', t => {
  const fetch = t.mock.method(globalThis,'fetch',()=>{throw Error('Acesso de rede inesperado')})
  const hidden = encodeURIComponent('https://outra.example.test/pessoal')
  for (const s of ['?redirect_uri='+hidden,'?target=/pasta','?pagina='+hidden,'#rota?next='+hidden]) {
    const r = inspectLink(site+s)
    assert(r.findings.some(a => a.title.includes('redirecionamento')))
    assert.doesNotMatch(JSON.stringify(r),/outra|pessoal|pasta/)
  }
  for (const s of ['#access_token=ficticio','?API_key=ficticio','?X-Amz-Signature=ficticio','?%74oken=ficticio','reset/ficticio']) {
    assert.deepEqual(alerts(site+s),['Possível token de acesso'])
  }
  assert.equal(fetch.mock.callCount(),0)
})

test('Identifica extensões sensíveis no caminho e no nome de download sugerido', () => {
  for (const s of ['pacote.EXE','pasta/teste.ps1?versao=2','pacote%2Eapk','?file=exemplo.docm','?response-content-disposition=attachment%3B%20filename%3D%22teste.scr%22']) {
    assert.deepEqual(alerts(site+s), ['Download com extensão sensível'])
  }
  for (const s of ['fatura.pdf.exe','foto%2Ejpg%2Elnk','?filename=guia.txt.msi']) {
    assert.equal(inspectLink(site+s).findings[0].level, 'danger')
    assert.deepEqual(alerts(site+s), ['Dupla extensão suspeita'])
  }
  assert.deepEqual(alerts(site+'pasta.exe/guia.pdf'), [])
})

test('Entrada inválida, porta inválida ou acima do limite gera erro uniforme sem eco ou referência à entrada', () => {
  const max = site.padEnd(4096,'a')
  assert.equal(inspectLink(max).host,'example.test')
  for (const invalid of [null, 0, {}, '', 'example.test','//example.test','https:///example.test','ftp://example.test', 'https://example.test:65536/secreto','https://<b>.example.test','https://example..test',site+'\ud800',max+'z']) {
    assert.throws(()=>inspectLink(invalid), error => {
      assert.equal(error.message, 'Cole um endereço válido começando com http:// ou https://, com até 4.096 caracteres.')
      assert.equal(error.input, undefined)
      assert.equal(error.cause, undefined)
      return true
    })
  }
})
