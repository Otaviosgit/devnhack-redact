// Perfil ZIP clássico de um volume, PKWARE APPNOTE §§4.3 e 4.4.
// "complete" só descreve a leitura do índice e dos cabeçalhos. Nunca inflamos
// conteúdo, seguimos links, verificamos assinaturas ou devolvemos nomes.
const MiB = 1024 * 1024
const messages = {
  structure: ['limit', 'Estrutura ZIP inconclusiva', 'Registros ausentes, divergentes ou fora de ordem impedem conferir o índice. Não extraia antes de confirmar a origem.'],
  unsupported: ['limit', 'Variante de ZIP não suportada', 'A leitura se limita ao ZIP clássico em um volume. ZIP64, vários volumes e alguns campos especiais podem ocultar informações.'],
  budget: ['limit', 'Limite da inspeção de ZIP', 'A leitura foi interrompida pelo tamanho do arquivo, do índice, dos nomes ou pela quantidade de entradas.'],
  encrypted: ['limit', 'Indício de criptografia no ZIP', 'Um campo indica proteção dos dados. A inspeção é parcial. Não use uma senha recebida de origem desconhecida.'],
  encoding: ['limit', 'Nomes internos ambíguos', 'Há nomes com representação alternativa ou codificação não reconhecida. A extensão exibida pode variar entre aplicativos.'],
  path: ['danger', 'Caminho de extração suspeito', 'Há um caminho absoluto, referência à pasta superior ou nome especial. Evite extrair o pacote.'],
  symlink: ['warning', 'Link simbólico no ZIP', 'Um item pode redirecionar a extração a outro local. Confirme a origem antes de extrair.'],
  disguised: ['danger', 'Nome interno enganoso', 'Há caracteres invisíveis, controle da ordem de leitura ou extensão dupla que pode disfarçar um programa. Não abra o item.'],
  executable: ['warning', 'Possível programa, script ou atalho no ZIP', 'A extensão de um item permite executar ações no dispositivo. Confira se o programa era esperado.'],
  nested: ['warning', 'Arquivo compactado dentro de outro', 'O índice indica outro pacote ou imagem de disco. Os níveis internos não foram inspecionados.'],
  growth: ['warning', 'Expansão elevada declarada', 'A extração pode consumir muita memória ou espaço. Evite descompactar sem confirmar os tamanhos e a origem.'],
  macro: ['warning', 'Possíveis macros do Office', 'Um nome interno indica um projeto VBA ou planilha de macros. Não habilite macros de origem desconhecida.'],
  embedded: ['warning', 'Possível objeto incorporado', 'Há indício de conteúdo incorporado ou de controle ActiveX. Não autorize a execução de componentes desconhecidos.'],
  external: ['warning', 'Possíveis referências externas', 'A estrutura sugere conexões de dados ou vínculos externos. Evite autorizar atualizações de origem desconhecida.'],
  app: ['warning', 'Estrutura de aplicativo', 'O pacote contém nomes associados a um aplicativo Android ou Java. Não instale ou execute sem confirmar a origem.']
}

function finding(key) {
  const [level, title, detail] = messages[key]
  return level === 'limit' ? {level, code:'zip.'+key, title, detail, partial:true} : {level, code:'zip.'+key, title, detail}
}

function examineName(raw, flags, marks, signals) {
  let name
  try {
    name = new TextDecoder('utf-8', {fatal:true, ignoreBOM:true}).decode(raw)
  } catch {
    signals.add('encoding')
    name = new TextDecoder().decode(raw)
  }
  if (!(flags & 0x800) && raw.some(byte => byte > 127)) signals.add('encoding')
  name = name.replaceAll('\\', '/').toLowerCase()
  if (/[\0-\x1f\x7f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/u.test(name)) signals.add('disguised')
  if (/^\/|:|(?:^|\/)\.\. *(?:\/|$)|\0/.test(name)) signals.add('path')
  if (name.endsWith('/')) return

  const base = name.slice(name.lastIndexOf('/') + 1).trimEnd()
  let stop = base.length
  while (stop && '.: '.includes(base[stop - 1])) stop--
  const file = base.slice(0, stop)
  const ext = file.lastIndexOf('.')
  if (ext >= 0 && /^(?:exe|com|scr|pif|msi|msix|msp|appx|dll|sys|cpl|bat|cmd|sh|command|ps1|psm1|vbs?|vbe|js|jse|mjs|hta|wsh|wsf|lnk|url|scf|desktop|reg|apk|jar|class|dex|pkg|dmg|appimage|py|chm)$/.test(file.slice(ext + 1))) {
    signals.add('executable')
    if (/\.(?:pdf|txt|csv|rtf|docx?|xlsx?|pptx?|png|jpe?g|gif|mp[34]|zip) *$/.test(file.slice(0, ext))) signals.add('disguised')
  }
  if (/\.(?:zip|7z|rar|gz|bz2|tar|tgz|xz|zst|cab|iso|img|vhdx?|docm|xlsm|pptm)$/.test(file)) signals.add('nested')
  if (/(?:^|\/)vbaproject\.bin$|^xl\/macrosheets\//.test(name)) signals.add('macro')
  if (/^(?:word|xl|ppt)\/(?:embeddings|activex)\//.test(name)) signals.add('embedded')
  if (/^xl\/(?:externallinks\/|connections\.xml$)/.test(name)) signals.add('external')

  // O estado contém somente marcadores de formato.
  if (name === '[content_types].xml') marks.types = true
  if (name === 'word/document.xml') marks.word = true
  if (name === 'xl/workbook.xml') marks.excel = true
  if (name === 'ppt/presentation.xml') marks.ppt = true
  if (name === 'androidmanifest.xml') marks.android = true
  if (name === 'resources.arsc' || /^classes\d*\.dex$/.test(name)) marks.dex = true
  if (name === 'meta-inf/manifest.mf') marks.manifest = true
  if (name.endsWith('.class')) marks.java = true
}

function format(marks, signals) {
  const macro = signals.has('macro')
  if ([marks.word, marks.excel, marks.ppt, marks.android && marks.dex, marks.java && marks.manifest].filter(Boolean).length > 1) {
    signals.add('structure')
    return 'zip'
  }
  if (marks.android && marks.dex) {
    signals.add('app')
    return 'apk'
  }
  if (marks.manifest && marks.java) {
    signals.add('app')
    return 'jar'
  }
  if (marks.types) {
    if (marks.word) return macro ? 'docm' : 'docx'
    if (marks.excel) return macro ? 'xlsm' : 'xlsx'
    if (marks.ppt) return macro ? 'pptm' : 'pptx'
  }
  return 'zip'
}

function inspect(bytes, signals) {
  function requireField(condition, reason = 'structure') {
    if (!condition) throw new Error(reason)
  }
  requireField(bytes instanceof Uint8Array && bytes.length >= 22)
  requireField(bytes.length <= 64 * MiB, 'budget')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
  const u16 = p => view.getUint16(p, true)
  const u32 = p => view.getUint32(p, true)
  const max32 = 0xffffffff
  let end = -1
  // O comentário do fim do diretório ocupa no máximo 65.535 bytes.
  for (let p = bytes.length - 22; p >= Math.max(0, bytes.length - 22 - 65535); p--) {
    if (u32(p) === 0x06054b50 && p + 22 + u16(p + 20) === bytes.length) {
      requireField(end === -1)
      end = p
    }
  }
  requireField(end >= 0)
  const count = u16(end + 10), size = u32(end + 12), start = u32(end + 16)
  requireField(!u32(end + 4) && count === u16(end + 8) && count !== 65535 &&
    size !== max32 && start !== max32 && !(end >= 20 && u32(end - 20) === 0x07064b50), 'unsupported')
  requireField(count <= 4096 && size <= 8 * MiB, 'budget')
  requireField(start + size === end && size >= 46 * count)

  let extraFields = 0
  function extra(p, length) {
    const stop = p + length
    while (p < stop) {
      requireField(++extraFields <= 32768, 'budget')
      requireField(p + 4 <= stop)
      const type = u16(p)
      if (type === 1) signals.add('unsupported') // ZIP64
      if (type === 0x7075) signals.add('encoding') // Info-ZIP Unicode Path
      if (type === 0x9901) signals.add('encrypted')
      p += 4 + u16(p + 2)
      requireField(p <= stop)
    }
  }

  let p = start, nameBytes = 0, total = 0, compressed = 0
  const marks = Object.create(null), ranges = []
  for (let n = 0; n < count; n++) {
    requireField(p + 46 <= end && u32(p) === 0x02014b50)
    const flags = u16(p + 8), method = u16(p + 10), crc = u32(p + 16)
    const packed = u32(p + 20), unpacked = u32(p + 24)
    const length = u16(p + 28), extraLength = u16(p + 30), local = u32(p + 42)
    const name = p + 46, next = name + length + extraLength + u16(p + 32)
    requireField(next <= end && length > 0)
    nameBytes += length
    requireField(length <= 4096 && nameBytes <= 2 * MiB, 'budget')
    requireField(u16(p + 34) === 0 && ![packed, unpacked, local].includes(max32), 'unsupported')
    const encrypted = (flags & 0x2041) || method === 99
    if (encrypted) signals.add('encrypted')
    if (![0, 8, 99].includes(method)) signals.add('unsupported')
    if ([3, 19].includes(bytes[p + 5]) && (u16(p + 40) & 0xf000) === 0xa000) signals.add('symlink')
    const raw = bytes.subarray(name, name + length)
    examineName(raw, flags, marks, signals)
    extra(name + length, extraLength)
    total += unpacked
    compressed += packed
    if (unpacked >= 16 * MiB && unpacked >= 200 * packed) signals.add('growth')

    // Confira o cabeçalho local e a posição final sem tocar no corpo comprimido.
    requireField(local + 30 <= start && u32(local) === 0x04034b50)
    requireField(u16(local + 6) === flags && u16(local + 8) === method && u16(local + 26) === length)
    const extraStart = local + 30 + length, padding = u16(local + 28)
    let until = extraStart + padding + packed
    requireField(until <= start && raw.every((byte, i) => byte === bytes[local + 30 + i]))
    extra(extraStart, padding)
    requireField(method !== 0 || encrypted || packed === unpacked)
    if (flags & 8) {
      requireField([0, crc].includes(u32(local + 14)) && [0, packed].includes(u32(local + 18)) && [0, unpacked].includes(u32(local + 22)))
      requireField(until + 12 <= start)
      if (u32(until) === 0x08074b50) until += 4
      requireField(until + 12 <= start && u32(until) === crc && u32(until + 4) === packed && u32(until + 8) === unpacked)
      until += 12
    } else {
      requireField(u32(local + 14) === crc && u32(local + 18) === packed && u32(local + 22) === unpacked)
    }
    ranges.push([local, until])
    p = next
  }
  requireField(p === end)
  if (total >= 512 * MiB || (total >= 16 * MiB && total >= 200 * compressed)) signals.add('growth')
  const kind = format(marks, signals)
  // O índice pode vir em qualquer ordem. Sobreposições e lacunas exigem cautela.
  let cursor = 0
  for (const [from, to] of ranges.sort((a, b) => a[0] - b[0])) {
    requireField(from === cursor)
    cursor = to
  }
  if (kind === 'apk' && cursor < start) signals.add('unsupported') // Pode haver bloco de assinatura do APK.
  else requireField(cursor === start)
  return {kind, count}
}

export function inspectZip(bytes) {
  const signals = new Set()
  let result = {kind:'zip', count:null}
  try {
    result = inspect(bytes, signals)
  } catch (e) {
    signals.add(Object.hasOwn(messages, e.message) ? e.message : 'structure')
  } finally {
    // Descarte a última cadeia também nos motores que expõem RegExp.input.
    void /^$/.test('')
  }
  const findings = [...signals].map(finding)
  return {...result, findings, complete: !findings.some(f => f.partial)}
}
