import { dimensions, newCanvas } from './image-input.js'
import { writePNG, verifyPNG } from './png.js'
export { openImage } from './image-input.js'

const base = 0x080a09
const lime = 0xb1ff36
const styles = new Set(['solid', 'matrix', 'glitch', 'terminal', 'devnhack'])

// Tipografia de pixels. As texturas ficam em memória e nunca recebem dados da imagem.
const alphabet = {
  '0': [14, 17, 19, 21, 25, 17, 14], '1': [4, 12, 4, 4, 4, 4, 14],
  '/': [1, 1, 2, 4, 8, 16, 16], '>': [16, 8, 4, 2, 4, 8, 16],
  '#': [10, 10, 31, 10, 31, 10, 10], '_': [0, 0, 0, 0, 0, 0, 31],
  O: [14, 17, 17, 17, 17, 17, 14], C: [14, 17, 16, 16, 16, 17, 14],
  U: [17, 17, 17, 17, 17, 17, 14], L: [16, 16, 16, 16, 16, 16, 31],
  T: [31, 4, 4, 4, 4, 4, 4]
}
const logo = [
  '        ##     ',
  '##      ##   ##',
  ' ###   ##  ### ',
  '   ##  ## ##   ',
  ' ###  ##   ### ',
  '##    ##     ##',
  '     ##        '
]
const tiles = new Map()

function makeTile(style, scale) {
  const key = style + scale
  if (tiles.has(key)) return tiles.get(key)
  const w = { terminal: 60, matrix: 72, glitch: 57, devnhack: 21 }[style]
  const h = { terminal: 11, matrix: 20, glitch: 11, devnhack: 11 }[style]
  const width = w * scale, height = h * scale
  const rgb = new Uint32Array(width * height).fill(base)
  function rect(x, y, dx, dy, color) {
    for (let i = 0; i < dy * scale; i++) {
      const start = (y * scale + i) * width + x * scale
      rgb.fill(color, start, start + dx * scale)
    }
  }
  function letter(ch, x, y, color) {
    alphabet[ch]?.forEach((line, j) => {
      for (let i = 0; i < 5; i++) if (line & (16 >> i)) rect(x + i, y + j, 1, 1, color)
    })
  }
  if (style === 'terminal') {
    Array.from('> OCULTO_').forEach((ch, i) => letter(ch, 3 + i * 6, 2, i === 0 || i === 8 ? lime : 0xe8f8d3))
  } else if (style === 'matrix') {
    Array.from('01/101#0/01#100/#0101/10').forEach((ch, i) => {
      letter(ch, i % 12 * 6, i < 12 ? 1 : 11, [lime, 0x649831, 0x366526, 0x77bf44, 0x1f481f][i % 5])
    })
  } else if (style === 'devnhack') {
    logo.forEach((row, y) => Array.from(row).forEach((ch, x) => {
      if (ch === '#') rect(x + 3, y + 2, 1, 1, lime)
    }))
  } else if (style === 'glitch') {
    rect(2, 1, 14, 1, 0x285f2a)
    rect(9, 3, 16, 1, 0x58f8d8)
    rect(4, 4, 19, 2, 0x568931)
    rect(0, 5, 11, 1, lime)
    rect(15, 7, 23, 1, 0x903868)
    rect(21, 8, 11, 2, 0xdbeae1)
    rect(29, 0, 16, 1, 0x6aa74a)
    rect(34, 2, 10, 1, lime)
    rect(38, 4, 17, 1, 0x4c2d5f)
    rect(50, 5, 6, 1, 0xf4669e)
    rect(40, 9, 12, 1, 0x285f2a)
  }
  const canvas = newCanvas(width, height)
  const image = new ImageData(width, height)
  rgb.forEach((c, i) => {
    image.data[i * 4] = c >>> 16
    image.data[i * 4 + 1] = (c >>> 8) & 255
    image.data[i * 4 + 2] = c & 255
    image.data[i * 4 + 3] = 255
  })
  canvas.getContext('2d').putImageData(image, 0, 0)
  const tile = { rgb, canvas, width, height }
  tiles.set(key, tile)
  return tile
}

function rectangle({ x, y, w, h }, crop = false) {
  if (![x, y, w, h].every(v => Number.isFinite(v) && Math.abs(v) < 100000) ||
      x + w <= x || y + h <= y ||
      (crop && (![x,y,w,h].every(Number.isInteger) || x < 0 || y < 0))) {
    throw new Error('Coordenadas inválidas. Confira os limites da edição.')
  }
  const left = Math.floor(x), top = Math.floor(y)
  return { x: left, y: top, w: Math.ceil(x + w) - left, h: Math.ceil(y + h) - top }
}

function maskSpec(mask) {
  const rect = rectangle(mask)
  const style = mask.style ?? 'solid'
  if (!styles.has(style)) throw new Error('Estilo de tarja desconhecido.')
  const scale = Math.max(1, Math.min(6, Math.floor(rect.h / (style === 'matrix' ? 18 : 11))))
  const tile = style === 'solid' || rect.h < 5 ? null : makeTile(style, scale)
  const top = rect.y + (tile ? Math.floor((rect.h - tile.height) / 2) : 0)
  return { ...rect, style, top, tile }
}

function paint(ctx, m) {
  ctx.save()
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  ctx.filter = 'none'
  ctx.imageSmoothingEnabled = false
  ctx.shadowColor = 'transparent'
  ctx.fillStyle = '#080a09'
  ctx.fillRect(m.x, m.y, m.w, m.h)
  if (m.tile) {
    ctx.translate(m.x, m.top)
    ctx.fillStyle = ctx.createPattern(m.tile.canvas, 'repeat')
    ctx.fillRect(0, m.y - m.top, m.w, m.h)
  }
  ctx.restore()
}

export function drawMask(ctx, mask) {
  paint(ctx, maskSpec(mask))
}

function noteSpec({ x, y, text, size = 24 }) {
  if (![x, y, size].every(Number.isFinite) || Math.abs(x) > 8192 || Math.abs(y) > 8192 ||
      size < 10 || size > 200 ||
      typeof text !== 'string' || !text.length || text.length > 160) {
    throw new Error('Confira o texto e as dimensões da anotação.')
  }
  return { x: Math.round(x), y: Math.round(y), text, size }
}

export function drawNote(ctx, note) {
  const { x, y, size, text } = noteSpec(note)
  ctx.save()
  ctx.font = size + 'px Plex, monospace'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  const padding = Math.ceil(size * 0.45)
  const width = Math.ceil(ctx.measureText(text).width) + padding * 2
  const height = Math.ceil(size * 1.6)
  ctx.fillStyle = '#b1ff36'
  ctx.fillRect(x, y, width, height)
  ctx.fillStyle = '#080a09'
  ctx.fillText(text, x + padding, y + height / 2)
  ctx.restore()
  return { x, y, w: width, h: height }
}

function plan({ crop, masks = [], notes = [], retained = [], reduceBits = false } = {}, source) {
  const bounds = rectangle(crop ?? { x: 0, y: 0, w: source?.width, h: source?.height }, true)
  const { x, y, w, h } = bounds
  dimensions(w, h)
  if (source && (x + w > source.width || y + h > source.height)) {
    throw new Error('O recorte ultrapassa os limites da imagem.')
  }
  if (!Array.isArray(masks) || masks.length > 500 || !Array.isArray(notes) || notes.length > 200) {
    throw new Error('Use até 500 tarjas e 200 anotações por imagem.')
  }
  const normalized = masks.map(maskSpec)
  if (source && normalized.some(m => m.x >= source.width || m.y >= source.height ||
      m.x + m.w <= 0 || m.y + m.h <= 0)) throw new Error('Tarja fora da imagem.')
  // Uma tarja totalmente eliminada pelo recorte não entra na contagem da cópia.
  const shown = normalized.filter(m => m.x < x + w && m.x + m.w > x && m.y < y + h && m.y + m.h > y)
  return { crop: bounds, masks: shown, notes: notes.map(noteSpec), retained, reduceBits }
}

function compose(source, { crop, masks, notes, reduceBits }) {
  const { x, y, w, h } = crop
  const canvas = newCanvas(w, h)
  const ctx = canvas.getContext('2d')
  ctx.drawImage(source, x, y, w, h, 0, 0, w, h)
  // Descartar os dois bits inferiores antes das intervenções opacas do editor.
  if (reduceBits) {
    for (let top = 0; top < h; top += 64) {
      const strip = ctx.getImageData(0, top, w, Math.min(64, h - top))
      const values = strip.data
      for (let i = 0; i < values.length; i += 4) {
        values[i] &= 252
        values[i+1] &= 252
        values[i+2] &= 252
      }
      ctx.putImageData(strip, 0, top)
    }
  }
  ctx.translate(-x, -y)
  for (const note of notes) drawNote(ctx, note)
  for (const mask of masks) paint(ctx, mask)
  ctx.resetTransform()
  return canvas
}

export function renderImage(source, edits) {
  return compose(source, plan(edits, source))
}

// A verificação não repinta a tela e não lê sua prévia. Para cada linha do IDAT,
// resolve qual tarja está por cima e calcula sua cor diretamente na matriz numérica.
async function verify(blob, { crop, masks, retained, reduceBits }, originalRender) {
  const { x, y, w, h } = crop
  const owner = new Int16Array(w)
  let expected
  await verifyPNG(blob, w, h, (row, line) => {
    const sy = line + y
    owner.fill(-1)
    for (let i = 0; i < masks.length; i++) {
      const m = masks[i]
      if (sy >= m.y && sy < m.y + m.h) {
        owner.fill(i, Math.max(0, m.x - x), Math.min(w, m.x + m.w - x))
      }
    }
    if (originalRender && line % 128 === 0) {
      expected = originalRender.getImageData(0, line, w, Math.min(128, h - line)).data
    }
    for (let col = 0, i = 0; col < w; col++, i += 3) {
      if (owner[col] >= 0) {
        const m = masks[owner[col]]
        const t = m.tile
        let color = base
        if (t) {
          const ty = ((sy - m.top) % t.height + t.height) % t.height
          const tx = (col + x - m.x) % t.width
          color = t.rgb[ty * t.width + tx]
        }
        if (color !== (row[i] << 16 | row[i + 1] << 8 | row[i + 2])) {
          throw new Error('Falha na cobertura de uma tarja. A cópia foi bloqueada.')
        }
      }
      if (expected) {
        const p = ((line % 128) * w + col) * 4
        if (row[i] !== expected[p] || row[i + 1] !== expected[p + 1] || row[i + 2] !== expected[p + 2]) {
          throw new Error('Os pixels da cópia foram alterados.')
        }
      }
    }
  }, retained)
  const checks = [
    'Estrutura, CRC e fim do PNG válidos',
    retained.length ? 'RGB opaco e apenas os textos autorizados (' + retained.length + ')' : 'RGB opaco, sem metadados opcionais',
    'Decodificação confirmada em ' + w + ' × ' + h + ' px'
  ]
  if (reduceBits && originalRender) checks.push('Dois bits inferiores descartados nos pixels da origem antes de aplicar as edições')
  if (masks.length) checks.push('Cobertura integral das tarjas no recorte (' + masks.length + ')')
  if (originalRender) checks.push('Pixels idênticos aos da edição final')
  return checks
}

export async function verifyImage(blob, edits) {
  return verify(blob, plan(edits))
}

export async function exportImage(source, edits) {
  const job = plan(edits, source)
  const canvas = compose(source, job)
  try {
    const blob = await writePNG(canvas, job.retained)
    const checks = await verify(blob, job, canvas.getContext('2d'))
    return { blob, checks, width: canvas.width, height: canvas.height }
  } finally {
    canvas.width = canvas.height = 0
  }
}
