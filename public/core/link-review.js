import {inspectBrazilianLink} from './link-br.js'

// Triagem de texto. URL normaliza o endereço sem visitar a página.
// Nenhum trecho fornecido pelo usuário é interpolado nas explicações.
const shorteners = new Set([
  'bit.ly', 't.co', 'tinyurl.com', 'is.gd', 'cutt.ly', 'rb.gy', 'ow.ly',
  'buff.ly', 'goo.gl', 'shorturl.at', 'rebrand.ly', 'lnkd.in', 's.id'
])
const hiddenChars = /[\p{Default_Ignorable_Code_Point}\p{Cc}\p{Zl}\p{Zp}]/u
const activeSuffix = /\.(?:exe|msi|msp|msix|appx|scr|com|bat|cmd|pif|ps1|sh|js|jse|vbs|vbe|wsf|hta|jar|dll|reg|lnk|url|apk|dmg|pkg|app|deb|rpm|iso|img|docm|dotm|xlsm|xlam|pptm|ppam)$/i
const documentSuffix = /\.(?:pdf|docx?|xlsx?|pptx?|rtf|txt|csv|jpe?g|png|webp|gif|mp[34]|zip|rar)$/i
const redirectKey = /^(?:url|redirect(?:to|uri|url)?|redir|next|return(?:to|url)?|dest(?:ination)?|target|continue|forward|goto|link|out)$/i
const sensitiveKey = /(?:token|apikey|password|passwd|senha|secret|signature|credential|session|^key$|^sig$|^code$|^auth(?:orization)?$|^jwt$|^sid$)/i
const filenameKey = /^(?:file|filename|download|name|responsecontentdisposition)$/i

// Decodifica uma camada para os testes locais, sem alterar a URL de destino.
// O algoritmo de formulário tolera escapes parciais. Preserva os sinais + e &.
function decoded(s) {
  return new URLSearchParams('v=' + s.replaceAll('&', '%26').replaceAll('+', '%2B')).get('v')
}

function filenameRisk(value) {
  const filename = value.split(/[\\/]/).at(-1).split(';', 1)[0].replace(/[\s.'"]+$/u, '')
  if (!activeSuffix.test(filename)) return 0
  return documentSuffix.test(filename.slice(0, filename.lastIndexOf('.'))) ? 2 : 1
}

function analyze(raw) {
  if (typeof raw !== 'string' || raw.length > 4096 || /[\ud800-\udfff]/u.test(raw)) throw Error()
  const address = raw.trim()
  const authority = /^https?:\/\/([^\\/?#]+)/i.exec(address)?.[1]
  if (!authority) throw Error()
  const url = new URL(address)
  const host = url.hostname
  const name = host.replace(/\.$/, '')
  const ipv6 = host.startsWith('[')
  if (!ipv6 && (name.length > 253 || name.split('.').some(label => !/^[a-z0-9_-]{1,63}$/i.test(label)))) {
    throw Error()
  }
  const protocol = url.protocol.slice(0, -1)
  const findings = []
  const add = (level, code, title, detail, scope = 'open') => findings.push({level, code, title, detail, scope})

  if (authority.includes('@')) {
    add('danger', 'link.userinfo', 'Texto antes de @', 'O servidor vem depois do último @. O texto anterior pode imitar outro site ou conter credenciais.', 'both')
  }
  if (hiddenChars.test(decoded(raw))) {
    const direction = /[\u202a-\u202e\u2066-\u2069\u200e\u200f\u061c]/u.test(decoded(raw))
    add('danger', 'link.control', 'Caracteres invisíveis ou de controle', direction
      ? 'Há marcas de direção que podem inverter a exibição de partes do endereço. Peça o endereço por outro canal.'
      : 'Há um caractere oculto, um separador ou uma quebra de linha que pode mudar a leitura do endereço. Peça um novo link.')
  }
  if (address.includes('\\')) {
    add('warning', 'link.backslash', 'Barra invertida', 'O navegador pode interpretar essa barra como uma divisão do endereço. Confira o host reconhecido.')
  }
  const path = decoded(url.pathname)
  findings.push(...inspectBrazilianLink(name, path))
  if (protocol === 'http') {
    add('warning', 'link.http', 'Conexão HTTP', 'O endereço começa sem proteção de transporte. Procure a página HTTPS oficial do fornecedor.')
  }
  if (ipv6 || /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    add('warning', 'link.ip', 'Endereço IP direto', 'O endereço usa um IP. Confirme com o remetente se ele corresponde ao servidor esperado.')
  } else if (/(?:^|\.)xn--/i.test(name) || /[^\x00-\x7f]/.test(decoded(authority.split('@').at(-1)))) {
    add('warning', 'link.idn', 'Domínio internacionalizado', 'Letras de alfabetos diferentes podem parecer iguais. O navegador pode usar o prefixo xn-- para representar essas letras. Confira a grafia com a do site oficial.')
  }
  if (url.port) {
    add('warning', 'link.port', 'Porta fora do padrão', 'O serviço usa uma porta diferente da habitual para esse protocolo. Confirme se era a esperada.')
  }

  let risk = filenameRisk(path)
  let indirect = false
  let secret = /\/(?:reset|auth|token|verify|invite)\/[^/]+/i.test(path)
  const fragment = new URLSearchParams(url.hash.slice(1).split('?').at(-1))
  for (const params of [url.searchParams, fragment]) {
    for (const [key, value] of params) {
      if (!value) continue
      const normalized = key.replace(/[-_.]/g, '')
      if (redirectKey.test(normalized) || /^(?:https?:)?\/\//i.test(value.trimStart())) indirect = true
      if (sensitiveKey.test(normalized) || /^[\w.-]{32,}={0,2}$/.test(value)) secret = true
      if (filenameKey.test(normalized)) {
        for (const part of value.split(';')) risk = Math.max(risk, filenameRisk(part))
      }
    }
  }
  if (shorteners.has(name.replace(/^www\./, ''))) {
    add('warning', 'link.short', 'Link encurtado', 'O endereço usa um encurtador conhecido. Peça o link direto antes de prosseguir.')
  }
  if (indirect) {
    add('warning', 'link.redirect', 'Possível redirecionamento', 'Um parâmetro sugere outro destino. Confirme por conta própria a página oficial do download.')
  }
  if (risk === 2) {
    add('danger', 'link.double', 'Dupla extensão suspeita', 'O nome sugere um documento ou mídia, mas termina com uma extensão associada a programas ou conteúdo ativo.')
  } else if (risk === 1) {
    add('warning', 'link.active', 'Download com extensão sensível', 'O nome sugere um programa, script, atalho ou formato com conteúdo ativo. Confirme a origem antes de baixar.')
  }
  if (secret) {
    add('warning', 'link.token', 'Possível token de acesso', 'O link pode conceder acesso privado ou temporário. Evite compartilhá-lo ou colá-lo em verificadores externos.', 'share')
  }
  add('limit', 'link.only', 'Somente o endereço foi examinado', 'Nenhum site foi acessado. O destino final, o conteúdo do arquivo e a presença de vírus continuam desconhecidos.')
  return {host, protocol, port:url.port, findings}
}

export function inspectLink(raw) {
  try {
    return analyze(raw)
  } catch {
    // Exceções nativas podem carregar a entrada completa em campos ou mensagens.
    throw new Error('Cole um endereço válido começando com http:// ou https://, com até 4.096 caracteres.')
  } finally {
    // Limpa a referência implícita ao último texto processado por RegExp.
    /^$/.test('')
  }
}
