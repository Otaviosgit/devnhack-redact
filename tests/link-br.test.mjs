import test from 'node:test'
import assert from 'node:assert/strict'
import {inspectLink} from '../public/core/link-review.js'
import {inspectBrazilianLink,similarBankDomain} from '../public/core/link-br.js'

// Endereços montados como texto. Sem abrir páginas, inclusive nos controles
// com a grafia convencional de um serviço.
const nested = 'Domínio aparente dentro de outro'
const similar = 'Grafia parecida com a de um serviço'
const service = 'Possível imitação de serviço'
const pix = 'Promessa suspeita de Pix'
const shipping = 'Cobrança suspeita de entrega'
const tax = 'Pressão para regularizar CPF ou imposto'
const traffic = 'Cobrança ou bloqueio de trânsito'
const benefit = 'Promessa ou bloqueio de benefício'
const support = 'Possível falsa central bancária'
const receipt = 'Comprovante de Pix suspeito'
const sale = 'Oferta com cobrança suspeita'
const local = address => inspectLink('https://' + address).findings.filter(f =>
  [nested,similar,service,pix,shipping,tax,traffic,benefit,support,receipt,sale].includes(f.title))
function expect(address, level, title) {
  const matches = local(address)
  assert.deepEqual(matches.map(f => [f.level,f.title]), [[level,title]], address)
  assert.match(matches[0].code,/^[a-z]+\.[a-z.]+$/i)
  assert.deepEqual(Object.keys(matches[0]).sort(), ['code','detail','level','scope','title'])
  assert.equal(matches[0].scope, 'open')
  return matches[0].detail
}

test('Nome de serviço seguido por outro domínio, com e sem operação sensível', () => {
  for (const address of [
    'www.gov.br.ensaio-ficticio.com.br/regularizar',
    'portal.caixa.gov.br.ensaio-ficticio.co.uk/pt-br/login',
    'WWW.CORREIOS.COM.BR.ensaio-ficticio.TEST./%74axa',
    'bb.com.br.ensaio-ficticio.pages.dev/confirmar-cadastro',
    'instagram.com.ensaio-ficticio.example/entrar',
    'nubank.com.br.ensaio-ficticio.invalid/app/login.php'
  ]) expect(address, 'danger', nested)
  expect('gov.br.ensaio-ficticio.test', 'warning', nested)
  expect('www.correios.com.br.ensaio-ficticio.test/noticias/alerta-taxa', 'warning', nested)
})

test('Marca no subdomínio com rota sensível usa a divisão real da PSL, inclusive para contas privadas', () => {
  for (const address of [
    'nubank.ensaio-ficticio.com.br/login',
    'santander.ensaio-ficticio.co.uk/cadastro',
    'bradesco.ensaio-ficticio.github.io/confirmacao',
    'correios.ensaio-ficticio.pages.dev/pagar'
  ]) assert.match(expect(address, 'danger', service), /subdomínio/)
  const tenant = expect('nubank.github.io/login', 'warning', service)
  assert.doesNotMatch(tenant, /subdomínio/)
  assert.doesNotMatch(expect('nubank.ensaio-ficticio.test/login','warning',service), /subdomínio/)
})

test('Combina nomes com ação no servidor ou com pista de atendimento e ação no caminho', () => {
  for (const address of [
    'gov-br-validar.ensaio.test', 'gov.br-cadastro.ensaio.test',
    'receita-federal-regularize.ensaio.test', 'meu-inss-recadastrO.ensaio.test',
    'caixa-tem-desbloqueio.ensaio.test', 'banco-do-brasil-entrar.ensaio.test',
    'loginbancointer.ensaio.test', 'itau-urgente.ensaio.test/desbloquear',
    'correios-pagamento.ensaio.test', 'rastreiocorreios.ensaio.test/taxa',
    'mercado-livre-pedido.ensaio.test/checkout/pedido-ficticio',
    'mercado-pago-confirmar.ensaio.test', 'shopee-entrega.ensaio.test/taxa',
    'whatsapp-suporte.ensaio.test/c%C3%B3digo', 'facebook-verificacao.ensaio.test',
    'instagram-bloqueio.ensaio.test/recuperar-conta', 'tiktok-entrar.ensaio.test'
  ]) expect(address, 'danger', service)
  for (const address of [
    'correios-rastreio.ensaio.test', 'mercadolivre-oferta.ensaio.test',
    'suporte-whatsapp.ensaio.test', 'receita-cpf.ensaio.test', 'caixa-cadastro.ensaio.test'
  ]) expect(address, 'warning', service)
})

test('Grafia parecida em ASCII, Unicode, escapes e cópia explícita em Punycode', () => {
  for (const label of [
    'c0rreios', 'mercado1ivre', '1tau', 'nub4nk', 'bradesoc', 'nuubank', 'correioss',
    'nuban\u043a', 'nub\u0430nk', 'correi\u03bfs', 'n\u0075b%D0%B0nk', 'corre\u0456\u043es'
  ]) {
    const address = label + '.ensaio.test/login'
    const detail = expect(address, 'danger', similar)
    const canonical = new URL('https://' + address).hostname
    assert.equal(expect(canonical + '/login', 'danger', similar), detail)
  }
  assert.match(expect('g0v.br.ensaio.test/cpf', 'danger', similar), /Números/)
  assert.match(expect('nub\u0430nk.ensaio.test', 'warning', similar), /alfabeto/)
  assert.match(expect('nubanKk.ensaio.test/login', 'danger', similar), /repetidas/)
  assert.deepEqual(local('nubanKk.ensaio.test'), [])
  assert.deepEqual(local('café.ensaio.test/login'), [])
})

test('Promessa de Pix no servidor é distinta de uma referência comum ao meio de pagamento', () => {
  for (const address of [
    'pix-em-dobro.ensaio.test', 'ganhepix.ensaio.test', 'pix-premiado.ensaio.test'
  ]) expect(address, 'warning', pix)
  for (const address of [
    'pix-gratis.ensaio.test/cpf', 'pix-dobrado.ensaio.test/pagar',
    'taxa-pix-premiado.ensaio.test', 'pixmultiplicador.ensaio.test/login'
  ]) expect(address, 'danger', pix)
})

test('Nomes genéricos, jornalismo, menções no caminho, parâmetros e fragmentos não bastam', () => {
  for (const address of [
    'ensaio.test/noticias/alerta-correios-pagar-taxas',
    'ensaio.test/receita-federal/cpf', 'ensaio.test/cadastro/instagram',
    'ensaio.test/login?servico=nubank#pix-premiado',
    'nubank.ensaio.test/noticias/como-recuperar-senha',
    'correios.ensaio.test/noticias/pagar', 'nubank.ensaio.test/?login=sim',
    'pix.ensaio.test/pagar', 'pagar-pix.ensaio.test', 'pixel-premiado.ensaio.test',
    'receita-de-bolo.ensaio.test/login', 'caixa-de-ferramentas.ensaio.test/entrar',
    'caixadeferramentas.ensaio.test/login','inter.ensaio.test/entrar',
    'noticias.ensaio.test/como-reconhecer-golpes-do-pix-gratis',
    'meucorreiosdojornal.ensaio.test/pagar','bb.ensaio.test/cadastro',
    '192.0.2.1/cpf', '[2001:db8::1]/login'
  ]) assert.deepEqual(local(address), [], address)
})

test('Final familiar reduz o falso positivo apenas daquela grafia, sem liberar outros testes', () => {
  for (const address of [
    'www.gov.br/receitafederal', 'acesso.gov.br/login', 'conta.caixa.gov.br/desbloqueio',
    'pagamento.correios.com.br/taxa', 'acesso.bb.com.br/login', 'login.nubank.com.br/confirmar',
    'api.whatsapp.com/codigo', 'login.instagram.com/entrar', 'ajuda.mercadolivre.com.br/checkout',
    'www.amazon.com.mx/checkout', 'login.amazon.co.uk/login'
  ]) assert.deepEqual(local(address), [], address)
  const other = inspectLink('http://login.nubank.com.br/ensaio.pdf.exe?token=valor-ficticio')
  assert.deepEqual(other.findings.map(f => f.level), ['warning','danger','warning','limit'])
  expect('correios-taxa.ensaio.nubank.com.br/confirmar', 'danger', service)
})

test('Achados fixos, sem transporte, sem eco e sem persistência entre chamadas', t => {
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw Error('Rede inesperada') })
  const address = 'https://nome-reservado:segredo@correios-taxa.marcador-ficticio.com.br/confirmar/dado?token=amostra#oculto'
  const result = inspectLink(address)
  assert.deepEqual(result.findings.map(f => f.scope), ['both','open','share','open'])
  assert.doesNotMatch(JSON.stringify(result.findings), /nome-reservado|segredo|marcador|ficticio|dado\?|amostra|oculto|https?:\/\//)
  assert.deepEqual(inspectBrazilianLink(result.host, '/confirmar/dado'), [result.findings[1]])
  assert.deepEqual(inspectBrazilianLink('ensaio.test', '/confirmar/dado'), [])
  assert.deepEqual(local('ensaio.test'), [])
  assert.equal(fetch.mock.callCount(), 0)
})

test('Entrega, documentos e benefícios exigem um tema no servidor e uma segunda pista', () => {
  for (const [title,warning,danger] of [
    [shipping,
      ['taxaentrega.ensaio.test','pacote-alfandega.ensaio.test/taxa'],
      ['encomenda-retida.ensaio.test/pagar','rastreio-tarifa.ensaio.test/pix','remessa-pendente.ensaio.test/confirmar']],
    [tax,
      ['regularizecpf.ensaio.test','imposto-de-renda.ensaio.test/restituicao'],
      ['cpf-irregular.ensaio.test/pix','irpf2027-restituicao.ensaio.test/confirmar-pix','cpf-suspenso.ensaio.test/validar']],
    [traffic,
      ['ipva-desconto.ensaio.test','detran-sp.ensaio.test/boleto','multa-vencida.ensaio.test'],
      ['cnh-suspensa.ensaio.test/confirmar','detransp.ensaio.test/pix','ipva2027-pendente.ensaio.test/pagar','multas-bloqueio.ensaio.test/cpf']],
    [benefit,
      ['fgts-bloqueado.ensaio.test','inss-retido.ensaio.test','cadunico-suspenso.ensaio.test'],
      ['bolsa-família-liberacao.ensaio.test/pagar','valores-a-receber.ensaio.test/taxa','dinheiroesquecido.ensaio.test/pix']]
  ]) {
    for (const address of warning) expect(address,'warning',title)
    for (const address of danger) expect(address,'danger',title)
  }
  expect('govbr-conta.ensaio.test/confirmar','danger',service)
  expect('gov-br-atualizacao.ensaio.test','danger',service)
  expect('saquefgts.ensaio.test','danger',service)
})

test('Atendimento bancário, comprovantes de Pix e promoção com cobrança orientam ações diferentes', () => {
  expect('central-bancaria.ensaio.test/login','warning',support)
  for (const address of [
    'central-antifraude.ensaio.test/token','atendimento-bancario.ensaio.test/senha',
    'suporte-cartao.ensaio.test/cancelar','gerente-banco.ensaio.test/c%C3%B3digo'
  ]) assert.match(expect(address,'danger',support),/telefone do cartão/)
  expect('comprovantepix.ensaio.test/baixar','warning',receipt)
  assert.match(expect('pix-recibo.ensaio.test/instalar','danger',receipt),/extrato/)
  expect('comprovante-pix.ensaio.test/cpf','danger',receipt)
  expect('loja-oferta-relampago.ensaio.test/pix','warning',sale)
  expect('sorteio.ensaio.test/frete','warning',sale)
  expect('brinde-gratis.ensaio.test/taxa','danger',sale)
  expect('premio.ensaio.test/pagar-frete','danger',sale)
})

test('Termos cotidianos, rotas editoriais e serviços públicos sem combinação suspeita', () => {
  for (const address of [
    'rastreio.ensaio.test/consulta','entrega.ensaio.test/pagar','encomenda.ensaio.test/noticias/taxa',
    'consulta-cpf.ensaio.test/verificar','boleto-cpf.ensaio.test/consulta','pix-cpf.ensaio.test/confirmar',
    'irpf.ensaio.test/noticias/como-consultar-restituicao','simulador-ipva.ensaio.test',
    'detran-sp.ensaio.test/?pagar=pix','cnh.ensaio.test/#suspensao','multas.ensaio.test/artigo-pagamento',
    'bolsa-familia.ensaio.test/calendario','antifraude.ensaio.test/login','conta.ensaio.test/confirmar',
    'comprovante.ensaio.test/pix','recibo.ensaio.test/baixar','pix.ensaio.test/comprovante',
    'loja-promocao.ensaio.test/checkout','oferta.ensaio.test/pix','brinde.ensaio.test',
    'ipva.ensaio.gov.br/pagar','detran.ensaio.gov.br/regularizar','cnh.ensaio.gov.br/desbloqueio',
    'meu.inss.gov.br/saque','cpf.ensaio.gov.br/regularizar','entrega.correios.com.br/taxa'
  ]) assert.deepEqual(local(address),[],address)
  // O final familiar não neutraliza imitações independentes ou um download.
  expect('central-bancaria.ensaio.gov.br/senha','danger',support)
  expect('ipva-pix.ensaio.nubank.com.br','danger',traffic)
  expect('comprovante-pix.ensaio.correios.com.br/instalar','danger',receipt)
  assert.ok(inspectLink('https://ipva.ensaio.gov.br/guia.pdf.exe').findings.some(f=>f.level==='danger'))
})

const reference = 'banco-ficticio.com.br'
const bankDomains = Object.freeze([reference,'cooperativa-ensaio.coop.br','ensaiosegundo.com.br'])
test('Comparação bancária local com referências fictícias, grafia alterada e domínio encaixado', t => {
  const fetch = t.mock.method(globalThis,'fetch',()=>{throw Error('Rede inesperada')})
  for (const name of [
    'banc0-ficticio.com.br','banco-ficticioo.com.br','banco-fictiico.com.br',
    'banco-ficticio.com.br.ensaio.test','app.banco-ficticio.com.br.ensaio-ficticio.com.br',
    'banco-ficticio-seguro.ensaio.test','login.bancoficticio.ensaio.test',
    'bancoficticiologin.pages.dev','banco-fictici0-acesso.ensaio.test',
    'banco-fictico-login.ensaio.test','b\u0430nco-ficticio.ensaio.test'
  ]) {
    const host = new URL('https://'+name).hostname
    assert.equal(similarBankDomain(host,bankDomains),reference,name)
    assert.equal(similarBankDomain(host,bankDomains.toReversed()),reference,name)
  }
  assert.equal(similarBankDomain('COOPERATIVA-ENSAIO-LOGIN.ensaio.test.',bankDomains),bankDomains[1])
  assert.equal(similarBankDomain('banco-ficticio.com.br.ensaiosegundo.com.br',bankDomains),reference)
  assert.equal(fetch.mock.callCount(),0)
})

test('Comparação bancária não escolhe por aproximação vaga, coincidência exata ou referência inválida', () => {
  for (const host of [
    reference,'login.'+reference,'acesso.seguro.'+reference,reference+'.',
    'banco-ficticio.com','blog.banco-ficticio.ensaio.test','banco-fictico.ensaio.test',
    'jornal-banco-ficticio.com.br','outrobanco-ficticio-login.ensaio.test',
    'banco-ficticias.ensaio.test','conta-segura.ensaio.test','192.0.2.1','[2001:db8::1]',
    'https://banco-ficticio-login.ensaio.test','banco-ficticio-login..ensaio.test',
    'banco-ficticio-login.ensaio.test/dados',null,undefined,{}
  ]) assert.equal(similarBankDomain(host,bankDomains),'')
  for (const list of [
    null,{},[],[null,{},'com.br','banco-ficticio.com','www.banco-ficticio.com.br'],
    ['banco.com.br','bco.com.br','credito.com.br','banco-ficticio.com.br/dados'],
    [reference,'bancoficticio.com.br']
  ]) assert.equal(similarBankDomain('banco-ficticio-login.ensaio.test',list),'')
  assert.equal(similarBankDomain('banco-seguro.ensaio.test',['banco.com.br']),'')
  assert.equal(similarBankDomain('bco-login.ensaio.test',['bco.com.br']),'')
  const second = 'banc0-ficticio.com.br'
  assert.equal(similarBankDomain('login.'+second,[reference,second]),'')
  assert.equal(similarBankDomain('banc0ficticio.ensaio.test',[reference,reference]),reference)
})
