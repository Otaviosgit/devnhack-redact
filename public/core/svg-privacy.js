// O texto do SVG nunca passa pelo DOM, por uma URL nem por um renderizador.
// A escrita usa um subconjunto fechado de formas estáticas sem referências.
export function svgPrivacy(bytes, extension, remove = null) {
  const head = new TextDecoder().decode(bytes.subarray(0, 4096))
  if (!/<svg[\s>]/i.test(head) && extension !== 'svg') return null
  const result = {format:'SVG', extensions:['svg'], fields:[], limits:[]}
  const unsupported = reason => {
    result.fields.forEach(f => { f.removable = false })
    result.limits.push(reason)
    if (remove) throw Error('Estrutura SVG não suportada para cópia.')
    return result
  }
  if (bytes.length > 2 * 1024 * 1024) return unsupported('SVG acima de 2 MiB. A leitura detalhada foi pulada.')
  let source
  try { source = new TextDecoder('utf-8',{fatal:true}).decode(bytes) }
  catch { return unsupported('SVG sem texto UTF-8 legível.') }
  let rootText = source.trimStart()
  if (rootText.startsWith('<?xml') && rootText.includes('?>')) rootText = rootText.slice(rootText.indexOf('?>')+2).trimStart()
  while (rootText.startsWith('<!--') && rootText.includes('-->')) rootText = rootText.slice(rootText.indexOf('-->')+3).trimStart()
  if (!/^<svg[\s>]/i.test(rootText) && !(extension==='svg' && /^<!DOCTYPE\s+svg\b/i.test(rootText))) return null
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|\]\]>/.test(source)) return unsupported('Texto XML fora do perfil permitido.')
  const add = (name,label,risk,action) => {
    result.fields.push({code:'svg.' + name, label, state:'found', origin:'read', risk, action})
  }
  for (const [pattern,name,label,action] of [
    [/<(?:[\w.-]+:)?(?:script|foreignObject|animate\w*|set)\b|\bon[a-z]{3,}\s*=/i,'active','Possível conteúdo ativo','Não abra o vetor no navegador sem conferir a origem.'],
    [/(?:href\s*=|url\s*\(|@import|<image\b|<use\b)/i,'ref','Referência ou imagem incorporada','Pode indicar dependências externas. Nenhuma referência foi seguida.'],
    [/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i,'xml','Declarações XML adicionais','Não foram resolvidas entidades ou folhas de estilo.']
  ]) if (pattern.test(source)) add(name,label,'warning',action)
  const groups = [
    [/<!--[\s\S]*?-->/g,'comment','Comentários','Podem trazer caminhos, notas e autoria.'],
    [/<metadata(?:\s[^<>]*)?>[\s\S]*?<\/metadata\s*>/g,'metadata','Metadados do vetor','Podem incluir autoria, datas ou dados do editor.'],
    [/<title(?:\s[^<>]*)?>[^<>]*<\/title\s*>/g,'title','Título do vetor','Pode identificar a obra. Remover pode prejudicar a acessibilidade.'],
    [/<desc(?:\s[^<>]*)?>[^<>]*<\/desc\s*>/g,'description','Descrição do vetor','Pode revelar detalhes internos. Também auxilia leitores de tela.']
  ]
  for (const [pattern,id,label,action] of groups) if (source.search(pattern) >= 0) add(id,label,'privacy',action)
  const refuse = () => unsupported('A cópia aceita apenas formas simples, grupos e propriedades estáticas. Há elementos ou sintaxe fora desse conjunto. Nenhum conteúdo foi renderizado.')
  if (result.fields.some(f => f.risk === 'warning')) return refuse()
  const trimmed = source.trim().replace(/^<\?xml\s+version=["']1\.0["'](?:\s+encoding=["']UTF-8["'])?\s*\?>/i,'').trim()
  const tokens = /<!--(?:[^-]|-(?!-))*-->|<(title|desc|metadata)>[^<>]*<\/\1>|<\/?[a-zA-Z]+[^<>]*>/gy
  const attrs = /\s+([a-zA-Z-]+)\s*=\s*(?:"([^"<>]*)"|'([^'<>]*)')/gy
  const stack = []
  const safe = []
  let root = false, count = 0, pos = 0
  while (pos < trimmed.length) {
    if (++count > 20000 || stack.length > 64) return refuse()
    tokens.lastIndex = pos
    const match = tokens.exec(trimmed)
    if (!match) return refuse()
    const tag = match[0]
    pos = tokens.lastIndex
    while (/\s/.test(trimmed[pos] || '')) pos++
    if (match[1] || tag.startsWith('<!--')) {
      if (match[1] && !stack.length || /[&\u0000-\u0008]/.test(tag)) return refuse()
      const id = match[1] === 'desc' ? 'description' : match[1] || 'comment'
      if (!remove?.includes('svg.' + id)) safe.push(tag)
      continue
    }
    if (/^<\//.test(tag)) {
      if (!stack.length || tag !== '</' + stack.pop() + '>') return refuse()
      safe.push(tag)
      continue
    }
    const name = /^<([a-zA-Z]+)/.exec(tag)?.[1]
    if (!['svg','g','path','rect','circle','ellipse','line','polygon','polyline'].includes(name)) return refuse()
    if (name === 'svg' ? root : !stack.length || !['svg','g'].includes(stack.at(-1))) return refuse()
    root = true
    const self = tag.endsWith('/>')
    if (!self) stack.push(name)
    const list = tag.slice(1 + name.length, self ? -2 : -1).trimEnd()
    const keys = new Set()
    let q = 0
    while (q < list.length) {
      attrs.lastIndex = q
      const attr = attrs.exec(list)
      if (!attr || keys.has(attr[1])) return refuse()
      q = attrs.lastIndex
      const key = attr[1], value = attr[2] ?? attr[3]
      keys.add(key)
      if (key === 'xmlns' && name === 'svg' && value === 'http://www.w3.org/2000/svg') continue
      if (/^(?:fill|stroke)$/.test(key) && /^(?:#[a-fA-F0-9]{3,8}|[a-zA-Z]{1,24})$/.test(value)) continue
      if (key === 'd' && /^[MmLlCcHhVvAaQqTtSsZzEe0-9.,\s+-]+$/.test(value)) continue
      if (/^(?:[xy][12]?|c[xy]|r[xy]?|width|height|opacity|stroke-width|viewBox|points)$/.test(key) && /^[0-9.,\s+%eE-]+$/.test(value)) continue
      return refuse()
    }
    if (name === 'svg' && !keys.has('xmlns')) return refuse()
    safe.push(tag)
  }
  if (!root || stack.length) return refuse()
  for (const f of result.fields) f.removable = true
  result.limits.push('Apenas estrutura vetorial simples. A forma visível pode conter dados pessoais. Título e descrição podem ser importantes para acessibilidade.')
  if (remove) {
    result.output = new TextEncoder().encode(safe.join('\n'))
    result.mime = 'image/svg+xml'
    result.ext = 'svg'
  }
  return result
}
