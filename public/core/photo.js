import { imageByteLimit, readImageStructure } from './image-input.js'

// A ficha conserva categorias, dimensões e orientação. Somente o painel
// local pode solicitar datas válidas à parte. Nomes e coordenadas não saem.
const extensions = { PNG: ['png'], JPEG: ['jpg', 'jpeg', 'jfif', 'jpe', 'jif', 'jfi'], WebP: ['webp'] }
const keys = ['orientation', 'capture', 'offset', 'modified', 'gps', 'device', 'author', 'software', 'thumbnail']
const opaque = new Set(['XMP', 'IPTC / APP13', 'APP0', 'APP1', 'Outros blocos', 'Comentário', 'ICC', 'Notas do fabricante'])

function signature(b) {
  if (b[0] === 255 && b[1] === 216 && b[2] === 255) return 'JPEG'
  if ([137,80,78,71,13,10,26,10].every((v, i) => b[i] === v)) return 'PNG'
  if (String.fromCharCode(...b.subarray(0, 4), ...b.subarray(8, 12)) === 'RIFFWEBP') return 'WebP'
  return null
}

function dayValid(year, month, day) {
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  return year > 0 && day > 0 && day <= [0,31,leap ? 29 : 28,31,30,31,30,31,31,30,31,30,31][month]
}

function dateValid(s) {
  const m = /^(\d{4}):(\d\d):(\d\d) ([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.exec(s)
  return m && dayValid(+m[1], +m[2], +m[3])
}

// Lê a estrutura de uma única prévia, sem decodificar a imagem ou seguir
// outras prévias dentro dela. Um par de marcadores sozinho não basta.
function jpegThumbnail(data, start, length) {
  if (!(start >= 8 && length > 4 && length <= 256 * 1024 && start + length <= data.length)) return false
  const bytes = data.subarray(start, start + length)
  if (signature(bytes) !== 'JPEG') return false
  try {
    return readImageStructure(bytes, { inspectOnly: true, add() {}, exif() {} }).format === 'JPEG'
  } catch {
    return false
  }
}

// TIFF clássico. Só visita IFD0 e três diretórios conhecidos, sem recursão.
// Não segue links proprietários nem interpreta MakerNote ou XML.
function readExif(data, report) {
  const { mark, gap, add } = report
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const order = view.getUint16(0)
  const le = order === 0x4949
  const short = at => view.getUint16(at, le)
  const long = at => view.getUint32(at, le)
  const requireField = ok => { if (!ok) throw new RangeError() }
  requireField((le || order === 0x4d4d) && short(2) === 42)
  const directories = []
  const overlaps = (start, end) => directories.some(([a, b]) => start < b && end > a)
  function directory(start) {
    requireField(start >= 8)
    const count = short(start)
    const end = start + 2 + 12 * count
    report.remaining -= count
    requireField(report.remaining >= 0 && end + 4 <= data.length && !overlaps(start, end + 4))
    directories.push([start, end + 4])
    const tags = new Map()
    for (let at = start + 2; at < end; at += 12) {
      const id = short(at)
      if (tags.has(id)) {
        gap('Há campos EXIF duplicados. A leitura pode ser ambígua.')
        throw new RangeError()
      }
      tags.set(id, { type: short(at + 2), count: long(at + 4), at: at + 8 })
    }
    return { tags, next: long(end) }
  }
  function value(tag, type, size) {
    if (!tag || tag.type !== type || tag.count !== size) return null
    const bytes = size * (type === 5 ? 8 : 1)
    const at = bytes <= 4 ? tag.at : long(tag.at)
    if (at < 8 || at + bytes > data.length || (bytes > 4 && overlaps(at, at + bytes))) return null
    return at
  }
  function integer(tag) {
    return tag?.type === 4 && tag.count === 1 ? long(tag.at) : null
  }
  function text(tag, size) {
    const at = value(tag, 2, size)
    if (at === null || data[at + size - 1] !== 0) return ''
    return String.fromCharCode(...data.subarray(at, at + size - 1))
  }
  function record(key, ok) {
    mark(key, ok ? 'read' : 'unavailable')
    if (!ok) gap('Um campo EXIF está incompleto ou usa uma representação não suportada.')
  }
  function privateText(tag, key) {
    if (!tag) return
    const at = value(tag, 2, tag.count)
    // Basta saber se há conteúdo. Não materializa a cadeia de caracteres.
    record(key, at !== null && tag.count >= 2 && data[at + tag.count - 1] === 0 &&
      data.subarray(at, at + Math.min(tag.count, 64)).some(n => n > 32))
  }
  function coordinate(tags, id, references, max) {
    const ref = text(tags.get(id), 2)
    const at = value(tags.get(id + 1), 5, 3)
    if (at === null || !ref || !references.includes(ref)) return false
    const component = n => {
      const denominator = long(at + n + 4)
      return denominator ? long(at + n) / denominator : NaN
    }
    const d = component(0), m = component(8), s = component(16)
    return m < 60 && s < 60 && d + m / 60 + s / 3600 <= max
  }

  const { tags, next } = directory(long(4))
  const rotation = tags.get(0x0112)
  if (rotation) {
    const n = short(rotation.at)
    if (rotation.type === 3 && rotation.count === 1 && n >= 1 && n <= 8) report.orientation(n)
    else record('orientation', false)
  }
  privateText(tags.get(0x010f), 'device')
  privateText(tags.get(0x0110), 'device')
  privateText(tags.get(0x0131), 'software')
  privateText(tags.get(0x013b), 'author')
  privateText(tags.get(0x8298), 'author')
  function timestamp(key, tag) {
    if (!tag) return
    const offset = key === 'offset'
    const raw = text(tag, offset ? 7 : 20)
    const valid = offset ? /^[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00)$/.test(raw) : dateValid(raw)
    record(key, valid)
    if (valid) report.timestamp?.(key, raw)
  }
  timestamp('modified', tags.get(0x0132))
  if (tags.has(0x02bc)) add('XMP')
  if (tags.has(0x8769)) {
    const exif = directory(integer(tags.get(0x8769))).tags
    timestamp('capture', exif.get(0x9003))
    timestamp('offset', exif.get(0x9011))
    privateText(exif.get(0xa430), 'author')
    privateText(exif.get(0xa431), 'device')
    if (exif.has(0x927c)) add('Notas do fabricante')
  }
  if (tags.has(0x8825)) {
    mark('gps', 'declared')
    const gps = directory(integer(tags.get(0x8825))).tags
    if (coordinate(gps, 1, 'NS', 90) && coordinate(gps, 3, 'EW', 180)) mark('gps', 'read')
    else gap('Há uma referência GPS, mas não foi possível confirmar o par de coordenadas.')
  }
  if (!next) return
  add('IFD adicional')
  const preview = directory(next)
  const start = integer(preview.tags.get(0x0201)), length = integer(preview.tags.get(0x0202))
  if (!overlaps(start, start + length) && jpegThumbnail(data, start, length)) {
    mark('thumbnail', 'read')
  } else {
    if (preview.tags.has(0x0201) || preview.tags.has(0x0202)) mark('thumbnail', 'declared')
    else mark('thumbnail', 'inferred')
    gap('O diretório adicional pode conter uma prévia. Não foi possível confirmar uma miniatura JPEG de até 256 KiB.')
  }
  if (preview.next) gap('Há mais diretórios EXIF que não foram lidos.')
}

export async function inspectPhoto(file, { signal, timestamp } = {}) {
  signal?.throwIfAborted()
  if (!(file instanceof Blob) || !file.size) return null
  const first = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  signal?.throwIfAborted()
  const format = signature(first)
  if (!format) return null
  const name = file.name || ''
  const dot = name.lastIndexOf('.')
  const ext = dot < 0 || dot === name.length - 1 ? null : name.slice(dot + 1, dot + 6).toLowerCase()
  const matchesExtension = ext === null ? null : extensions[format].includes(ext)
  const result = {
    format, width: null, height: null, matchesExtension,
    extension: matchesExtension ? ext : null, orientation: null, fields: {}
  }
  const limits = new Set(), groups = new Set()
  const gap = message => limits.add(message)
  const add = label => groups.add(label)
  let incomplete = false, exifSeen = false
  const mark = (key, state) => {
    if (result.fields[key] !== 'read') result.fields[key] = state
  }
  const info = {
    inspectOnly: true, add, mark, gap, timestamp, remaining: 4096,
    orientation(n) {
      result.orientation = n
      mark('orientation', 'read')
    },
    exif(data) {
      if (exifSeen) {
        incomplete = true
        gap('Há mais de um bloco EXIF. Só o primeiro foi inspecionado.')
        return
      }
      exifSeen = true
      try {
        readExif(data, info)
      } catch {
        incomplete = true
        gap('EXIF incompleto, inválido ou além do limite de 4.096 entradas.')
      }
    },
    jfif(data) {
      if (data.length < 14 || !data[12] !== !data[13]) {
        mark('thumbnail', 'unavailable')
        gap('O bloco JFIF não contém dimensões válidas para a prévia.')
        return
      }
      const pixels = data[12] * data[13]
      if (!pixels) return
      if (14 + 3 * pixels <= data.length) mark('thumbnail', 'read')
      else {
        mark('thumbnail', 'declared')
        gap('O tamanho declarado da miniatura JFIF excede os bytes disponíveis.')
      }
    },
    pngTime(data) {
      if (data.length === 7 && dayValid(data[0] * 256 + data[1], data[2], data[3]) &&
          data[4] < 24 && data[5] < 60 && data[6] <= 60) mark('modified', 'read')
      else {
        mark('modified', 'unavailable')
        gap('O campo de modificação do PNG está incompleto ou inválido.')
      }
    },
    pngText(type, data) {
      const end = data.subarray(0, 80).indexOf(0)
      const keyword = end > 0 ? String.fromCharCode(...data.subarray(0, end)).toLowerCase() : ''
      // Texto reconstruído não comprova o tipo ou a origem do campo da captura.
      if (type === 'iTXt' && keyword.startsWith('redact img.')) {
        const name = keyword.split('.').at(-1)
        const key = ({make:'device',model:'device',author:'author',creator:'author',copyright:'author',
          software:'software',modified:'modified',capture:'capture',offset:'offset'})[name]
        if (keys.includes(key)) mark(key,'declared')
        gap('O PNG contém textos declarados. Confira os campos individuais na ficha detalhada.')
        return
      }
      const key = ['author', 'autor', 'copyright'].includes(keyword) ? 'author' :
        keyword === 'software' ? 'software' : null
      if (key && type === 'tEXt' && data.length > end + 1) mark(key, 'read')
      else {
        if (key) mark(key, 'declared')
        gap('Há texto PNG não interpretado. Nenhum campo comprimido foi expandido.')
      }
    }
  }
  if (file.size > imageByteLimit) {
    incomplete = true
    gap('Acima de 40 MiB, a ficha confere apenas a assinatura e a extensão.')
  } else {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      signal?.throwIfAborted()
      const { width, height } = await readImageStructure(bytes, info)
      result.width = width
      result.height = height
      if (format === 'WebP' && String.fromCharCode(...bytes.subarray(12, 16)) === 'VP8X' &&
          ((bytes[20] & 8 && !exifSeen) || (bytes[20] & 4 && !groups.has('XMP')))) {
        incomplete = true
        gap('O WebP declara metadados que não foram localizados.')
      }
    } catch {
      incomplete = true
      gap('A leitura da estrutura não terminou. A imagem pode ser incompleta, animada ou incompatível com os limites do editor.')
    }
  }
  signal?.throwIfAborted()
  const skipped = [...groups].filter(label => opaque.has(label))
  if (skipped.length) gap('Conteúdo interno não interpretado em ' + skipped.join(', ') + '.')
  for (const key of keys) result.fields[key] ??= incomplete ? 'unavailable' : 'absent'
  return { ...result, groups: [...groups], partial: limits.size > 0, limits: [...limits] }
}
