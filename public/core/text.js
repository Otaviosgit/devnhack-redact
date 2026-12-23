// Todos os índices seguem selectionStart/selectionEnd de um textarea (UTF-16).
export const textLimit = 250_000
export const rangeLimit = 5_000
export const labels = Object.freeze({
  EMAIL: 'E-mail',
  IP: 'Endereço IP',
  CPF: 'CPF',
  CNPJ: 'CNPJ',
  TELEFONE: 'Telefone',
  CARTAO: 'Cartão',
  MAC: 'Endereço MAC',
  SEGREDO: 'Possível segredo',
  MANUAL: 'Trecho manual'
})

const placeholder = new RegExp(`\\[(?:${Object.keys(labels).join('|')})_\\d{2,5}\\]`, 'g')
const protectedValue = new RegExp(`^${placeholder.source}$`)
const tooMany = () => new RangeError('Há muitas marcações. Divida o conteúdo em partes menores.')

function validateText(text, limit) {
  if (typeof text !== 'string') throw new TypeError('É necessário fornecer texto.')
  if (text.length > limit) throw new RangeError('Texto muito longo. Divida o conteúdo em partes menores.')
  if (/[\0\ud800-\udfff]/u.test(text)) throw new TypeError('Texto inválido. Confira se o arquivo está em UTF-8 e se não contém dados binários.')
}

function validIPv4(address) {
  const octets = address.split('.')
  return octets.length === 4 && octets.every(n => /^\d{1,3}$/.test(n) && Number(n) <= 255)
}

function validIPv6(address) {
  if (address.length > 45 || address === '::' || !address.includes(':')) return false
  if (address.includes('.')) {
    const offset = address.lastIndexOf(':') + 1
    if (!validIPv4(address.slice(offset))) return false
    address = address.slice(0, offset) + '0:0'
  }
  const halves = address.split('::')
  if (halves.length > 2) return false
  const groups = halves.flatMap(half => half ? half.split(':') : [])
  return groups.every(n => /^[0-9a-f]{1,4}$/i.test(n)) &&
    (halves.length === 2 ? groups.length < 8 : groups.length === 8)
}

// A pontuação já é um indício. Em números soltos, conferir dígitos reduz
// confusões com carimbos de tempo, identificadores internos e telefones.
function validDocument(number) {
  if (/^(\d)\1+$/.test(number)) return false
  const weights = number.length === 11 ? [11,10,9,8,7,6,5,4,3,2] : [6,5,4,3,2,9,8,7,6,5,4,3,2]
  for (const skip of [1, 0]) {
    const sum = weights.slice(skip).reduce((total, weight, i) => total + weight * Number(number[i]), 0)
    const expected = sum % 11 < 2 ? 0 : 11 - sum % 11
    if (Number(number.at(-1 - skip)) !== expected) return false
  }
  return true
}

function validCard(number) {
  if (/^(\d)\1+$/.test(number)) return false
  let sum = 0
  for (let i = 0; i < number.length; i++) {
    const n = Number(number[i]) * ((number.length - i) % 2 ? 1 : 2)
    sum += n > 9 ? n - 9 : n
  }
  return sum % 10 === 0
}

function scanSecrets(text, add) {
  const blocks = /-----BEGIN ((?:[A-Z0-9 -]{1,64} )?PRIVATE KEY(?: BLOCK)?)-----/g
  let match
  while ((match = blocks.exec(text))) {
    const footer = `-----END ${match[1]}-----`
    const end = text.indexOf(footer, blocks.lastIndex)
    blocks.lastIndex = end < 0 ? text.length : end + footer.length
    add(match.index, blocks.lastIndex, 'SEGREDO')
  }

  // Localize a chave primeiro. Avance sobre o valor uma única vez, inclusive
  // em entradas contendo aspas escapadas, espaços ou milhares de separadores.
  const assignments = /(?<![\p{L}\p{N}])((?:[a-z]+[_-]?)?token|(?:api|access|private|secret|signing)[_-]?key|(?:client[_-]?)?secret|pass(?:word|wd|phrase)?|pwd|senha|authorization|auth|(?:set-)?cookie|session[_-]?id|(?<=[?&])(?:key|sig|signature))["']?[ \t]*(?::=|=>|[:=])[ \t]*|--(?:password|token|api-key|secret)[ \t]+/giu
  const nextField = /[&,;][\w.-]{1,80}=/y
  while ((match = assignments.exec(text))) {
    let start = assignments.lastIndex
    const key = match[1]?.toLowerCase()
    const quote = text[start]
    const quoted = quote === '"' || quote === "'" || quote === '`'
    if (quoted) start++
    const scheme = /(?:bearer|basic|token)[ \t]+/iy
    scheme.lastIndex = start
    const hasScheme = scheme.test(text)
    if (hasScheme) start = scheme.lastIndex
    const header = key?.endsWith('cookie') || (key === 'authorization' && !hasScheme)
    let end = start
    while (end < text.length && (quoted || !/[\r\n]/.test(text[end]))) {
      if (quoted) {
        if (text[end] === quote) break
        if (text[end] === '\\' && end + 1 < text.length) end++
      } else if (!header) {
        nextField.lastIndex = end
        if (/\s/.test(text[end]) || nextField.test(text)) break
      }
      end++
    }
    if (!quoted) {
      const trailing = header ? /[ \t]/ : /[,;}"'`)]/
      while (end > start && trailing.test(text[end - 1])) end--
    }
    if (end > start && !protectedValue.test(text.slice(start, end))) add(start, end, 'SEGREDO')
    assignments.lastIndex = end
  }

  const urlSeparators = new Set()
  for (const m of text.matchAll(/\b[a-z][a-z0-9+.-]{0,23}:\/\/([^\s/@?#<>]+)@/gi)) {
    const at = m.index + m[0].length - 1
    urlSeparators.add(at)
    if (!protectedValue.test(m[1])) add(at - m[1].length, at, 'SEGREDO')
  }
  for (const m of text.matchAll(/\bbearer[ \t]+([\w.+~\-/]+=*)/gi)) {
    const end = m.index + m[0].length
    add(end - m[1].length, end, 'SEGREDO')
  }
  for (const m of text.matchAll(/\b(?:eyJ[\w-]+\.[\w-]+\.[\w-]+|(?:gh[pousr]_|github_pat_|sk-|[rs]k_(?:test|live)_|xox[baprs]-|AIza)[\w-]{12,}|(?:AKIA|ASIA)[A-Z0-9]{16})/g)) {
    add(m.index, m.index + m[0].length, 'SEGREDO')
  }
  return urlSeparators
}

function scan(text, limit) {
  validateText(text, limit)
  const matches = []
  function add(start, end, type) {
    if (matches.length >= rangeLimit * 5) throw tooMany()
    matches.push({start, end, type, label: labels[type]})
  }
  function find(pattern, type, accept = () => true) {
    for (const m of text.matchAll(pattern)) {
      if (accept(m[0], m.index)) add(m.index, m.index + m[0].length, type)
    }
  }

  const urlSeparators = scanSecrets(text, add)
  find(/(?<![\p{L}\p{M}\p{N}._%+-]'?)[\p{L}\p{M}\p{N}._%+-]+(?:'[\p{L}\p{M}\p{N}._%+-]+)*@(?:[\p{L}\p{M}\p{N}-]+\.)+(?:[\p{L}\p{M}]{2,}|xn--[\w-]+)(?![\p{L}\p{M}\p{N}-])/giu,
    'EMAIL', (address, index) => !urlSeparators.has(index + address.indexOf('@')))
  find(/(?<!\d|\d\.)\d{1,3}(?:\.\d{1,3}){3}(?!\d|\.\d)/g, 'IP', validIPv4)
  for (const m of text.matchAll(/[a-f\d:.]{2,}/gi)) {
    if (!m[0].includes(':') || m[0].length > 48) continue
    let address = m[0].replace(/\.$/, '')
    let start = m.index
    if (start && /[\w]/.test(text[start - 1])) {
      const prefix = address.match(/^[a-f\d]*:(?!:)/i)?.[0]
      if (!prefix) continue
      address = address.slice(prefix.length)
      start += prefix.length
    }
    if (validIPv6(address)) {
      const zone = /%[a-z\d_.-]{1,64}/iy
      zone.lastIndex = start + address.length
      add(start, zone.test(text) ? zone.lastIndex : start + address.length, 'IP')
    }
  }
  find(/(?<![\da-f])[\da-f]{2}([:-])(?:[\da-f]{2}\1){4}[\da-f]{2}(?![\da-f])/gi, 'MAC')
  find(/(?<!\d)\d{3}\.\d{3}\.\d{3}-\d{2}(?!\d)/g, 'CPF')
  find(/(?<!\d)\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}(?!\d)/g, 'CNPJ')
  for (const m of text.matchAll(/(?<!\d)(?:\d{11}|\d{14})(?!\d)/g)) {
    const type = m[0].length === 11 ? 'CPF' : 'CNPJ'
    const prefix = text.slice(Math.max(0, m.index - 20), m.index)
    if (validDocument(m[0]) || new RegExp(`\\b${type}["']?\\s*[:=]?\\s*["']?$`, 'i').test(prefix)) {
      add(m.index, m.index + m[0].length, type)
    }
  }
  find(/(?<!\d)(?:\+?55[ -]?)?(?:\([1-9]\d\)|[1-9]\d)[ -]?(?:\d{4,5}-|(?:9\d{4}|[2-5]\d{3}) ?)(?:\d{4})(?!\d)/g, 'TELEFONE',
    (value, index) => !/^\d{10}$/.test(value) ||
      /\b(?:telefone|tel|fone|celular|cel|whatsapp|phone|contato)["']?\s*[:=]?\s*["']?$/i.test(text.slice(Math.max(0, index - 24), index)))
  // A busca sem consumo evita que outro número antes do cartão roube o
  // primeiro grupo de dígitos quando os campos estão separados por espaços.
  const cards = /(?<!\d)(?=(\d{13,19}|\d{4}(?:[ -]\d{4}){3}|\d{4}[ -]\d{6}[ -]\d{5})(?!\d))/g
  for (const m of text.matchAll(cards)) {
    if (validCard(m[1].replace(/\D/g, ''))) add(m.index, m.index + m[1].length, 'CARTAO')
  }

  // Uma credencial pode conter um e-mail ou um IP. Cubra a união completa e
  // apresente uma única decisão, com prioridade para o tipo mais específico.
  const priority = ['SEGREDO', 'EMAIL', 'CNPJ', 'CPF', 'CARTAO', 'TELEFONE', 'IP', 'MAC']
  const result = []
  matches.sort((a, b) => a.start - b.start)
  for (const m of matches) {
    const last = result.at(-1)
    if (last && m.start < last.end) {
      last.end = Math.max(last.end, m.end)
      if (priority.indexOf(m.type) < priority.indexOf(last.type)) {
        last.type = m.type
        last.label = m.label
      }
    } else {
      if (result.length >= rangeLimit) throw tooMany()
      result.push(m)
    }
  }
  return result
}

function replaceRanges(text, ranges) {
  validateText(text, textLimit)
  if (!Array.isArray(ranges)) throw new TypeError('Seleção inválida.')
  if (ranges.length > rangeLimit) throw tooMany()
  const sorted = ranges.map(r => ({start: r?.start, end: r?.end, type: r?.type ?? 'MANUAL'}))
    .sort((a, b) => a.start - b.start)
  const reserved = new Set(text.match(placeholder))
  const mappings = new Map()
  const output = []
  let cursor = 0
  for (const {start, end, type} of sorted) {
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < cursor ||
      end <= start || end > text.length || typeof type !== 'string' || !Object.hasOwn(labels, type) ||
      /[\udc00-\udfff]/.test(text.charAt(start) + text.charAt(end))) {
      throw new RangeError('Marcação inválida ou sobreposta. Reveja os limites do trecho.')
    }
    if (!mappings.has(type)) mappings.set(type, {next: 1, tokens: new Map()})
    const map = mappings.get(type)
    const value = text.slice(start, end)
    if (!map.tokens.has(value)) {
      let id
      do {
        id = `[${type}_${String(map.next++).padStart(2, '0')}]`
      } while (reserved.has(id))
      map.tokens.set(value, id)
    }
    output.push(text.slice(cursor, start), map.tokens.get(value))
    cursor = end
  }
  output.push(text.slice(cursor))
  return output.join('')
}

// Alguns motores expõem a última cadeia de entrada em RegExp.input até
// o próximo casamento, mesmo depois de a interface descartar o documento.
function clearMatch() {
  /^$/.test('')
}

export function detectText(text) {
  try { return scan(text, textLimit) }
  finally { clearMatch() }
}

export function sanitizeText(text, ranges) {
  try { return replaceRanges(text, ranges) }
  finally { clearMatch() }
}

// Releitura da saída em si, sem confiar nas marcações feitas no original.
export function verifyText(output) {
  try { return scan(output, textLimit + 20 * rangeLimit) }
  finally { clearMatch() }
}
