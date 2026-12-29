import {textResidue} from './text-residue.js'
import {stillPrivacy} from './still-privacy.js'
import {imageFields} from './image-fields.js'
import {mediaPrivacy} from './media-privacy.js'
import {documentPrivacy} from './document-privacy.js'
import {svgPrivacy} from './svg-privacy.js'
import {transparentRGB} from './pixel-review.js'
import {detectText,textLimit} from './text.js'

export const textName = /\.(txt|log|md|jsonl?|csv|tsv|ya?ml|xml|html?|css|jsx?|tsx?|mjs|cjs|py|rb|go|rs|php|sh|sql|swift|java|c|cpp|h|cs|ps1|conf|ini|env|toml|bat|cmd|vbs|pl|lua|kt|r)$/i
export const privacyLimit = 32 * 1024 * 1024

export function signatureGroup(bytes) {
  const text = new TextDecoder().decode(bytes.subarray(0,4096))
  const head = String.fromCharCode(...bytes.subarray(0,12))
  if (/^(?:\x89PNG\r\n\x1a\n|\xff\xd8\xff|RIFF[\s\S]{4}WEBP)/.test(head)) return 'raster'
  if (/^(?:%PDF-|PK\x03\x04|PK\x05\x06|\xd0\xcf\x11\xe0)/.test(head)) return 'documents'
  let xml = text.trimStart()
  if (xml.startsWith('<?xml') && xml.includes('?>')) xml = xml.slice(xml.indexOf('?>')+2).trimStart()
  while (xml.startsWith('<!--') && xml.includes('-->')) xml = xml.slice(xml.indexOf('-->')+3).trimStart()
  if (/^(?:II[*+]\0|MM\0[*+]|GIF8)/.test(head) || (head.startsWith('BM') && bytes.length>=26 && !bytes[6] && !bytes[7] && !bytes[8] && !bytes[9]) || /^<svg[\s>]/i.test(xml)) return 'images'
  if (/^(?:ID3|fLaC|OggS|RIFF[\s\S]{4}WAVE|\xff[\xe0-\xff])/.test(head)) return 'audio'
  if (/^(?:\x1a\x45\xdf\xa3|RIFF[\s\S]{4}AVI )/.test(head)) return 'video'
  if (head.slice(4,8) === 'ftyp') {
    if (/(?:avif|heic|heif|mif1|heix|avis)/.test(head)) return 'images'
    return head.endsWith('M4A ') ? 'audio' : 'video'
  }
  if ((head.startsWith('MZ') && bytes.length>=64 && !bytes[3]) || /^\x7fELF/.test(head)) return 'other'
  return ''
}

export function categoryFor(file, format = '') {
  const ext = file.name.split('.').at(-1).toLowerCase()
  if (/^(?:weba|mka)$/.test(ext) && /^(?:WebM|Matroska)/.test(format)) return 'audio'
  const byKind = /^(?:EML|vCard|iCalendar|ZIP)/i.test(format)||/^(?:eml|vcf|vcard|ics)$/.test(ext) ? 'other' : /^(?:HEIF|HEIC|AVIF|TIFF|PNG|JPEG|GIF|WebP|SVG|Imagem)/i.test(format) ? 'images' :
    /^(?:MP3|WAV|FLAC|M4A|OGG|Áudio)/i.test(format) ? 'audio' :
    /^(?:MP4|AVI\b|MOV|Matroska|MKV|WebM|Vídeo)/i.test(format) ? 'video' :
    /^(?:PDF|DOCX|XLSX|PPTX|Office|Documento|Word|Excel|PowerPoint|OpenDocument|OLE)/i.test(format) ? 'documents' : ''
  return byKind || (/^(?:png|gif|jpg|jpeg|webp|heic|heif|tiff?|avif|svg|dng|bmp)$/.test(ext) ? 'images' :
    /^(?:mp3|wav|wave|flac|m4[ab]|ogg|aac|aiff|opus|mka|weba)$/.test(ext) ? 'audio' :
    /^(?:mp4|mov|avi|mkv|webm|qt|m4v)$/.test(ext) ? 'video' :
    /^(?:pdf|doc[xm]?|xls[xm]?|ppt[xm]?|od[stp]|rtf)$/.test(ext) ? 'documents' :
    textName.test(file.name) || file.type.startsWith('text/') ? 'text' : 'other')
}

async function privateRead({bytes, extension, remove, total, validPng}) {
  const image = imageFields(bytes,total)
  if (image && image.format !== 'TIFF') {
    if (remove) throw Error()
    if (validPng && image.format === 'PNG' && [4,6].includes(bytes[25])) {
      let alpha
      try { alpha = await transparentRGB(bytes) } catch {}
      if (alpha) image.fields.push(alpha)
      else image.limits.push('As cores invisíveis não puderam ser conferidas. A leitura requer PNG de 8 bits com alfa e sem entrelaçamento.')
    }
    return image
  }
  for (const read of [stillPrivacy,documentPrivacy,mediaPrivacy,textResidue,svgPrivacy]) {
    const item = await read(bytes,extension,null)
    if (!item) continue
    if (!remove) {
      if (image && item.fields.some(f => f.code === 'still.structure')) {
        item.fields.push(...image.fields)
        item.limits.push(...image.limits)
      }
      return item
    }
    if (!remove.length || !remove.every(id => item.fields.some(f => f.removable && f.code === id))) throw Error()
    const generated = await read(bytes,extension,remove)
    if (generated.ext !== extension || !/^(pdf|docx|xlsx|pptx|mp[34]|wav|wave|flac|avi|mov|m4[abv]|qt|mkv|webm|mka|weba|zip|svg|tiff?|gif|eml|vcf|vcard|ics)$/.test(extension) ||
        !(generated.output instanceof Uint8Array) || generated.output.length === 0 || generated.output.length > 33554432 ||
        !item.extensions.includes(extension)) throw Error()
    const after = await read(generated.output,extension,null)
    if (!after || after.format !== item.format ||
        after.fields.some(f => remove.includes(f.code) || f.state === 'failed' || f.state === 'incomplete')) throw Error()
    return {output:generated.output, ext:generated.ext, mime:generated.mime, after}
  }
  if (remove) throw Error()
  return null
}

export async function inspectPrivacy(file,{signal,remove=null,validPng=false,timeout=12000}={}) {
  signal?.throwIfAborted()
  const empty = {fields:[],limits:[]}
  const fail = message => {
    if (remove) throw Error('Cópia bloqueada. Não foi possível validar a remoção e a estrutura do arquivo.')
    return {...empty, failed:message}
  }
  const extension = /\.([a-z0-9]{1,12})$/i.exec(file.name)?.[1].toLowerCase() || ''
  const max = validPng ? 40 * 1024 * 1024 : privacyLimit
  if (file.size > max) return fail('O leitor de campos detalhados não foi executado acima de ' + max / 1048576 + ' MiB.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  signal?.throwIfAborted()
  const code = [imageFields,stillPrivacy,documentPrivacy,mediaPrivacy,textResidue,svgPrivacy,transparentRGB,privateRead].map(fn => fn.toString()).join('\n') +
    '\nonmessage=async e=>{try{const item=await privateRead(e.data);postMessage({item},item?.output?[item.output.buffer]:[])}catch{postMessage({failed:true})}}'
  const url = URL.createObjectURL(new Blob([code],{type:'text/javascript'}))
  let worker, timer, abort, result
  try {
    worker = new Worker(url)
    result = await new Promise((resolve,reject) => {
      abort = () => reject(signal.reason)
      signal?.addEventListener('abort',abort,{once:true})
      timer = setTimeout(() => resolve({timeout:true}),timeout)
      worker.onmessage = e => resolve(e.data)
      worker.onerror = worker.onmessageerror = () => resolve({failed:true})
      worker.postMessage({bytes,extension,remove,total:file.size,validPng},[bytes.buffer])
    })
  } catch {
    signal?.throwIfAborted()
    return fail('A leitura isolada não está disponível neste navegador.')
  } finally {
    if (abort) signal?.removeEventListener('abort',abort)
    worker?.terminate()
    clearTimeout(timer)
    URL.revokeObjectURL(url)
  }
  if (result.timeout) return fail('Tempo de leitura esgotado. Os campos não foram confirmados.')
  if (result.failed) return fail('Leitura detalhada interrompida por estrutura incompatível ou inválida.')
  const item = result.item
  if (!item) return empty
  if (!remove && item.extensions?.length && !item.extensions.includes(extension)) {
    item.limits.push('A extensão não corresponde à estrutura. A gravação neste formato ficou bloqueada.')
    for (const f of item.fields) f.removable = false
  }
  return item
}

export async function textFacts(file,signal) {
  if (/\.(eml|vcf|vcard|ics|svg)$/i.test(file.name) || (!textName.test(file.name) && !file.type.startsWith('text/'))) return null
  const facts = {fields:[], limits:[]}
  const add = (name,label,count,risk,action) => facts.fields.push({code:'text.'+name, label, value:String(count),
    state:'found', origin:'inferred', risk, action})
  try {
    if (file.size > textLimit * 4) throw Error()
    const bytes = new Uint8Array(await file.arrayBuffer())
    signal?.throwIfAborted()
    if (signatureGroup(bytes)) return null
    const text = new TextDecoder('utf-8',{fatal:true}).decode(bytes)
    const counts = new Map()
    for (const {type,label} of detectText(text)) {
      const current = counts.get(type) || {label,n:0}
      current.n++
      counts.set(type,current)
    }
    for (const [type,{label,n}] of counts) add(type.toLowerCase(),label+' no texto',n,'privacy',
      'Padrão encontrado no texto. Confira os trechos em Proteger arquivo antes de encaminhar.')
    const bidi = text.match(/[\u202a-\u202e\u2066-\u2069\u200b-\u200f\ufeff]/g)
    if (bidi) add('controls','Controles invisíveis ou de direção',bidi.length,'warning',
      'Podem alterar a ordem aparente do código. Revise a origem antes de reutilizar.')
    if (/\.(csv|tsv)$/i.test(file.name) && /(?:^|[,;\t\n])[\t ]*"?[=+@-]/.test(text)) {
      add('formula','Possível fórmula em planilha','Indício','warning','Importe como texto. Uma planilha pode interpretar fórmulas ao abrir.')
    }
    const dynamic = /\b(?:eval[ \t]*\(|Invoke-Expression\b|new[ \t]+Function[ \t]*\()/i.test(text)
    const network = /\b(?:fetch[ \t]*\(|Invoke-WebRequest\b|Invoke-RestMethod\b|curl[ \t]|wget[ \t]|requests\.get[ \t]*\()/i.test(text)
    const readClipboard = /\b(?:navigator\.clipboard\.read(?:Text)?[ \t]*\(|Get-Clipboard\b|pbpaste\b)/i.test(text)
    if (dynamic) add('dynamic','Possível interpretação dinâmica de código','Indício','warning',
      'O texto menciona uma operação que pode transformar dados em instruções. Confira a origem antes de usar. Pode ser um exemplo ou comentário.')
    if (network) add('network','Referência a acesso à rede','Indício',dynamic||readClipboard?'warning':'',
      'Há marcas de uma operação de rede. Confira a finalidade e o destino antes de reutilizar o trecho. Nenhuma conexão foi feita pela análise.')
    if (readClipboard) add('clipboard','Referência à leitura da área de transferência','Indício','warning',
      'O texto menciona leitura do que você copiou. A presença da instrução não confirma que ela seria executada.')
    facts.text = true
    facts.limits.push('Texto UTF-8 inspecionado por padrões. O código não foi executado. Dados fora desses padrões podem passar.')
  } catch {
    signal?.throwIfAborted()
    facts.failed = 'Texto não examinado por completo. O leitor aceita UTF-8 com até 250 mil caracteres e 5 mil marcações.'
  }
  return facts
}

export function mergeFields(sheet, extra) {
  if (!extra) return sheet
  if (extra.format && (!sheet.format || ['ISO BMFF','ZIP','ID3'].includes(sheet.format))) {
    sheet.format = extra.format
    sheet.extensions = extra.extensions
  }
  if (extra.failed) sheet.failed = [sheet.failed,extra.failed].filter(Boolean).join(' ')
  if (extra.text) sheet.text = true
  sheet.fields.push(...extra.fields)
  sheet.limits = [...new Set([...sheet.limits, ...extra.limits])]
  if (sheet.format || sheet.text) sheet.limits = sheet.limits.filter(v => !v.startsWith('Não há ficha especializada'))
  return sheet
}
