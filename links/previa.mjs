// Simula as duas pontas com a coleta já incorporada. A chave privada
// existe só durante a montagem e nunca entra no servidor ou no HTML.
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync,mkdtempSync,realpathSync} from 'node:fs'
import {join,dirname,basename} from 'node:path'
import {disposable,signChannel} from './sign.mjs'
import {buildStatic,preview} from '../static.mjs'
import {linkSeed} from '../public/assets/links/seed.js'
import {linkBundle} from '../public/core/link-channel.js'
import {collectLinks} from './collect.mjs'

async function demo(refresh){
  const {privateKey,publicKey}=disposable()
  // O relógio do ensaio preserva a data original. O navegador continua
  // a expirar as bases pela hora real, mesmo que o ensaio seja reiniciado.
  const now=refresh?Date.now():Math.max(...linkSeed.map(e=>e.at))
  const entries=refresh?(await collectLinks({now})).entries:linkSeed.map(e=>({...e,serial:1}))
  if(entries.length!==4)throw Error('Não foi possível confirmar as quatro fontes.')
  const {files,packets}=await signChannel({entries,privateKey,now})
  return {publicKey,files,packets}
}
export function offlineHtml(source,publicKey){
  const html=source.replaceAll('\r\n','\n')
    .replace(/const linkPublicKey=(?:'[^']*'|"[^"]*")/,'const linkPublicKey='+JSON.stringify(publicKey))
    .replace('const linkPreview=false','const linkPreview=true')
    .replace(/; connect-src [^;]+;/,"; connect-src 'none';")
    .replace('<meta charset="utf-8">','<meta charset="utf-8">\n<meta name="redact-isolated" content="true">')
  const script=html.match(/<script type="module">([\s\S]*?)<\/script>/)?.[1]
  if(!script?.includes(publicKey)||!script.includes('const linkPreview=true')||!html.includes("connect-src 'none';"))throw Error('Reconstrua Redact.html antes do ensaio.')
  const hash=createHash('sha256').update(script).digest('base64')
  return html.replace(/script-src 'sha256-[\w+/=]+'/, "script-src 'sha256-"+hash+"'")
}
if(import.meta.main){
  if(process.argv.length>3||process.argv[2]&&process.argv[2]!=='--atualizar')throw Error('Uso: node links/previa.mjs [--atualizar]')
  const folder=await buildStatic('pages')
  const {publicKey,files,packets}=await demo(process.argv[2]==='--atualizar')
  const local=dirname(folder)
  const pair=mkdtempSync(join(local,'ensaio-links-'))
  if(dirname(realpathSync(pair))!==local)throw Error('Diretório inválido.')
  const offline=offlineHtml(readFileSync(new URL('../Redact.html',import.meta.url),'utf8'),publicKey)
  writeFileSync(join(pair,'Redact-Offline.html'),offline,{flag:'wx'})
  writeFileSync(join(pair,'Bases-Redact.json'),JSON.stringify(linkBundle(packets)),{flag:'wx'})
  console.log('Par de ensaio offline em .local/'+basename(pair)+'/ — HTML e pacote com a mesma chave temporária.')
  const server=preview(folder,Number(process.env.REDACT_PORT||4196),true,{publicKey,files})
  server.on('listening',()=>console.log('Prévia assinada em http://127.0.0.1:'+server.address().port+'/devnhack-redact/#downloads'))
}
