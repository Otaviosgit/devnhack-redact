import { chunks, readRows } from './png.js'

export const imageByteLimit = 40 * 1024 * 1024
const MAX_PIXELS = 12 * 1024 * 1024

function valid(condition) {
  if (!condition) throw new Error('Estrutura de imagem inválida ou incompleta.')
}

export function dimensions(w, h) {
  valid(Number.isInteger(w) && Number.isInteger(h) && w > 0 && h > 0)
  if (w > 8192 || h > 8192 || w * h > MAX_PIXELS) {
    throw new Error('A imagem excede 8.192 px por lado ou 12.582.912 pixels no total.')
  }
}

function still() {
  throw new Error('Animações não são aceitas. Use uma imagem estática em PNG, JPEG ou WebP.')
}

function tag(data, at = 0, n = 4) {
  return String.fromCharCode(...data.subarray(at, at + n))
}

function dataView(data) {
  return new DataView(data.buffer, data.byteOffset, data.length)
}

// Só classifica os tipos conhecidos, sem coletar nomes, coordenadas ou datas.
// Lê o valor de orientação porque ele afeta os pixels visíveis.
function inspectExif(raw, info) {
  info.add('EXIF', 'Dados do arquivo e da captura')
  const data = tag(raw, 0, 6) === 'Exif\0\0' ? raw.subarray(6) : raw
  if (info.inspectOnly) return info.exif(data)
  const view = dataView(data)
  const order = tag(data, 0, 2)
  const le = order === 'II'
  const short = pos => view.getUint16(pos, le)
  const long = pos => view.getUint32(pos, le)
  const incomplete = () => info.warn('EXIF incompleto. Confira a orientação da imagem.')
  if (data.length < 8 || (!le && order !== 'MM') || short(2) !== 42) return incomplete()
  const ifd = long(4)
  if (ifd < 8 || ifd + 2 > data.length) return incomplete()
  const count = short(ifd)
  if (count > 4096 || ifd + 2 + count * 12 > data.length) return incomplete()
  for (let i = 0; i < count; i++) {
    const pos = ifd + 2 + 12 * i
    switch (short(pos)) {
      case 0x0112: {
        const value = short(pos + 8)
        if (short(pos + 2) !== 3 || long(pos + 4) !== 1 || value < 1 || value > 8) {
          incomplete()
          break
        }
        if (info.orientation && value !== info.orientation) throw new Error('Orientação EXIF ambígua.')
        info.orientation = value
        info.add('Orientação', 'Aplicada aos pixels da cópia')
        break
      }
      case 0x8825: info.add('GPS', 'Referência a dados de localização'); break
      case 0x010f: case 0x0110: info.add('Dispositivo', 'Marca ou modelo'); break
      case 0x0131: info.add('Software', 'Aplicativo de origem'); break
      case 0x0132: info.add('Data', 'Data ou hora do arquivo'); break
      case 0x013b: case 0x8298: info.add('Autoria', 'Autor ou direitos'); break
      case 0x02bc: info.add('XMP', 'Propriedades incorporadas'); break
    }
  }
  const next = ifd + 2 + count * 12
  if (next + 4 <= data.length && long(next)) info.add('IFD adicional', 'Pode conter miniatura')
}

async function parsePNG(bytes, info) {
  let width, height, color, depth, interlace, palette = 0, ended = false, transparency = false
  const parts = [bytes.subarray(0, 8)], content = []
  for (const { type, data, start, end } of chunks(bytes)) {
    if (!width && type !== 'IHDR') valid(false)
    if (type !== 'IDAT' && content.length) ended = true
    switch (type) {
      case 'IHDR': {
        valid(!width && data.length === 13)
        const view = dataView(data)
        width = view.getUint32(0)
        height = view.getUint32(4)
        dimensions(width, height)
        depth = data[8]
        color = data[9]
        interlace = data[12]
        const allowed = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] }
        valid(allowed[color]?.includes(depth) && !data[10] && !data[11] && interlace <= 1)
        if (color === 4 || color === 6) info.alpha = true
        break
      }
      case 'acTL': case 'fcTL': case 'fdAT': still(); break
      case 'PLTE':
        valid(!palette && !content.length && color !== 0 && color !== 4)
        palette = data.length / 3
        valid(Number.isInteger(palette) && palette > 0 && palette <= (color === 3 ? 2 ** depth : 256))
        break
      case 'tRNS':
        valid(!transparency && !content.length)
        valid((color === 3 && data.length && data.length <= palette) ||
          (color === 2 && data.length === 6) || (color === 0 && data.length === 2))
        info.alpha = transparency = true
        break
      case 'IDAT':
        valid(!ended && (color !== 3 || palette > 0))
        content.push(data)
        break
      case 'IEND': valid(content.length); break
      case 'eXIf': inspectExif(data, info); continue
      case 'iTXt': case 'tEXt': case 'zTXt':
        if (tag(data, 0, 17) === 'XML:com.adobe.xmp') info.add('XMP', 'Propriedades incorporadas')
        else {
          info.add('Texto PNG', 'Campos textuais ou comentários')
          info.pngText?.(type, data)
        }
        continue
      case 'tIME':
        info.add('Data', 'Data ou hora do arquivo')
        info.pngTime?.(data)
        continue
      case 'pHYs': info.add('Resolução', 'Densidade de pixels'); continue
      case 'iCCP': info.add('ICC', 'Perfil de cor incorporado'); break
      case 'sRGB': case 'gAMA': case 'cHRM':
        info.add('Cor', 'Parâmetros de reprodução')
        break
      default:
        valid(/^[a-z]/.test(type))
        info.add('Outros blocos', 'Campos opcionais do PNG')
        continue
    }
    parts.push(bytes.subarray(start, end))
  }
  if (info.inspectOnly) return { format: 'PNG', width, height }
  const adam7 = [[0,0,8,8], [4,0,8,8], [0,4,4,8], [2,0,4,4],
    [0,2,2,4], [1,0,2,2], [0,1,1,2]]
  const bits = [1, 0, 3, 1, 2, 0, 4][color] * depth
  const passes = (interlace ? adam7 : [[0,0,1,1]])
    .filter(([x,y]) => x < width && y < height)
    .map(([x,y,dx,dy]) => ({
      stride: 1 + Math.ceil(Math.ceil((width - x) / dx) * bits / 8),
      height: Math.ceil((height - y) / dy)
    }))
  await readRows(new Blob(content), passes)
  return { format: 'PNG', width, height, blob: new Blob(parts, { type: 'image/png' }) }
}

function parseJPEG(bytes, info) {
  const view = dataView(bytes)
  const parts = [bytes.subarray(0, 2)]
  let width, height, scan = false, pos = 2
  for (let count = 0; count < 8192; count++) {
    const start = pos
    valid(bytes[pos++] === 255)
    while (bytes[pos] === 255) pos++
    const id = bytes[pos++]
    if (id === 0xd9) {
      valid(width && scan && pos === bytes.length)
      if (info.inspectOnly) return { format: 'JPEG', width, height }
      parts.push(bytes.subarray(start, pos))
      return { format: 'JPEG', width, height, blob: new Blob(parts, { type: 'image/jpeg' }) }
    }
    valid(id >= 0xc0 && id !== 0xd8 && pos + 2 <= bytes.length)
    const len = view.getUint16(pos)
    valid(len >= 2 && pos + len <= bytes.length)
    const data = bytes.subarray(pos + 2, pos + len)
    pos += len
    if (id === 0xc0 || id === 0xc1 || id === 0xc2) {
      valid(!width && len >= 11)
      height = view.getUint16(pos - len + 3)
      width = view.getUint16(pos - len + 5)
      dimensions(width, height)
      valid(data[0] === 8 && data[5] >= 1 && data[5] <= 4 && len === 8 + data[5] * 3)
    } else if (id === 0xda) {
      valid(width && len >= 8)
      scan = true
      const first = pos
      // Em dados de entropia, FF00 e os marcadores de reinício fazem parte da varredura.
      while (pos < bytes.length) {
        if (bytes[pos] !== 255) pos++
        else if (!bytes[pos + 1] || (bytes[pos + 1] >= 0xd0 && bytes[pos + 1] <= 0xd7)) pos += 2
        else break
      }
      valid(pos > first)
    } else if (id === 0xe0) {
      if (tag(data, 0, 5) === 'JFIF\0') {
        info.add('JFIF', 'Versão e densidade de pixels')
        if (info.inspectOnly) info.jfif?.(data)
        else if (data[12] && data[13]) {
          if (14 + 3 * data[12] * data[13] <= data.length) info.add('Miniatura', 'Prévia incorporada')
          else info.warn('A miniatura JFIF declarada está incompleta.')
        }
      } else info.add('APP0', 'Dados auxiliares do JPEG')
    } else if (id === 0xe1) {
      if (tag(data, 0, 6) === 'Exif\0\0') inspectExif(data, info)
      else if (tag(data, 0, 32).includes('ns.adobe.com/x')) info.add('XMP', 'Propriedades incorporadas')
      else info.add('APP1', 'Dados auxiliares do JPEG')
      continue // Impede que o decodificador aplique a orientação uma segunda vez.
    } else if (id === 0xe2 && tag(data, 0, 12) === 'ICC_PROFILE\0') {
      info.add('ICC', 'Perfil de cor incorporado')
    } else if (id === 0xe2 && tag(data) === 'MPF\0') {
      throw new Error('JPEG com várias imagens não é aceito.')
    } else if (id === 0xee) {
      info.add('Adobe', 'Parâmetros de reprodução')
    } else if (id === 0xed) {
      info.add('IPTC / APP13', 'Campos editoriais ou prévia')
      continue
    } else if (id === 0xfe) {
      info.add('Comentário', 'Texto incorporado')
      continue
    } else if (id >= 0xe0 && id <= 0xef) {
      info.add('Outros blocos', 'Campos opcionais do JPEG')
      continue
    } else if (![0xdb, 0xc4, 0xdd].includes(id)) {
      throw new Error('Este tipo de JPEG não é compatível.')
    }
    parts.push(bytes.subarray(start, pos))
  }
  throw new Error('O JPEG tem blocos demais.')
}

function parseWebP(bytes, info) {
  const view = dataView(bytes)
  valid(view.getUint32(4, true) === bytes.length - 8)
  const head = bytes.slice(0, 12)
  const parts = [head]
  let width, height, extended = false, frame = false, count = 0
  const u24 = i => bytes[i] + bytes[i + 1] * 256 + bytes[i + 2] * 65536
  for (let pos = 12; pos < bytes.length;) {
    valid(pos + 8 <= bytes.length && ++count < 8192)
    const start = pos
    const type = tag(bytes, pos)
    const size = view.getUint32(pos + 4, true)
    const p = pos + 8
    pos = p + size + (size & 1)
    valid(pos <= bytes.length)
    if (type === 'ANIM' || type === 'ANMF') still()
    if (type === 'VP8X') {
      valid(start === 12 && size === 10)
      if (bytes[p] & 2) still()
      width = 1 + u24(p + 4)
      height = 1 + u24(p + 7)
      dimensions(width, height)
      extended = true
      info.alpha = !!(bytes[p] & 16)
      const copy = bytes.slice(start, pos)
      copy[8] &= ~12 // Omitimos EXIF e XMP antes da decodificação.
      parts.push(copy)
      continue
    }
    if (type === 'VP8L' || type === 'VP8 ') {
      let w, h
      valid(!frame)
      if (type === 'VP8L') {
        valid(size >= 5 && bytes[p] === 47)
        const bits = view.getUint32(p + 1, true)
        w = 1 + (bits & 16383)
        h = 1 + ((bits >>> 14) & 16383)
        if (bits & 0x10000000) info.alpha = true
      } else {
        valid(size >= 10 && u24(p + 3) === 0x2a019d)
        w = view.getUint16(p + 6, true) & 16383
        h = view.getUint16(p + 8, true) & 16383
      }
      dimensions(w, h)
      valid(!extended || (width === w && height === h))
      width = w
      height = h
      frame = true
    } else if (type === 'ALPH') {
      valid(extended && !frame)
      info.alpha = true
    } else if (type === 'ICCP') {
      info.add('ICC', 'Perfil de cor incorporado')
    } else {
      if (type === 'EXIF') inspectExif(bytes.subarray(p, p + size), info)
      else if (type === 'XMP ') info.add('XMP', 'Propriedades incorporadas')
      else info.add('Outros blocos', 'Campos opcionais do WebP')
      continue
    }
    parts.push(bytes.subarray(start, pos))
  }
  valid(frame)
  if (info.inspectOnly) return { format: 'WebP', width, height }
  dataView(head).setUint32(4, parts.reduce((n, part) => n + part.length, -8), true)
  return { format: 'WebP', width, height, blob: new Blob(parts, { type: 'image/webp' }) }
}

export function newCanvas(width, height) {
  dimensions(width, height)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true })
  if (!ctx) throw new Error('Memória insuficiente para abrir a imagem.')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  ctx.imageSmoothingEnabled = false
  return canvas
}

// Compartilha as validações do contêiner. Na ficha, não cria Blobs de saída,
// não descomprime os pixels do PNG e não chama o decodificador de imagens.
export function readImageStructure(bytes, info) {
  if (tag(bytes, 1, 3) === 'PNG') return parsePNG(bytes, info)
  if (bytes[0] === 255 && bytes[1] === 216) return parseJPEG(bytes, info)
  if (tag(bytes) === 'RIFF' && tag(bytes, 8) === 'WEBP') return parseWebP(bytes, info)
  throw new Error('Formato incompatível. Escolha PNG, JPEG ou WebP estático.')
}

export async function openImage(file) {
  valid(file instanceof Blob && file.size)
  if (file.size > imageByteLimit) throw new Error('O limite por imagem é 40 MiB.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const fields = new Map(), warnings = new Set()
  const info = {
    add: (label, detail) => fields.set(label, detail),
    warn: message => warnings.add(message)
  }
  const { format, width: w, height: h, blob } = await readImageStructure(bytes, info)
  const orientation = info.orientation || 1
  const width = orientation < 5 ? w : h
  const height = orientation < 5 ? h : w
  const transforms = [null, [1, 0, 0, 1, 0, 0], [-1, 0, 0, 1, w, 0],
    [-1, 0, 0, -1, w, h], [1, 0, 0, -1, 0, h], [0, 1, 1, 0, 0, 0],
    [0, 1, -1, 0, h, 0], [0, -1, -1, 0, h, w], [0, -1, 1, 0, 0, w]]
  const bitmap = await createImageBitmap(blob).catch(() => {
    throw new Error('O navegador não conseguiu decodificar esta imagem.')
  })
  try {
    valid(bitmap.width === w && bitmap.height === h)
    const canvas = newCanvas(width, height)
    const ctx = canvas.getContext('2d')
    ctx.setTransform(...transforms[orientation])
    ctx.drawImage(bitmap, 0, 0)
    ctx.resetTransform()
    if (info.alpha) info.warn('Canal de transparência detectado. A cópia usa fundo branco.')
    const metadata = Array.from(fields, ([label, detail]) => ({ label, detail }))
    return { format, width, height, canvas, metadata, warnings: [...warnings] }
  } finally {
    bitmap.close()
  }
}
