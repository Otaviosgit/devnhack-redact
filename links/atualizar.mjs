// Reconstrução explícita do índice incorporado. Nenhuma URL analisada entra
// nesta rotina. Mantém somente impressões dos alertas e domínios públicos do BCB.
import {readFile,writeFile,mkdir,rename,rm} from 'node:fs/promises'
import {linkFeeds,compileList,openLinkIndex} from '../public/core/link-feeds.js'
import {readLinkList} from '../public/core/link-transport.js'

const dir=new URL('../public/assets/links/',import.meta.url)
const seed=new URL('seed.js',dir)
const notice=new URL('LICENSE.txt',dir)
const licenseURL='https://raw.githubusercontent.com/phishdestroy/destroylist/main/LICENSE'
async function update(){
  const controller=new AbortController()
  const license=await readLinkList(licenseURL,controller.signal,8000)
  if(!license.startsWith('MIT License')||!license.includes('PhishDestroy')||!license.includes('Permission is hereby granted')||
    !license.replace(/\s+/g,' ').includes('DEALINGS IN THE SOFTWARE.'))throw Error('Confira a licença da fonte.')
  const credits='PhishDestroy · Primary Live e Primary Content\nhttps://github.com/phishdestroy/destroylist\n'+
    'Local transformation: filter hosts, deduplicate, retain sorted 128-bit SHA-256 prefixes.\n\n'+license.replaceAll('\r\n','\n').trim()+'\n'
  let old=[]
  try{
    const data=await readFile(seed,'utf8')
    old=JSON.parse(data.slice('export const linkSeed='.length))
  }catch(e){if(e.code!=='ENOENT')throw e}
  let licensed=false
  try{
    const previousLicense=await readFile(notice,'utf8')
    if(previousLicense.replaceAll('\r\n','\n')!==credits)throw Error('A licença mudou. Revise os termos.')
    licensed=true
  }catch(e){if(e.code!=='ENOENT')throw e}
  const updated=[]
  for(const source of linkFeeds){
    const previous=old.find(item=>item.id===source.id)
    if(previous)openLinkIndex(source,previous)
    const now=Date.now()
    const text=await readLinkList(source.url,controller.signal,source.limit,source.json)
    const entry=await compileList(source,text,{previous,now})
    openLinkIndex(source,entry)
    updated.push(entry)
    console.log(source.title,entry.count,'hosts,',entry.br,'com final .br, coleta',new Date(entry.at).toISOString())
  }
  await mkdir(dir,{recursive:true})
  if(!licensed)await writeFile(notice,credits,{flag:'wx'})
  const tmp=new URL('seed-'+process.pid+'.tmp',dir)
  await writeFile(tmp,'export const linkSeed='+JSON.stringify(updated)+'\n',{flag:'wx'})
  try{await rename(tmp,seed)}finally{await rm(tmp,{force:true})}
}
if(import.meta.main)update().catch(e=>{
  console.error('Índice não atualizado.',e.constructor===Error&&e.message.length<80?e.message:'Falha ao conferir as fontes.')
  process.exitCode=1
})
