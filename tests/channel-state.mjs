// Uma execução futura do canal pode avançar sem substituir initial.js.
// Mantenha as verificações de privacidade nos dois casos.
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'
import assert from 'node:assert/strict'
import {initialPack} from '../public/assets/rules/initial.js'
const manifest=JSON.parse(readFileSync(new URL('../canal/manifest.json',import.meta.url)))
const changed=manifest.serial>initialPack.serial
const expected=changed?JSON.parse(readFileSync(new URL('../canal/regras.json',import.meta.url))):null
const hash=createHash('sha256').update(JSON.stringify(expected)).digest('hex')
export const channelPaths=['assets/rules/feed.json',...(changed?['assets/rules/regras.json']:[])]

export async function firstCheck(page,entry){
  const key='redact-rules-v1:'+encodeURIComponent(new URL(entry).pathname)
  const address=new URL(channelPaths[0],entry).href
  // Uma edição nova passa pelo ensaio Wasm antes da gravação. Aguarde a
  // resposta concreta e verifique os mesmos bytes, sem criar o cache no teste.
  const snapshot=()=>page.evaluate(async({key,address,changed})=>{
    if(!await caches.has(key))return null
    const cache=await caches.open(key)
    const response=await cache.match(address)
    if(!response)return null
    const keys=await cache.keys()
    const state=await response.json()
    const fields=changed?'checked,history,pack,previous':'checked,pack,previous'
    const bytes=new TextEncoder().encode(JSON.stringify(state.pack))
    const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
    const history=!changed||Array.isArray(state.history)&&state.history.length===2&&
      state.history.every(e=>Object.keys(e).sort().join(',')==='at,kind,serial'&&Number.isSafeInteger(e.at)&&Number.isInteger(e.serial))&&
      state.history[0].kind==='update'&&state.history[1].kind==='initial'
    return {
      valid:keys.length===1&&keys[0].url===address&&keys[0].method==='GET'&&history&&
        Object.keys(state).sort().join(',')===fields&&state.previous===null,
      hash:Array.from(digest,n=>n.toString(16).padStart(2,'0')).join(''),
      checked:state.checked
    }
  },{key,address,changed})
  const deadline=performance.now()+75000
  let result=await snapshot()
  while(!result&&performance.now()<deadline){
    await delay(100)
    result=await snapshot()
  }
  assert.ok(result,'A primeira consulta não gravou o cache técnico em 75 segundos')
  assert.ok(result.valid&&result.hash===hash,'Cache técnico fora do esquema da primeira consulta')
  assert.ok(Number.isSafeInteger(result.checked)&&result.checked>0&&result.checked<=Date.now())
  return result.checked
}
