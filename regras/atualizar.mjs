// Utilitários para os ensaios com chave efêmera. A única emissão oficial
// pertence ao canal. Este módulo não abre uma chave nem grava dados.
import {createPublicKey,createHash,sign} from 'node:crypto'
import {gzipSync} from 'node:zlib'
import {signedBytes} from '../public/core/catalog.js'
export {testPack} from './testar-pacote.mjs'

export function publicText(key){
  return createPublicKey(key).export({format:'der',type:'spki'}).toString('base64')
}
export function makePack(catalog,key,serial=1,{appVersion,issued=new Date().toISOString()}={}){
  const compressed=gzipSync(JSON.stringify(catalog),{level:9})
  const pack={serial,issued,revision:catalog.revision,count:catalog.rules.length,
    sha256:createHash('sha256').update(compressed).digest('hex')}
  if(appVersion!==undefined)pack.appVersion=appVersion
  pack.signature=sign('sha256',signedBytes(pack),{key,dsaEncoding:'ieee-p1363'}).toString('base64')
  pack.payload=compressed.toString('base64')
  return pack
}

if(import.meta.main){
  console.error('Emissão local desativada. Para conferir o par assinado, use node regras/canal.mjs --conferir.')
  process.exitCode=1
}
