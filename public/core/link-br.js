import {domainInfo} from './domains.js'

// Pistas de escrita, sem atribuir propriedade ou reputação. Um final familiar
// só evita o alerta de imitação daquele nome. Os outros testes continuam.
const services = [
  ['govbr receitafederal receita inss fgts', 'gov.br', 'um serviço público'],
  ['correios', 'correios.com.br', 'os Correios'],
  ['bb bancodobrasil', 'bb.com.br', 'um banco'],
  ['caixa caixatem', 'caixa.gov.br', 'um banco'],
  ['itau', 'itau.com.br itau.com', 'um banco'],
  ['bradesco', 'bradesco.com.br banco.bradesco', 'um banco'],
  ['santander', 'santander.com.br santander.com', 'um banco'],
  ['nubank', 'nubank.com.br nubank.com', 'um banco'],
  ['bancointer', 'bancointer.com.br inter.co', 'um banco'],
  ['c6bank', 'c6bank.com.br', 'um banco'],
  ['picpay', 'picpay.com', 'um serviço de pagamentos'],
  ['pagbank pagseguro', 'pagbank.com.br pagseguro.uol.com.br', 'um serviço de pagamentos'],
  ['mercadopago', 'mercadopago.com.br mercadopago.com', 'um serviço de pagamentos'],
  ['mercadolivre', 'mercadolivre.com.br mercadolivre.com', 'uma loja online'],
  ['amazon', 'amazon.com.br amazon.com', 'uma loja online'],
  ['shopee', 'shopee.com.br shopee.com', 'uma loja online'],
  ['magalu magazineluiza', 'magalu.com magazineluiza.com.br', 'uma loja online'],
  ['whatsapp', 'whatsapp.com whatsapp.net', 'um serviço de mensagens'],
  ['instagram', 'instagram.com', 'uma rede social'],
  ['facebook', 'facebook.com', 'uma rede social'],
  ['tiktok', 'tiktok.com', 'uma rede social']
].map(([names, endings, kind]) => ({names:names.split(' '), endings:endings.split(' '), kind}))
const ambiguous = new Set(['receita', 'caixa', 'bb'])
const names = new Set(services.flatMap(service => service.names))
// Também reconhecer "bolsa-família", "taxaentrega", "regularizecpf" etc.
// São temas, sem vínculo obrigatório com uma empresa ou órgão.
for (const name of [
  'cpf','irpf','impostoderenda','ipva','cnh','multa','multas','detran','senatran',
  'bolsafamilia','meuinss','auxiliobrasil','cadunico','abonosalarial','pispasep',
  'valoresareceber','dinheiroesquecido','pacote','entrega','encomenda','rastreio',
  'comprovante','recibo','central','internetbanking','antifraude','blackfriday','brinde'
]) names.add(name)

// Compara termos completos. A primeira combinação encontrada tem prioridade.
const operations = [
  [/^(?:senha|password|token|otp|codigo|login|entrar|acessar|acesso|autenticar|autenticacao|recuperar|recuperacao)$/, 'acesso à conta'],
  [/^(?:pagar|pague|pagamento|boleto|pix|taxa|taxas|taxacao|cobranca|saque|sacar|resgate|resgatar|reembolso|restituicao|checkout)$/, 'pagamento ou recebimento de dinheiro'],
  [/^(?:cpf|cnpj|cartao|cadastramento|cadastro|recadastro|atualizar|atualizacao|confirmar|confirmacao|validar|validacao|verificar|verificacao|regularizar|regularize|regularizacao|desbloquear|desbloqueio)$/, 'verificação de dados'],
  [/^(?:app|cliente|central|conta|seguro|seguranca|suporte|oficial|urgente|pendencia|bloqueio)$/, 'atendimento ou proteção de conta'],
  [/^(?:entrega|pedido|encomenda|rastrear|rastreamento|rastreio|aduaneira|alfandega)$/, 'entrega ou rastreamento'],
  [/^(?:beneficio|fatura|premio|premiado|promocao|oferta|cupom)$/, 'oferta, fatura ou benefício'],
  [/^(?:irregular|suspenso|suspensa|suspensao|bloqueado|bloqueada|pendente|liberar|liberacao|retido|retida|vencida|recadastramento)$/, 'pendência ou liberação']
]
const operation = word => operations.findIndex(([pattern]) => pattern.test(word))
const plain = text => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')

// A URL do navegador já converteu o rótulo para ASCII (até 63 caracteres).
// Decodificação local e limitada para comparar também a forma colada em xn--.
// RFC 3492, seções 6.1 e 6.2. A forma decodificada nunca vai para a interface.
function unicodeLabel(label) {
  if (!label.startsWith('xn--')) return label
  const encoded = label.slice(4)
  let cursor = encoded.lastIndexOf('-') + 1
  const chars = cursor ? [...encoded.slice(0, cursor - 1)] : []
  let point = 128, index = 0, bias = 72
  while (cursor < encoded.length) {
    const start = index
    for (let k = 36, weight = 1; ; k += 36) {
      const digit = 'abcdefghijklmnopqrstuvwxyz0123456789'.indexOf(encoded[cursor++])
      if (digit < 0 || weight > 0x7fffffff) return ''
      index += digit * weight
      if (index > 0x7fffffff) return ''
      const threshold = Math.min(26, Math.max(1, k - bias))
      if (digit < threshold) break
      weight *= 36 - threshold
    }
    const size = chars.length + 1
    let delta = Math.floor((index - start) / (start ? 2 : 700))
    delta += Math.floor(delta / size)
    bias = 0
    while (delta > 455) {
      delta = Math.floor(delta / 35)
      bias += 36
    }
    bias += Math.floor(36 * delta / (delta + 38))
    point += Math.floor(index / size)
    if (point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)) return ''
    index %= size
    chars.splice(index++, 0, String.fromCodePoint(point))
  }
  return chars.join('')
}

// Seleção pequena de formas parecidas. Não implementa todo o padrão Unicode.
const similar = {0:'o', 1:'i', 3:'e', 4:'a', 5:'s', 7:'t', 8:'b',
  '\u0430':'a', '\u0435':'e', '\u043e':'o', '\u0440':'p', '\u0441':'c', '\u0445':'x',
  '\u0456':'i', '\u0455':'s', '\u0443':'y', '\u043a':'k',
  '\u03ba':'k', '\u03bf':'o', '\u03b9':'i', '\u03b1':'a', '\u03bd':'v'}
const visual = word => [...word].map(c => similar[c] || c).join('')

// Só considera repetições e inversões vizinhas em nomes mais longos. Uma
// distância de edição genérica confundiria muitas palavras de uso comum.
function near(word, name) {
  if (name.length < 6) return false
  if (word.length === name.length + 1) {
    for (let i = 1; i < word.length; i++) {
      if (word[i] === word[i-1] && word.slice(0,i) + word.slice(i+1) === name) return true
    }
    return false
  }
  if (word.length !== name.length) return false
  for (let i = 0; i < name.length - 1; i++) {
    if (word[i] !== name[i]) {
      return word.slice(0,i) + word[i+1] + word[i] + word.slice(i+2) === name
    }
  }
  return false
}

function labelWords(label) {
  const words = plain(unicodeLabel(label)).split(/[-_]+/).filter(Boolean)
  const result = new Set(words)
  for (const [i, word] of words.entries()) {
    for (const length of [2, 3]) {
      const joined = words.slice(i, i + length).join('')
      if (names.has(visual(joined))) result.add(joined)
    }
    // Ex.: termos justapostos de marca e pagamento, sem aceitar uma
    // ocorrência no meio de uma palavra maior.
    for (const name of names) {
      if (ambiguous.has(name)) continue
      if (word.startsWith(name) && operation(word.slice(name.length)) >= 0) {
        result.add(name).add(word.slice(name.length))
      }
      if (word.endsWith(name) && operation(word.slice(0, -name.length)) >= 0) {
        result.add(name).add(word.slice(0, -name.length))
      }
    }
  }
  return [...result]
}

// O caminho só reforça um sinal no host. Não procura marcas no texto de
// artigos, parâmetros, fragmentos ou credenciais. Aceita rotas curtas de ação.
function routeWords(path) {
  const route = plain(path).replace(/^\/(?:(?:pt-br|br|app|portal)\/)?/, '').split('/')[0]
  const words = route.replace(/\.(?:html?|php|aspx?)$/, '').split(/[-_]+/)
  if (words.length > 3 || !words[0]) return []
  if (operation(words[0]) < 0 &&
      !/^(?:baixar|abrir|download|visualizar|instalar|cancelar|consultar|atendimento|frete|liberar|desconto|resgate|recibo|comprovante|boleto|chave|credito)$/.test(words[0])) return []
  return words
}

function finding(level, code, title, detail) {
  return [{level, code, title, detail, scope:'open'}]
}

const endsAt = (host, domain) => host === domain || host.endsWith('.' + domain)

// O tema precisa aparecer no servidor. O caminho só fornece contexto numa
// rota de ação curta. Uma página que relata o golpe não basta para acusá-lo.
function brazilianScenarios(host, words, route) {
  const onHost = pattern => words.some(word => pattern.test(word))
  const has = pattern => onHost(pattern) || route.some(word => pattern.test(word))
  const report = (strong, code, title, detail) => finding(strong ? 'danger' : 'warning', code, title, detail)
  const fee = /^(?:taxa|taxas|taxacao|tarifa|tarifas|cobranca)$/
  const payment = /^(?:pix|boleto|pagar|pague|pagamento|transferir)$/
  const credential = /^(?:senha|token|codigo|otp|password)$/
  const pending = /^(?:pendencia|pendente|irregular|irregularidade|vencid[ao]|suspensao|suspens[ao]|bloquei[oa]|bloquead[ao]|cancelad[ao]|retid[ao]|retencao)$/
  const resolve = /^(?:regularizar|regularize|regularizacao|desbloquear|desbloqueio|liberar|liberacao|reativar|reativacao|recadastramento|recadastrar)$/
  const validate = /^(?:login|validar|validacao|confirmar|confirmacao|verificar|verificacao|atualizar|atualizacao|cadastro|recadastro)$/
  const pressured = has(pending) || has(resolve)
  const paying = has(payment)
  const secrets = has(credential)
  const request = secrets || has(validate) || has(/^(?:cpf|cartao)$/)
  const government = endsAt(host,'gov.br')

  if (onHost(/^(?:entregas?|encomendas?|rastreio|rastrear|rastreamento|pacotes?|alfandega|aduana|aduaneira|remessa)$/) &&
      !endsAt(host,'correios.com.br') && (has(fee) || pressured && (paying || request))) {
    return report(paying || secrets || pressured || request, 'br.shipping', 'Cobrança suspeita de entrega',
      'O endereço associa uma entrega a uma cobrança ou pendência. Confira o rastreio diretamente no aplicativo da transportadora antes de pagar ou informar dados.')
  }
  const tax = onHost(/^(?:irpf(?:20\d\d)?|impostoderenda)$/)
  if (!government && (tax || onHost(/^cpf$/)) &&
      (pressured || has(fee) || has(/^restituicao$/) || tax && paying || secrets)) {
    return report(paying || secrets || has(fee) || pressured && has(validate), 'br.tax', 'Pressão para regularizar CPF ou imposto',
      'O endereço combina CPF ou imposto de renda com uma pendência, cobrança ou restituição. Confira a situação nos canais da Receita Federal antes de informar dados ou fazer um Pix.')
  }
  if (!government && onHost(/^(?:ipva(?:20\d\d)?|cnh|multas?|detran(?:ac|al|ap|am|ba|ce|df|es|go|ma|mt|ms|mg|pa|pb|pr|pe|pi|rj|rn|rs|ro|rr|sc|sp|se|to)?|senatran|licenciamento)$/) &&
      (pressured || paying || has(fee) || secrets || has(/^desconto$/))) {
    return report(secrets || has(/^pix$/) || pressured && (paying || request || has(fee)), 'br.traffic', 'Cobrança ou bloqueio de trânsito',
      'O endereço relaciona documento, imposto ou multa de trânsito a uma cobrança, desconto ou bloqueio. Confira a pendência no portal do órgão do seu estado.')
  }
  if (!government && onHost(/^(?:inss|meuinss|fgts|bolsafamilia|cadunico|auxiliobrasil|abonosalarial|pispasep|valoresareceber|dinheiroesquecido)$/) &&
      (pressured || paying || has(fee) || secrets || has(/^(?:saque|sacar|resgate|resgatar|saldo|liberado|disponivel|antecipacao)$/))) {
    return report(paying || secrets || has(fee) || request, 'br.benefit', 'Promessa ou bloqueio de benefício',
      'O endereço sugere saque, cobrança ou liberação de valores. Procure o aplicativo do benefício por conta própria. Não pague para liberar dinheiro prometido.')
  }
  if (onHost(/^(?:central|suporte|atendimento|gerente)$/) &&
      onHost(/^(?:banco|bancari[ao]|internetbanking|cartao|antifraude|pix)$/) &&
      (secrets || has(validate) || has(/^(?:cancelar|cancelamento|desbloquear|desbloqueio)$/))) {
    return report(secrets || pressured || has(/^cancelar$/), 'br.bank', 'Possível falsa central bancária',
      'O nome do servidor sugere atendimento financeiro e o endereço menciona acesso ou confirmação de dados. Não informe códigos. Use o telefone do cartão ou o aplicativo do banco.')
  }
  if (onHost(/^pix$/) && onHost(/^(?:comprovante|recibo)$/) &&
      (secrets || has(validate) || has(/^(?:baixar|abrir|download|visualizar|instalar|apk|exe|cpf)$/))) {
    return report(secrets || has(/^(?:instalar|apk|exe|cpf|login)$/), 'br.receipt', 'Comprovante de Pix suspeito',
      'O endereço oferece um comprovante de Pix junto de uma ação de acesso, verificação ou download. Confira o crédito no extrato do banco antes de entregar um produto ou devolver dinheiro.')
  }
  const gift = onHost(/^(?:brinde|brindes|premio|sorteio|presente|amostra)$/)
  const sale = onHost(/^(?:loja|outlet|oferta|ofertas|promocao|blackfriday|liquidacao)$/)
  if (gift && (has(fee) || has(/^frete$/) || paying || secrets) ||
      sale && (has(fee) || has(/^pix$/) && onHost(/^(?:relampago|exclusivo|somente|apenas|imperdivel|gratis|urgente)$/))) {
    return report(secrets || gift && (paying || has(fee)), 'br.offer', 'Oferta com cobrança suspeita',
      'O endereço combina uma oferta ou prêmio com sinais de cobrança. Confira a promoção por outro canal e o nome de quem receberia o pagamento antes de transferir.')
  }
  return []
}

// Só recebe o host e o caminho já normalizados por inspectLink. A falta de
// fronteira na PSL não é permissão para tratar o nome como domínio público.
function detect(host, path) {
  if (!host.includes('.') || host.startsWith('[') || /^\d+(?:\.\d+){3}$/.test(host)) return []
  const {domain, suffix, privateSuffix} = domainInfo(host)
  const labels = (domain ? host.slice(0, -suffix.length - 1) : host.slice(0, host.lastIndexOf('.'))).split('.')
  const words = labels.map(labelWords)
  for (let i = 1; i < words.length; i++) {
    const previous = words[i-1][0]
    if (previous && visual(previous) === 'gov' && words[i][0] === 'br') words[i-1].push(previous + 'br')
  }
  const all = words.flat()
  const hostAction = operations.findIndex(([pattern]) => all.some(word => pattern.test(word)))
  const routeTerms = routeWords(path)
  const route = operation(routeTerms[0])
  const strongHost = hostAction >= 0 && hostAction < 3
  const strongRoute = route >= 0 && route < 3
  const action = strongHost ? hostAction : strongRoute ? route : hostAction
  const context = action < 0 ? '' : ' Há também termos de ' + operations[action][1] + '.'
  const hits = []
  for (const service of services) {
    if (service.endings.some(end => endsAt(host,end))) continue
    // Em nomes regionais como marca.com.mx, o ".com" faz parte do sufixo.
    if (domain && !privateSuffix && /^(?:com|co)\.[a-z]{2}$/.test(suffix) &&
        service.endings.includes(labels.at(-1) + '.com')) continue
    const nested = service.endings.some(end => ('.' + host).includes('.' + end + '.'))
    if (nested) {
      hits.push(...finding(strongHost || strongRoute ? 'danger' : 'warning', 'br.nested', 'Domínio aparente dentro de outro',
        'Um endereço que lembra ' + service.kind + ' aparece antes do fim do nome do servidor. O trecho seguinte muda o destino.' + context))
      continue
    }
    for (const name of service.names) {
      const exact = all.includes(name)
      const changed = !exact && all.find(word => visual(word) === name ||
        word.includes('1') && visual(word.replaceAll('1', 'l')) === name ||
        (strongHost || strongRoute) && near(word, name))
      if (!exact && !changed) continue
      const subdomain = domain && words.slice(0, -1).some(group => group.includes(name))
      if (ambiguous.has(name) && !strongHost) continue
      if (changed) {
        const clue = /[^\x00-\x7f]/.test(changed) ? 'Letras de outro alfabeto' :
          /\d/.test(changed) ? 'Números parecidos com letras' : 'Letras repetidas ou fora de ordem'
        hits.push(...finding(strongHost || strongRoute ? 'danger' : 'warning', 'br.spelling', 'Grafia parecida com a de um serviço',
          clue + ' no servidor formam um nome que lembra ' + service.kind + '.' + context))
      } else if (action >= 0) {
        const strong = !ambiguous.has(name) && (strongHost || strongRoute && (subdomain || hostAction >= 0))
        const where = subdomain ? ' aparece em um subdomínio. O domínio principal é outro.' :
          ' aparece no servidor com um final diferente do esperado.'
        hits.push(...finding(strong ? 'danger' : 'warning', 'br.service', 'Possível imitação de serviço',
          'Um nome que lembra ' + service.kind + where + context))
      }
    }
  }
  const danger = hits.find(item => item.level === 'danger')
  if (danger) return [danger]
  const promise = all.some(word => /^(?:pix(?:gratis|premiado|dobrado|emdobro|multiplicador)|(?:ganhe|dobro|resgate)pix)$/.test(word)) ||
    all.includes('pix') && all.some(word => /^(?:gratis|ganhe|dobro|dobrado|premiado|multiplique|multiplicador)$/.test(word))
  if (promise) {
    return finding(strongRoute || all.some(word => word !== 'pix' && operation(word) >= 0 && operation(word) < 3) ? 'danger' : 'warning',
      'br.pix', 'Promessa suspeita de Pix', 'O nome do servidor associa Pix a um prêmio, ganho ou resgate. Não pague taxas nem forneça dados para receber um valor prometido.')
  }
  const scenario = brazilianScenarios(host, all, routeTerms)
  return scenario.length ? scenario : hits.slice(0,1)
}

export function inspectBrazilianLink(host, path = '/') {
  try {
    if (typeof host !== 'string' || host.length > 253 || typeof path !== 'string' || path.length > 4096) return []
    return detect(host, path)
  } finally {
    /^$/.test('')
  }
}

// Comparar só a grafia com referências já disponíveis no aparelho. Nem o
// domínio exato nem um sufixo diferente, por si só, são sinais de imitação.
const bankAction = /^(?:login|acesso|acessar|senha|conta|app|cliente|seguranca|seguro|central|atendimento|suporte|token|bloqueio|desbloqueio|cadastro|recadastro|validacao|validar|confirmacao|confirmar|atualizar|pix|boleto|cartao)$/
const genericBank = /^(?:banco|bancos|bank|financeira|pagamento|pagamentos|credito|digital|capital|investimentos|cooperativa|invest|conta)$/

function bankScore(label, stem, action) {
  if (stem.length < 4 || genericBank.test(stem) || bankAction.test(stem)) return 0
  const wrapped = label.startsWith(stem) && bankAction.test(label.slice(stem.length)) ||
    label.endsWith(stem) && bankAction.test(label.slice(0,-stem.length))
  if (wrapped) return 3
  if (label === stem) return action ? 2 : 0
  if (stem.length < 6 && !action) return 0
  if (visual(label) === stem || label.includes('1') && visual(label.replaceAll('1','l')) === stem) return 4
  if (near(label,stem)) return 3
  if (action && stem.length >= 8 && label.length === stem.length - 1) {
    for (let i = 0; i < stem.length; i++) {
      if (stem.slice(0,i) + stem.slice(i+1) === label) return 2
    }
  }
  return 0
}

export function similarBankDomain(host, domains) {
  try {
    if (!Array.isArray(domains) || !domains.length) return ''
    const {host:name,domain,suffix} = domainInfo(host)
    if (!name.includes('.') || name.startsWith('[') || /^\d+(?:\.\d+){3}$/.test(name) ||
        name.split('.').some(s => !s || s.length > 63 || s.startsWith('-') || s.endsWith('-'))) return ''
    const labels = (domain ? name.slice(0,-suffix.length-1) : name.slice(0,name.lastIndexOf('.'))).split('.')
      .map(s => plain(unicodeLabel(s)))
    const action = labels.some(s => s.split('-').some(word => bankAction.test(word)))
    const compact = new Set()
    for (const label of labels) {
      const parts = label.split('-')
      compact.add(parts.join(''))
      if (bankAction.test(parts[0])) compact.add(parts.slice(1).join(''))
      if (bankAction.test(parts.at(-1))) compact.add(parts.slice(0,-1).join(''))
    }
    const references = new Set()
    for (const value of domains) {
      if (typeof value !== 'string' || value.length > 254) continue
      const ref = value.toLowerCase().replace(/\.$/,'')
      if (/^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.br$/.test(ref)) references.add(ref)
    }
    const exact = references.has(domain)
    let result = '', best = 0
    for (const ref of references) {
      if (endsAt(name,ref)) continue
      let score = ('.' + name).includes('.' + ref + '.') ? 5 : 0
      // Não confundir duas referências parecidas. Ainda detectar um endereço
      // de outra instituição escrito por inteiro antes do domínio final.
      if (!score && !exact) {
        const stem = plain(unicodeLabel(ref.split('.')[0])).replaceAll('-','')
        for (const label of compact) score = Math.max(score,bankScore(label,stem,action))
      }
      if (!score || score < best) continue
      const info = domainInfo(ref)
      if (!info.allowed || info.domain !== ref) continue
      // Não escolher entre instituições indistinguíveis por esta comparação.
      result = score === best ? '' : ref
      best = score
    }
    return result
  } finally {
    /^$/.test('')
  }
}
