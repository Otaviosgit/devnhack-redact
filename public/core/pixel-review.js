// Linhas reconstruídas sem passar pelo canvas, que perde a cor quando alfa = 0.
// Este leitor não tenta extrair mensagens. Só informa medidas agregadas.
export async function transparentRGB(bytes) {
  if (bytes.length < 33 || bytes[0] !== 137 || bytes[24] !== 8 ||
      ![4, 6].includes(bytes[25]) || bytes[28] !== 0) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
  const width = view.getUint32(16), height = view.getUint32(20)
  if (!width || !height || width * height > 12582912 || Math.max(width, height) > 8192) return null
  const planes = bytes[25] === 6 ? 4 : 2
  const stride = planes * width, parts = []
  let end = false
  for (let p = 8, count = 0; p + 12 <= bytes.length && ++count <= 8192;) {
    const n = view.getUint32(p), tag = view.getUint32(p + 4)
    if (p + n + 12 > bytes.length) return null
    if (tag === 0x49444154) parts.push(bytes.subarray(p + 8, p + 8 + n))
    p += n + 12
    if (tag === 0x49454e44) { end = !n && p === bytes.length; break }
  }
  if (!end || !parts.length) return null
  const reader = new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate')).getReader()
  let row = new Uint8Array(stride), previous = new Uint8Array(stride)
  let x = -1, y = 0, filter, hidden = 0, transparent = 0
  try {
    for (;;) {
      const {value, done} = await reader.read()
      if (done) break
      for (let i = 0; i < value.length; i++) {
        if (y >= height) return null
        if (x < 0) {
          filter = value[i]
          if (filter > 4) return null
          x = 0
          continue
        }
        const a = x >= planes ? row[x - planes] : 0, b = previous[x]
        let prediction = 0
        if (filter === 1) prediction = a
        if (filter === 2) prediction = b
        if (filter === 3) prediction = (a + b) >> 1
        if (filter === 4) {
          const c = x >= planes ? previous[x - planes] : 0
          const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c)
          prediction = pa <= pb && pa <= pc ? a : pb <= pc ? b : c
        }
        row[x++] = value[i] + prediction
        if (x === stride) {
          for (let j = 0; j < stride; j += planes) {
            if (row[j + planes - 1]) continue
            transparent++
            if (row[j] || (planes === 4 && (row[j + 1] || row[j + 2]))) hidden++
          }
          const swap = previous
          previous = row
          row = swap
          x = -1
          y++
        }
      }
    }
    if (x !== -1 || y !== height) return null
    return {code:'pixel.alpha', label:'Cores sob transparência total', state:'found', origin:'read',
      value:hidden + ' com cor diferente de zero em ' + transparent + ' pixels transparentes',
      risk:hidden ? 'privacy' : '',
      action:'Cores invisíveis podem ser resíduos normais de edição. Não comprovam uma mensagem. O PNG do editor usa fundo branco opaco.'}
  } finally {
    await reader.cancel().catch(() => {})
  }
}

// Amostra contígua em tamanho real, nunca pixels redimensionados.
export function pixelReview({data, width, height}) {
  const count = width * height * 3
  if (count < 4096 || width < 8) return {code:'pixel.bits',label:'Bits de cor',origin:'inferred',
    state:'unsupported', action:'Amostra pequena demais para comparar os bits de cor.'}
  let ones = 0, low = 0, next = 0
  for (let i = 0; i < data.length; i += 4) {
    for (let k = 0; k < 3; k++) {
      const b = data[i + k]
      ones += b & 1
      if ((i / 4) % width) {
        const delta = b ^ data[i + k - 4]
        low += delta & 1
        next += (delta >> 1) & 1
      }
    }
  }
  const pairs = (width - 1) * height * 3
  const contrast = low / pairs > .4 && next / pairs < .12 && Math.abs(ones / count - .5) < .08
  const percent = n => (100 * n).toFixed(1).replace('.', ',') + '%'
  return {code:'pixel.bits', label:contrast ? 'Variação atípica nos bits de cor' : 'Variação nos bits de cor',
    state:'found', origin:'inferred', risk:contrast ? 'warning' : '',
    value:width + ' × ' + height + ' px no canto superior esquerdo. Vizinhos diferentes no último bit · ' +
      percent(low / pairs) + ' e no penúltimo · ' + percent(next / pairs) + '.',
    action:(contrast ? 'O último bit varia muito mais que o vizinho. ' : '') +
      'Pista experimental. Ruído, compressão e cor podem mudar o resultado. A amostra não confirma nem exclui esteganografia.'}
}

export function canvasSample(canvas) {
  const width = Math.min(canvas.width, 768), height = Math.min(canvas.height, 768)
  return canvas.getContext('2d').getImageData(0, 0, width, height)
}
