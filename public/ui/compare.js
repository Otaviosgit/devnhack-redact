import {inspectPrivacy} from '../core/privacy.js'
import {fieldDiff} from './field-picker.js'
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
  frame.append(element('p', '', 'Escolha o original e a cópia salva pelo Redact. Para fotos editadas, compare o PNG. Para documentos, mídia e outros formatos compatíveis, a cópia deve ter o mesmo formato do original.'), picks,
    element('p', '', 'Até 40 MiB por foto estática, 8.192 px por lado e 12.582.912 pixels. Até 32 MiB nos demais formatos. O TXT é verificado na exportação.'), status, report)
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
        result('Escolha um arquivo com conteúdo e até 40 MiB.', 'warning')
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
  const original = picker('Original', 'Escolher original', 'Arquivo original', '')
  const copy = picker('Copy', 'Escolher cópia', 'Cópia salva pelo Redact', '')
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
    status.textContent = 'Lendo o original e conferindo a cópia…'
    status.dataset.kind = 'progress'
    sync()
    cancel.focus()
    try {
      const facts = await inspectPhoto(original.file, {signal})
      if (!current()) return
      if (!facts) {
        const before = await inspectPrivacy(original.file,{signal})
        if (!current()) return
        const after = await inspectPrivacy(copy.file,{signal})
        if (!current()) return
        if (!before.format || before.format !== after.format || before.failed || after.failed) {
          return result('As leituras não confirmaram dois arquivos compatíveis do mesmo formato. Confira os limites e a origem.', 'warning')
        }
        const removed = before.fields.filter(f=>f.removable && !after.fields.some(v=>v.code===f.code)).map(f=>f.code)
        if (!removed.length) return result('Nenhum campo removível deixou de aparecer na leitura da cópia.', 'warning')
        // Não basta uma chave deixar de aparecer. Refazer as remoções inferidas
        // e comparar todos os bytes evita atribuir a alteração a outro arquivo.
        let matches = false
        try {
          const rebuilt = await inspectPrivacy(original.file,{signal,remove:removed,timeout:24000})
          if (!current()) return
          if (rebuilt.output.length === copy.file.size && copy.file.name.toLowerCase().endsWith('.'+rebuilt.ext)) {
            matches = true
            for (let start = 0; start < copy.file.size; start += 262144) {
              const block = new Uint8Array(await copy.file.slice(start,start+262144).arrayBuffer())
              if (!current()) return
              if (!block.every((value,i)=>value===rebuilt.output[start+i])) { matches=false; break }
            }
          }
        } catch { if (!current()) return }
        report.append(fieldDiff(before.fields,after.fields,removed,{verified:matches}))
        report.append(element('p','','A verificação cobre as transformações do Redact. Não prova autoria, funcionamento em outro programa ou ausência de vírus.'))
        return matches ? result('A cópia coincide byte a byte com a remoção dos campos indicados. Confira o conteúdo que permaneceu.', 'checked') :
          result('A cópia diverge da reconstrução local ou não pôde ser reproduzida. Não foi possível confirmar as alterações.', 'warning')
      }
      if (!facts.width) return result('Não foi possível ler o original. Escolha um JPEG, PNG ou WebP estático dentro dos limites.', 'warning')
      const output = await inspectPhoto(copy.file, {signal})
      if (!current()) return
      if (output?.format !== 'PNG' || !output.width || output.matchesExtension === false) {
        return result('A cópia precisa ser um PNG íntegro, dentro dos limites e com extensão compatível. Exporte novamente pelo editor.', 'warning')
      }
      // A ficha já validou dimensões e tamanho antes de descomprimir a cópia.
      const before = await inspectPrivacy(original.file,{signal,validPng:true})
      if (!current()) return
      const after = await inspectPrivacy(copy.file,{signal,validPng:true})
      for (const [target,detail] of [[facts,before],[output,after]]) {
        if (detail.failed || detail.limits.length || !detail.format) {
          target.partial = true
          target.limits.push(...detail.limits,detail.failed || 'A leitura de campos individuais ficou parcial.')
        }
      }
      const retained = after?.fields.filter(f => f.copied) || []
      if (!current()) return
      let verified = false
      try {
        await verifyPNG(copy.file, output.width, output.height, () => signal.throwIfAborted(), retained)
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
      if (before && after) report.append(fieldDiff(before.fields.filter(f=>f.code.startsWith('img.')), after.fields, [], {image:true,verified}))
      if (!verified) return result('Exporte outra cópia antes de compartilhar. A estrutura ou a decodificação do PNG não foi confirmada.', 'warning')
      if (retained.length) return result('O PNG mantém campos de texto. Confira os campos indicados abaixo. Para ver os valores, inspecione a cópia em Verificar arquivo. A comparação não confirma a origem dos valores.', 'warning')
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
