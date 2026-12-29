const labels = {
  orientation: 'Orientação', capture: 'Data da captura', offset: 'Fuso da captura',
  modified: 'Modificação', gps: 'Localização GPS', device: 'Dispositivo',
  author: 'Autoria ou direitos', software: 'Aplicativo', thumbnail: 'Miniatura'
}
const status = {
  read: 'Lido', declared: 'Declarado', inferred: 'Inferido',
  absent: 'Ausente', unavailable: 'Indisponível', removed: 'Retirado'
}
const directions = [
  '', 'Sem giro', 'Espelho horizontal', 'Giro de 180°', 'Espelho vertical',
  'Espelho diagonal', '90° à direita', 'Espelho antidiagonal', '90° à esquerda'
]

function node(tag, text) {
  const el = document.createElement(tag)
  if (text) el.textContent = text
  return el
}

function cell(text, state) {
  const td = node('td', text)
  if (state) td.dataset.state = state
  return td
}

function suffix(photo) {
  if (photo.matchesExtension === null) return cell('Sem extensão')
  if (!photo.matchesExtension) return cell('Diverge do tipo', 'unavailable')
  return cell('.' + photo.extension)
}

function field(photo, key, original) {
  const state = photo.fields[key]
  if (key === 'orientation' && state === 'read') return cell(directions[photo.orientation], state)
  if (state === 'absent' && !photo.partial && !original?.partial && original?.fields[key] === 'read') return cell(status.removed, 'removed')
  return cell(status[state], state)
}

function overview(photo, copy) {
  if (photo.matchesExtension === false && !copy) return 'A extensão diverge do tipo lido'
  if (!copy && photo.fields.gps === 'read') {
    return 'Remova a localização antes de publicar' + (photo.partial ? ' · Leitura parcial' : '')
  }
  if (copy?.partial || photo.partial) return 'Leitura parcial'
  const read = Object.keys(labels).filter(k => photo.fields[k] === 'read')
  if (!copy) {
    if (read.length) return read.length === 1 ? '1 campo lido' : read.length + ' campos lidos'
    return photo.groups.length ? 'Blocos opcionais presentes' : 'Sem campos reconhecidos'
  }
  const count = read.filter(k => copy.fields[k] === 'absent').length
  if (count) return count === 1 ? '1 campo retirado' : count + ' campos retirados'
  return 'Comparar os bytes relidos'
}

export function renderPhoto(facts, copy = null, batch = false, selected = false) {
  const details = node('details')
  details.className = 'photo-review'
  const summary = node('summary', copy ? 'Conferir a cópia' : 'Ficha da foto')
  summary.append(node('small', overview(facts, copy)))
  details.append(summary)
  if (facts.matchesExtension === false) details.append(node('p',
    'A extensão original não combina com a assinatura ' + facts.format + '. Confirme a origem antes de abrir.'))
  details.append(node('p', copy
    ? (selected ? 'A coluna da cópia vem dos bytes da cópia selecionada.' :
        batch ? 'A coluna da cópia vem dos bytes do PNG que será numerado no lote.' : 'A coluna da cópia vem dos bytes de protegida.png.') + ' O original permanece intacto.'
    : 'Antes de compartilhar, revise os campos abaixo. Os valores pessoais ficam ocultos.'))
  if (facts.fields.gps === 'read' && !copy) {
    details.append(node('p', 'Encontramos coordenadas GPS. Crie uma cópia no editor e revise placas, fachadas e reflexos.'))
  }
  if (facts.fields.capture === 'read' && facts.fields.offset !== 'read') {
    details.append(node('p', 'A data de captura não tem fuso confirmado. O horário local pode ser diferente.'))
  }
  const table = node('table')
  table.setAttribute('aria-label', copy ? 'Campos do original e da cópia' : 'Campos da foto')
  const head = table.createTHead().insertRow()
  const body = table.createTBody()
  for (const name of copy ? ['Campo', 'Original', 'Cópia'] : ['Campo', 'Original']) {
    const th = node('th', name)
    th.scope = 'col'
    head.append(th)
  }
  function row(title, describe) {
    const tr = body.insertRow()
    const th = node('th', title)
    th.scope = 'row'
    tr.append(th, describe(facts))
    if (copy) tr.append(describe(copy, facts))
  }
  row('Tipo lido', photo => cell(photo.format))
  row('Extensão', suffix)
  row('Pixels', photo => cell(photo.width ? photo.width + ' × ' + photo.height : 'Indisponível'))
  for (const [key, title] of Object.entries(labels)) row(title, (photo, original) => field(photo, key, original))
  row('Blocos', photo => cell(photo.groups.join(', ') || (photo.width ? 'Nenhum opcional reconhecido' : 'Indisponível')))
  details.append(table)
  details.append(node('p', 'As dimensões são as gravadas antes de aplicar a orientação. A ficha lê a estrutura, sem exibir os pixels ou as miniaturas.'))
  if (facts.groups.includes('ICC')) details.append(node('p', 'Um perfil de cor ICC, por si só, não indica risco.'))
  if (copy && (copy.partial || facts.partial)) {
    details.append(node('p', 'A leitura ficou parcial. Nenhuma remoção foi confirmada pela ficha resumida. Consulte também os campos individuais quando disponíveis.'))
  } else if (copy) {
    details.append(node('p', '“Retirado” indica um campo lido na origem e ausente na cópia. Verifique nomes, rostos e lugares visíveis. A imagem ainda pode identificar alguém.'))
  }
  if (facts.partial || copy?.partial) {
    const list = node('ul')
    for (const item of facts.limits) list.append(node('li', (copy ? 'No original — ' : '') + item))
    for (const item of copy?.limits || []) list.append(node('li', 'Na cópia — ' + item))
    details.append(node('strong', 'Limites desta leitura'), list)
  }
  details.append(node('p', '“Lido” confirma a presença do campo, sem provar que o dado é verdadeiro. “Ausente” vale só para os campos examinados em EXIF, JFIF e PNG.'))
  const states = [...Object.values(facts.fields), ...Object.values(copy?.fields || {})]
  if (states.includes('declared')) details.append(node('p', '“Declarado” indica uma referência no arquivo sem confirmação do conteúdo.'))
  if (states.includes('inferred')) details.append(node('p', '“Inferido” indica uma possibilidade sugerida pela estrutura.'))
  if (states.includes('unavailable')) details.append(node('p', '“Indisponível” indica que a leitura não permitiu concluir.'))
  return details
}
