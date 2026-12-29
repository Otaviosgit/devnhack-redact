import {fieldDiff} from './field-picker.js'
import {imageFields} from '../core/image-fields.js'
import { exportImage } from '../core/image.js'
import { detectText, sanitizeText, verifyText } from '../core/text.js'
import { icon } from './icons.js'
import { inspectPhoto } from '../core/photo.js'
import { renderPhoto } from './photo-review.js'

function element(tag, classes = '', text) {
  const node = document.createElement(tag)
  if (classes) node.className = classes
  if (text !== undefined) node.textContent = text
  return node
}

function line(message, warning = false) {
  const node = element('div', warning ? 'check warn' : 'check')
  node.innerHTML = icon(warning ? 'circle-alert' : 'circle-check')
  node.append(element('span', '', message))
  return node
}

function button(label, glyph, primary = false) {
  const node = element('button', primary ? 'btn primary' : 'btn')
  node.type = 'button'
  if (glyph) node.innerHTML = icon(glyph)
  node.append(label)
  return node
}

function alertCounts(job, warnings) {
  if (job.ignored) warnings.push('Sugestões ignoradas na revisão inicial (' + job.ignored + ').')
}

async function imageOutput(job) {
  const { source, crop, masks, notes } = job
  const warnings = [...(source.warnings ?? [])]
  const intersects = m => !crop || (m.x < crop.x + crop.w && m.x + m.w > crop.x &&
    m.y < crop.y + crop.h && m.y + m.h > crop.y)
  if (!masks.some(intersects)) warnings.push('Nenhuma tarja cobre a área exportada.')
  const pending = job.pending.filter(intersects).length
  if (pending) warnings.push('Sugestões sem confirmação na área exportada (' + pending + ').')
  if (!job.scanned) warnings.push('Sem leitura de texto por OCR. Confira as palavras visíveis.')
  alertCounts(job, warnings)
  const fields = source.fields || []
  const retained = fields.filter(f => f.retain && job.keep?.includes(f.code))
  const output = await exportImage(source.canvas, { crop, masks, notes, retained, reduceBits:job.reduceBits })
  const read = imageFields(new Uint8Array(await output.blob.arrayBuffer()))
  if (!read || read.limits.length || read.fields.length !== retained.length ||
      !retained.every(f => read.fields.some(v => v.copied && v.code === f.code && v.value === f.value))) {
    throw Error('Metadados inesperados na releitura. A exportação foi bloqueada.')
  }
  output.copyFields = read.fields
  if (retained.length) warnings.push('Você manteve ' + (retained.length === 1 ? 'um campo' : retained.length + ' campos') + ' como texto no PNG. Outros aplicativos podem ler ou apagar esses dados.')
  else output.checks.push('Nova leitura do PNG sem campos opcionais')
  if (source.fieldLimits?.length) warnings.push('A leitura de alguns campos do original foi parcial. Os blocos originais foram descartados.')
  let copy
  if (source.photo && !retained.length) {
    // O verificador de pixels e chunks já releu este Blob. Uma segunda leitura
    // independente da ficha do original identifica os campos no arquivo final.
    try { copy = await inspectPhoto(new File([output.blob], 'protegida.png', { type: 'image/png' })) } catch {}
    if (!copy || copy.partial) warnings.push('Comparação de metadados incompleta. Revise os limites da leitura.')
  }
  if (source.photo?.groups.some(group => ['XMP','APP1','Outros blocos'].includes(group))) {
    warnings.push('A nova imagem pode perder informações de procedência incorporadas ao original.')
  }
  return {
    ...output, extension: 'png', warnings, copyFacts: copy,
    guidance: 'Confira rostos, nomes, anotações e o contexto. O OCR pode falhar. A verificação não detecta esteganografia nem garante anonimato.'
  }
}

// Mesmo quando um trecho manual quebra o padrão de detecção, a parte restante
// de um segredo reconhecido no original precisa permanecer bloqueada.
function hasExposedSecret(original, ranges) {
  const sorted = [...ranges].sort((a, b) => a.start - b.start)
  let i = 0
  for (const item of original) {
    if (item.type !== 'SEGREDO') continue
    let cursor = item.start
    while (cursor < item.end) {
      while (sorted[i] && sorted[i].end <= cursor) i++
      if (!sorted[i] || sorted[i].start > cursor) return true
      cursor = sorted[i].end
    }
  }
  return false
}

async function textOutput(job) {
  const { text, ranges } = job
  const sanitized = sanitizeText(text, ranges)
  const original = detectText(text)
  const blob = new Blob([sanitized], { type: 'text/plain;charset=utf-8' })
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
  const output = decoder.decode(await blob.arrayBuffer())
  if (output !== sanitized) throw new Error('O arquivo de texto diverge da edição.')
  const remaining = verifyText(output)
  if (remaining.some(item => item.type === 'SEGREDO') || hasExposedSecret(original, ranges)) {
    throw new Error('Um possível segredo ainda aparece no texto. Volte ao editor e proteja todo o valor antes de exportar.')
  }
  const checks = ['TXT em UTF-8 relido e comparado', 'Nova varredura concluída sem segredos reconhecidos']
  const warnings = []
  if (ranges.length) checks.push('Trechos substituídos (' + ranges.length + ')')
  else warnings.push('Nenhum trecho foi substituído.')
  if (remaining.length) warnings.push('Possíveis dados sensíveis no texto final (' + remaining.length + ').')
  alertCounts(job, warnings)
  return {
    blob, extension: 'txt', output, checks, warnings,
    guidance: 'Leia a cópia completa. Nomes, contexto e padrões desconhecidos podem identificar pessoas. Confira a sintaxe antes de reutilizar um código.'
  }
}

function imagePreview(img, proof) {
  img.alt = 'Cópia PNG verificada'
  img.draggable = false
  img.tabIndex = 0
  img.setAttribute('role', 'button')
  img.setAttribute('aria-pressed', 'false')
  img.title = 'Ver em tamanho real'
  img.style.cursor = 'zoom-in'
  function zoom() {
    const enlarge = img.getAttribute('aria-pressed') === 'false'
    img.setAttribute('aria-pressed', String(enlarge))
    img.title = enlarge ? 'Ajustar à janela' : 'Ver em tamanho real'
    img.style.cursor = enlarge ? 'zoom-out' : 'zoom-in'
    img.style.width = enlarge ? 'auto' : ''
    img.style.maxHeight = enlarge ? 'none' : ''
    proof.style.display = enlarge ? 'block' : ''
    proof.scrollTo(0, 0)
  }
  img.addEventListener('click', zoom)
  img.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    e.preventDefault()
    zoom()
  })
  img.addEventListener('contextmenu', e => e.preventDefault())
  proof.append(img)
}

let cancelPrevious

export async function review(job, { modal, close, notify, save, addToBatch }) {
  cancelPrevious?.()
  const { body, actions } = modal('Verificar e exportar', { wide: true })
  const dialog = document.getElementById('modal')
  const frame = element('div')
  const status = element('p', 'sub', 'Gerando a cópia e verificando os bytes…')
  status.setAttribute('role', 'status')
  frame.append(status)
  body.append(frame)
  const back = button('Voltar')
  back.addEventListener('click', () => close())
  actions.append(back)

  let url, cancelled = false
  const buttons = [back]
  const active = () => !cancelled && dialog.open && body.contains(frame)
  function finish() {
    if (cancelled) return
    cancelled = true
    observer.disconnect()
    dialog.removeEventListener('close', onClose)
    if (url) URL.revokeObjectURL(url)
    frame.remove()
    for (const node of buttons) node.remove()
    if (cancelPrevious === finish) cancelPrevious = undefined
  }
  // O evento close de um diálogo pode chegar após a abertura do próximo.
  function onClose() {
    if (!active()) finish()
  }
  const observer = new MutationObserver(onClose)
  observer.observe(dialog, { attributes: true, attributeFilter: ['open'] })
  observer.observe(body, { childList: true })
  dialog.addEventListener('close', onClose)
  cancelPrevious = finish
  try {
    const image = job.kind === 'image'
    const result = await (image ? imageOutput(job) : textOutput(job))
    if (!active()) return
    const { blob, extension, output, checks, warnings, guidance } = result
    const proof = element('div', 'proof')
    proof.style.minWidth = '0'
    proof.style.gridTemplateColumns = 'minmax(0,1fr)'
    if (image) {
      const img = element('img')
      url = URL.createObjectURL(blob)
      img.src = url
      await img.decode()
      if (!active()) return
      if (img.naturalWidth !== result.width || img.naturalHeight !== result.height) {
        throw new Error('A prévia da cópia tem dimensões inesperadas.')
      }
      imagePreview(img, proof)
    } else {
      const text = element('pre', 'copyText', output)
      text.tabIndex = 0
      text.setAttribute('aria-label', 'Cópia TXT verificada')
      proof.append(text)
    }

    const summary = element('div')
    summary.append(element('h3', '', 'Verificações concluídas'))
    for (const message of checks) summary.append(line(message))
    if (warnings.length) {
      summary.append(element('h3', '', 'Alertas'))
      for (const message of warnings) summary.append(line(message, true))
    }
    if (image) summary.append(fieldDiff(job.source.fields || [], result.copyFields, [], { image:true }))
    if (result.copyFacts) summary.append(renderPhoto(job.source.photo, result.copyFacts, !!addToBatch))
    summary.append(element('h3', '', 'Sua revisão'), element('p', 'sub', guidance))
    const label = element('label', 'check')
    const accept = element('input')
    accept.type = 'checkbox'
    accept.autocomplete = 'off'
    label.append(accept, 'Revisei o que continua visível na cópia.')
    summary.append(label)
    const error = element('div', 'check warn')
    error.setAttribute('role', 'alert')
    error.hidden = true
    summary.append(error)
    function failed(message) {
      if (!active()) return
      error.textContent = message
      error.hidden = false
    }
    frame.className = 'review'
    frame.replaceChildren(proof, summary)

    const confirm = button(addToBatch ? 'Adicionar ao lote' : 'Baixar ' + extension.toUpperCase(),
      addToBatch ? 'layers' : 'download', true)
    const copy = button('Copiar', 'copy')
    const enabled = () => active() && accept.checked
    let busy = false
    function sync() {
      copy.disabled = confirm.disabled = busy || !enabled()
    }
    accept.addEventListener('change', sync)
    copy.addEventListener('click', async () => {
      if (!enabled() || busy || addToBatch) return
      busy = true
      sync()
      try {
        if (image) await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
        else await navigator.clipboard.writeText(output)
        if (active()) {
          close()
          notify('Cópia tratada na área de transferência.')
        }
      } catch {
        failed('O navegador não permitiu copiar. Você ainda pode baixar o arquivo.')
      } finally {
        busy = false
        sync()
      }
    })
    confirm.addEventListener('click', () => {
      if (!enabled() || busy) return
      try {
        if (addToBatch) addToBatch({ blob, extension })
        else save(blob, 'protegida.' + extension)
        close()
        if (!addToBatch) notify('Download da cópia verificada iniciado.')
      } catch {
        failed(addToBatch ? 'Não foi possível adicionar a cópia ao lote.' : 'Não foi possível iniciar o download.')
      }
    })
    sync()
    if (!addToBatch) actions.append(copy)
    actions.append(confirm)
    buttons.push(copy, confirm)
  } catch (error) {
    if (!active()) return
    if (url) URL.revokeObjectURL(url)
    const message = error?.constructor === Error || error instanceof RangeError
      ? error.message : 'Não foi possível verificar a cópia. Confira o conteúdo e a compatibilidade do navegador.'
    const failure = line(message, true)
    failure.setAttribute('role', 'alert')
    frame.replaceChildren(element('h3', '', 'Exportação bloqueada'), failure)
  }
}
