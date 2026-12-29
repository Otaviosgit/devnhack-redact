import {imageByteLimit} from '../core/image-input.js'
import {inspectPhoto} from '../core/photo.js'
import {verifyPNG} from '../core/png.js'
import {renderPhoto} from './photo-review.js'

// Releitura independente do editor. Nunca reutiliza os fatos da exportação.
export function compareCopies(modal) {
  const dialog = document.getElementById('modal')
  const {body, actions} = modal('Conferir a cópia', {wide:true})
  function element(tag, id, text) {
    const item = document.createElement(tag)
    if (id) item.id = id
    if (text) item.textContent = text
    if (tag === 'button') {
      item.type = 'button'
      item.className = 'btn'
    }
    return item
  }
  const frame = element('section', 'comparePanel')
  const picks = element('div', 'comparePicks')
  const status = element('p', 'compareStatus')
  status.tabIndex = -1
  status.setAttribute('role', 'status')
  status.setAttribute('aria-atomic', 'true')
  const report = element('div', 'compareReport')
  const run = element('button', 'compareRun', 'Comparar')
  run.classList.add('primary')
  const cancel = element('button', 'compareCancel', 'Limpar')
  frame.append(element('p', '', 'Escolha a foto original e o PNG salvo pelo Redact. A comparação ocorre neste dispositivo e preserva a edição atual.'), picks,
    element('p', '', 'Até 40 MiB por imagem estática, 8.192 px por lado e 12.582.912 pixels no total por imagem.'), status, report)
  body.append(frame)
  actions.append(cancel, run)
  let job
  function picker(key, title, formats, accept) {
    const slot = element('div')
    const input = element('input', 'compare' + key)
    input.type = 'file'
    input.hidden = true
    input.accept = accept
    const button = element('button', 'pick' + key, title)
    const note = element('span', 'compare' + key + 'Label', formats)
    button.setAttribute('aria-describedby', note.id)
    slot.append(button, input, note)
    picks.append(slot)
    button.onclick = () => input.click()
    const pick = {button, clear() {
      input.value = ''
      pick.file = null
      note.textContent = formats
    }}
    input.onchange = () => {
      const file = input.files[0]
      input.value = ''
      if (!file || job || !active()) return
      report.replaceChildren()
      status.textContent = ''
      if (!file.size || file.size > imageByteLimit) {
        pick.clear()
        result('Escolha uma imagem com conteúdo e até 40 MiB.', 'warning')
        sync()
        return
      }
      pick.file = file
      note.textContent = 'Selecionado · ' + Math.ceil(file.size / 1024).toLocaleString('pt-BR') + ' KiB'
      sync()
      const next = !original.file ? original.button : !copy.file ? copy.button : run
      next.focus()
    }
    return pick
  }
  const original = picker('Original', 'Escolher original', 'JPEG, PNG ou WebP', 'image/jpeg,image/png,image/webp')
  const copy = picker('Copy', 'Escolher cópia', 'PNG salvo pelo Redact', 'image/png')
  const active = () => dialog.open && frame.parentNode === body

  function sync() {
    original.button.disabled = copy.button.disabled = !!job
    cancel.textContent = job ? 'Cancelar' : 'Limpar'
    cancel.disabled = !job && !original.file && !copy.file && !report.childElementCount && !status.textContent
    run.disabled = !!job || !original.file || !copy.file
  }
  function result(text, kind) {
    status.textContent = text
    status.dataset.kind = kind
    status.focus()
  }
  function reset() {
    job?.abort()
    job = null
    original.clear()
    copy.clear()
    status.textContent = ''
    report.replaceChildren()
    sync()
  }
  // Um diálogo pode ser substituído por outro antes do evento close.
  const observer = new MutationObserver(() => {
    if (active()) return
    observer.disconnect()
    reset()
    frame.remove()
    cancel.remove()
    run.remove()
  })
  observer.observe(dialog, {attributes:true, attributeFilter:['open']})
  observer.observe(body, {childList:true})
  cancel.onclick = () => {
    const running = !!job
    reset()
    if (running) status.textContent = 'Comparação cancelada. Seleção descartada.'
    original.button.focus()
  }
  run.onclick = async () => {
    if (job || !active() || !original.file || !copy.file) return
    const controller = job = new AbortController()
    const {signal} = controller
    const current = () => active() && controller === job && !signal.aborted
    report.replaceChildren()
    status.textContent = 'Lendo o original e conferindo o PNG…'
    status.dataset.kind = 'progress'
    sync()
    cancel.focus()
    try {
      const facts = await inspectPhoto(original.file, {signal})
      if (!current()) return
      if (!facts?.width) return result('Não foi possível ler o original. Escolha um JPEG, PNG ou WebP estático dentro dos limites.', 'warning')
      const output = await inspectPhoto(copy.file, {signal})
      if (!current()) return
      if (output?.format !== 'PNG' || !output.width || output.matchesExtension === false) {
        return result('A cópia precisa ser um PNG íntegro, dentro dos limites e com extensão compatível. Exporte novamente pelo editor.', 'warning')
      }
      // A ficha já validou dimensões e tamanho antes de descomprimir a cópia.
      let verified = false
      try {
        await verifyPNG(copy.file, output.width, output.height, () => signal.throwIfAborted())
        verified = true
      } catch {
        if (!current()) return
        output.partial = true
        output.limits.push('Não foi possível confirmar o perfil de exportação do Redact. A cópia pode ter blocos extras ou pixels incompatíveis.')
      }
      if (!current()) return
      const table = renderPhoto(facts, output, false, true)
      table.open = true
      report.append(element('p', '', 'A comparação não prova que os arquivos mostram a mesma foto. Confira a imagem antes de enviar, inclusive rostos, textos, reflexos e áreas cobertas.'), table)
      if (!verified) return result('Exporte outra cópia antes de compartilhar. A estrutura ou a decodificação do PNG não foi confirmada.', 'warning')
      if (facts.partial || output.partial) return result('O PNG segue o perfil de exportação. A leitura dos metadados ficou parcial. Confira os limites abaixo.', 'warning')
      result('O PNG segue o perfil de exportação do Redact, sem blocos opcionais. Revise os campos comparados abaixo.', 'checked')
    } catch {
      if (current()) result('A leitura foi interrompida. Selecione os dois arquivos novamente.', 'warning')
    } finally {
      if (current()) {
        job = null
        original.clear()
        copy.clear()
        sync()
      }
    }
  }
  sync()
  original.button.focus()
}
