import {linkRoot,linkLimits} from './public/core/link-channel.js'
import {readLinkList} from './public/core/link-transport.js'

// Mesma lista fechada para o transporte e a política de rede do worker.
const linkPaths=Object.keys(linkLimits)
export const linkOrigins=linkPaths.map(id=>linkRoot+id+'.json').join(' ')
export function linkWorker(local=false){
  const root=local?'./canal-links/':linkRoot
  const routes=linkPaths.map(id=>['redact:links:'+id+':v2',[root+id+'.json',linkLimits[id]+(id==='manifest'?0:64),'channel']])
  return 'const LINK_URLS='+JSON.stringify(Object.fromEntries(routes))+
    ';\n'+readLinkList.toString().replaceAll('\r\n','\n')+'\n'
}

// Lista explícita de distribuição e de cache. Arquivos soltos nunca são incluídos.
export const assets = Object.freeze([
  'index.html','app.js','style.css','protection.css','marca.svg','fonts.css',
  'core/image-fields.js','core/text-residue.js','core/still-privacy.js','core/pixel-review.js','core/privacy.js','core/document-privacy.js','core/media-privacy.js','core/svg-privacy.js','ui/field-picker.js','ui/privacy-desk.js',
  'core/batch.js','core/image.js','core/image-input.js','core/ocr.js','core/png.js','core/text.js',
  'core/download.js','core/zip-review.js','core/link-review.js','ui/downloads.js','ui/clamav.js',
  'core/yara.js','core/yara-rules.js','assets/yara-x/engine.js','assets/yara-x/LICENSE.txt',
  'core/large.js','assets/sha256/noble.js','assets/sha256/LICENSE.txt','core/catalog.js','core/updates.js','core/channel.js','assets/rules/initial.js','assets/rules/LICENSE.txt','ui/protection.js',
  'ui/board.js','ui/icons.js','ui/review.js','ui/sample.js',
  'assets/qr/decoder.js','assets/qr/LICENSE.txt','core/media-fields.js','core/document-fields.js','core/message-fields.js','core/file-sheet.js','ui/file-sheet.js','ui/compare.js','core/rdap.js','core/assistant.js',
  'check.css','photo.css','domain.css','core/assessment.js','ui/settings.js','core/photo.js','ui/photo-review.js',
  'core/domains.js','ui/domain-review.js','assets/psl/list.js','assets/psl/LICENSE.txt',
  'core/link-br.js','core/link-feeds.js','core/link-transport.js','core/link-store.js','core/link-archive.js','core/link-channel.js','core/link-trust.js','core/link-updates.js','ui/link-safety.js','assets/links/seed.js','assets/links/LICENSE.txt','assets/links/SOURCES.txt','link-safety.css','workspace.css',
  'assets/fonts/archivo.woff2','assets/fonts/plex.woff2','assets/fonts/archivo-OFL.txt',
  'assets/fonts/ibmplexmono-OFL.txt','assets/lucide-LICENSE.txt'
])

// Estes dados variam sem trocar o código ou o cache da aplicação.
export const channelFiles=Object.freeze({
  'assets/rules/feed.json':'canal/manifest.json',
  'assets/rules/regras.json':'canal/regras.json'
})
export const staticFiles=Object.freeze([...assets,'sw.js','LICENSE.txt',...Object.keys(channelFiles)])
