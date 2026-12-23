// OCR para capturas de tela. O único dado mantido entre execuções é a tabela
// dos glifos de referência, construída a partir de fontes locais sem usar a entrada.
import { detectText } from './text.js'

const CHARS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789@%$.,-_+:/\\()[]{}<>#;!?&*=|~\'"`'
const COLS = 9, ROWS = 13
const TILE = 40
let templates

function abortIfNeeded(signal) {
  if (signal?.aborted) throw new DOMException('Leitura cancelada.', 'AbortError')
}

// Integra a área de tinta em cada quadrícula, conservando traços finos
// mesmo quando a altura dos caracteres varia de uma imagem para outra.
function descriptor(pixels, stride, box) {
  const result = new Float32Array(COLS * ROWS)
  const sx = COLS / box.w, sy = ROWS / box.h
  for (let row = 0; row < box.h; row++) {
    const line = (row + box.y) * stride + box.x
    for (let col = 0; col < box.w; col++) {
      const ink = pixels[line + col] / 255
      if (!ink) continue
      const x0 = col * sx, x1 = (col + 1) * sx, y0 = row * sy, y1 = (row + 1) * sy
      for (let j = Math.floor(y0); j < y1 && j < ROWS; j++) {
        const dy = (Math.min(j + 1, y1) - Math.max(j, y0)) * ink
        for (let i = Math.floor(x0); i < x1 && i < COLS; i++) {
          result[j * COLS + i] += (Math.min(i + 1, x1) - Math.max(i, x0)) * dy
        }
      }
    }
  }
  return result
}

function bounds(pixels, stride, x0, y0, x1, y1, threshold) {
  let x = x1, y = y1, r = x0, b = y0
  for (let j = y0; j < y1; j++) {
    for (let i = x0; i < x1; i++) {
      if (pixels[j * stride + i] < threshold) continue
      x = Math.min(x, i)
      y = Math.min(y, j)
      r = Math.max(r, i + 1)
      b = Math.max(b, j + 1)
    }
  }
  return b > y ? { x, y, w: r - x, h: b - y } : null
}

async function buildTemplates(yieldToUI) {
  const canvas = document.createElement('canvas')
  const side = 54
  canvas.width = side * CHARS.length
  canvas.height = side
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const result = []
  await Promise.all([document.fonts.load('24px Plex'), document.fonts.load('24px Archivo')])
  for (const family of ['Plex', 'Arial', 'monospace', 'Archivo', 'Consolas', 'Segoe UI', 'Courier New']) {
    for (const size of [17, 28]) {
      ctx.font = size + 'px ' + family
      ctx.clearRect(0, 0, canvas.width, side)
      for (let i = 0; i < CHARS.length; i++) {
        ctx.fillText(CHARS[i], i * side + 6, 39)
      }
      const rgba = ctx.getImageData(0, 0, canvas.width, side).data
      const alpha = new Uint8Array(rgba.length / 4)
      for (let i = 0; i < alpha.length; i++) alpha[i] = rgba[i * 4 + 3]
      const cap = ctx.measureText('H').actualBoundingBoxAscent || 0.71 * size
      for (let i = 0; i < CHARS.length; i++) {
        const box = bounds(alpha, canvas.width, i * side, 0, (i + 1) * side, side, 96)
        if (!box) continue
        result.push({
          ch: CHARS[i], ratio: Math.log(box.w / box.h), height: box.h / cap,
          bottom: (box.y + box.h - 39) / cap, sample: descriptor(alpha, canvas.width, box)
        })
      }
      await yieldToUI()
    }
  }
  return result
}

function recognize(pixels, stride, box, cap, baseline) {
  const sample = descriptor(pixels, stride, box)
  const ratio = Math.log(box.w / box.h)
  const height = box.h / cap
  const bottom = (box.y + box.h - baseline) / cap
  let best = Infinity, character = '?'
  for (const ref of templates) {
    if (height > 0.5 && ref.height < 0.35) continue
    const shape = ratio - ref.ratio
    const dy = bottom - ref.bottom
    const dh = height - ref.height
    let score = 13 * shape * shape + 25 * dy * dy + 6 * dh * dh
    if (score > best) continue
    for (let i = 0; i < sample.length; i++) {
      const d = sample[i] - ref.sample[i]
      score += d * d
      if (score >= best) break
    }
    if (score < best) {
      best = score
      character = ref.ch
    }
  }
  return character
}

// O tom dominante em cada bloco é estimado localmente, permitindo que
// painéis claros e escuros convivam na mesma captura.
function normalizeStripe(ctx, pixels, y0, width, height) {
  const bytes = ctx.getImageData(0, y0, width, height).data
  const hist = new Uint16Array(256)
  const base = y0 * width
  for (let x = 0; x < width; x += TILE) {
    hist.fill(0)
    const span = Math.min(TILE, width - x)
    for (let y = 0; y < height; y++) {
      for (let i = y * width + x, end = i + span; i < end; i++) {
        const k = 4 * i
        const value = (bytes[k] * 54 + bytes[k+1] * 183 + bytes[k+2] * 19) >> 8
        pixels[base + i] = value
        hist[value]++
      }
    }
    let bg = 0
    for (let i = 1; i < hist.length; i++) if (hist[i] > hist[bg]) bg = i
    const cutoff = Math.ceil(span * height * 0.008)
    let lo = 0, hi = 255, n = 0
    while (n + hist[lo] < cutoff) n += hist[lo++]
    n = 0
    while (n + hist[hi] < cutoff) n += hist[hi--]
    const scale = 255 / Math.max(bg - lo, hi - bg, 55)
    for (let y = 0; y < height; y++) {
      for (let i = base + y * width + x, end = i + span; i < end; i++) {
        pixels[i] = Math.min(255, Math.round(Math.abs(pixels[i] - bg) * scale))
      }
    }
  }
}

// Suprime segmentos estruturais da interface antes da projeção horizontal.
async function rowsOfText(pixels, width, height, yieldToUI) {
  const vertical = new Uint16Array(width)
  const ranges = []
  for (let y = 0; y <= height; y++) {
    if (y % 128 === 0) await yieldToUI()
    let run = 0
    for (let x = 0; x <= width; x++) {
      const i = y * width + x
      if (x < width && y < height && pixels[i] >= 96) {
        run++
        vertical[x]++
      } else {
        if (run > 64) pixels.fill(0, i - run, i)
        run = 0
        if (x < width) {
          if (vertical[x] > 72) {
            for (let dy = 1; dy <= vertical[x]; dy++) pixels[i - dy * width] = 0
          }
          vertical[x] = 0
        }
      }
    }
  }
  // Uma foto ou ilustração ao lado do texto pode unir todas as linhas
  // na projeção. Ignore faixas sem nenhuma separação vertical legível.
  const strip = 16
  for (let x = 0; x < width; x += strip) {
    if (x % 256 === 0) await yieldToUI()
    const right = Math.min(width, x + strip)
    let top = 0
    for (let y = 0; y <= height; y++) {
      let filled = false
      for (let i = x; y < height && i < right; i++) {
        if (pixels[y * width + i] >= 96) { filled = true; break }
      }
      if (filled) continue
      if (y - top > 80) {
        for (let row = top; row < y; row++) pixels.fill(0, row * width + x, row * width + right)
      }
      top = y + 1
    }
  }
  let start = -1
  for (let y = 0; y <= height; y++) {
    if (y % 128 === 0) await yieldToUI()
    let ink = 0
    for (let x = 0; y < height && x < width; x++) {
      if (pixels[y * width + x] >= 96 && ++ink >= 2) break
    }
    if (ink >= 2) {
      if (start === -1) start = y
    } else if (start !== -1) {
      const previous = ranges.at(-1)
      if (y - start >= 7 && y - start <= 80) ranges.push([start, y])
      else if (previous && y - start <= 3 && start - previous[1] <= 4) {
        // Nas fontes de terminal o sublinhado pode ficar em linha separada.
        previous[1] = y
      }
      start = -1
    }
  }
  return ranges
}

function columns(pixels, width, start, end, threshold) {
  const boxes = []
  let left = -1
  for (let x = 0; x <= width; x++) {
    let active = false
    for (let y = start; x < width && y < end; y++) {
      if (pixels[y * width + x] >= threshold) { active = true; break }
    }
    if (active) {
      if (left === -1) left = x
    } else if (left !== -1) {
      const box = bounds(pixels, width, left, start, x, end, Math.min(132, threshold))
      if (box) boxes.push(box)
      left = -1
    }
  }
  return boxes
}

function quantile(values, p) {
  values.sort((a, b) => a - b)
  return values[Math.floor((values.length - 1) * p)]
}

async function readLine(pixels, width, boxes, height, yieldToUI) {
  const cap = Math.max(7, quantile(boxes.map(b => b.h), 0.82))
  const baseline = quantile(boxes.map(b => b.y + b.h), 0.65)
  const gaps = boxes.slice(1).map((b, i) => b.x - boxes[i].x - boxes[i].w)
  const pitch = quantile(boxes.slice(1).map((b, i) =>
    b.x - boxes[i].x + (b.w - boxes[i].w) / 2), 0.5)
  const gap = Math.max(0.30 * cap, quantile(gaps, 0.5) + 0.18 * cap)
  let text = ''
  const refs = []
  for (const [i, b] of boxes.entries()) {
    if (i % 128 === 0) await yieldToUI()
    const prev = boxes[i-1]
    if (prev && b.x - prev.x - prev.w > gap &&
        b.x - prev.x + (b.w - prev.w) / 2 > pitch * 1.42) {
      text += ' '
      refs.push(null)
    }
    text += recognize(pixels, width, b, cap, baseline)
    refs.push(b)
  }
  return { text, refs, pad: Math.max(2, Math.ceil(height * 0.15)) }
}

function addSuggestions(results, line, width, height) {
  const { text, refs, pad } = line
  const matches = detectText(text)
  // Uma fonte pode ter dois glifos quase idênticos, como O e 0.
  // Teste uma segunda leitura apenas nas sequências de aspecto numérico.
  const numeric = text.replace(/[\dBIlOoSs|zZQ$().:\/ +\-]{7,}/g, part => {
    if (part.replace(/\D/g, '').length < 2) return part
    return part.replace(/[OoQ]/g,'0').replace(/[Il|]/g,'1').replace(/[Zz]/g,'2')
      .replace(/[Ss$]/g,'5').replace(/B/g,'8')
  })
  if (numeric !== text) {
    for (const candidate of detectText(numeric)) {
      if (['SEGREDO','EMAIL'].includes(candidate.type)) continue
      const overlap = matches.find(m => m.start < candidate.end && candidate.start < m.end)
      if (!overlap) matches.push(candidate)
      else if (overlap.type === candidate.type) {
        overlap.start = Math.min(overlap.start, candidate.start)
        overlap.end = Math.max(overlap.end, candidate.end)
      }
    }
  }
  for (let { start, end, type, label } of matches) {
    // Se a leitura trocou uma letra por pontuação, não deixe o começo
    // ou o fim de um e-mail colado à caixa de sugestão.
    if (type === 'EMAIL') {
      const delimiter = /[\s:="'()<>\[\],;]/
      while (start && !delimiter.test(text[start - 1])) start--
      while (end < text.length && !delimiter.test(text[end])) end++
    }
    const boxes = refs.slice(start, end).filter(Boolean)
    if (!boxes.length) continue
    const x = Math.max(0, boxes[0].x - pad)
    const y = Math.max(0, Math.min(...boxes.map(b => b.y)) - pad)
    const right = Math.min(width, Math.max(...boxes.map(b => b.x + b.w)) + pad)
    const bottom = Math.min(height, Math.max(...boxes.map(b => b.y + b.h)) + pad)
    // Combine as duas leituras sem oferecer sugestões duplicadas nem
    // descartar a borda mais ampla de um valor reconhecido parcialmente.
    const existing = results.find(b => b.type === type && b.x < right && b.x + b.w > x)
    if (!existing) results.push({ x, y, w:right - x, h:bottom - y, type, label })
    else {
      const left = Math.min(x, existing.x), top = Math.min(y, existing.y)
      existing.w = Math.max(right, existing.x + existing.w) - left
      existing.h = Math.max(bottom, existing.y + existing.h) - top
      existing.x = left
      existing.y = top
    }
  }
}

export async function runOCR(sourceCanvas, {signal, onProgress} = {}) {
  const {width, height} = sourceCanvas
  if (!width || !height || width > 8192 || height > 8192 || width * height > 12 * 1024 ** 2)
    throw new Error('A imagem excede os limites da leitura local.')
  let last = performance.now()
  async function yieldToUI() {
    if (performance.now() - last > 24) {
      await new Promise(resolve => setTimeout(resolve, 0))
      last = performance.now()
    }
    abortIfNeeded(signal)
  }
  abortIfNeeded(signal)
  onProgress?.(0)
  templates ??= await buildTemplates(yieldToUI)
  const pixels = new Uint8Array(width * height)
  const ctx = sourceCanvas.getContext('2d')
  for (let y = 0; y < height; y += TILE) {
    normalizeStripe(ctx, pixels, y, width, Math.min(TILE, height - y))
    await yieldToUI()
  }
  const rows = await rowsOfText(pixels, width, height, yieldToUI)
  const results = []
  let letters = 0
  for (const [n, [start, end]] of rows.entries()) {
    onProgress?.(0.25 + n / rows.length * 0.75)
    const candidates = []
    // Segundo limiar para letras que se encostam por causa da suavização.
    const passes = [96, 176].map(t => columns(pixels, width, start, end, t))
    letters += Math.max(...passes.map(boxes => boxes.length))
    if (letters > 16000)
      throw new Error('Muitos trechos para a leitura local. Revise a imagem por partes.')
    for (const boxes of passes) {
      if (boxes.length < 4) continue
      const line = await readLine(pixels, width, boxes, end - start, yieldToUI)
      addSuggestions(candidates, line, width, height)
    }
    results.push(...candidates.sort((a,b) => a.x - b.x))
    if (results.length > 300)
      throw new Error('Muitas sugestões. Revise a imagem por partes.')
    await yieldToUI()
  }
  abortIfNeeded(signal)
  onProgress?.(1)
  return results
}
