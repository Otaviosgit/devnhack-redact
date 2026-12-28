// O chamador verifica o manifesto assinado antes da coleta e é o único
// responsável por mesclar e assinar os resultados. Esta etapa não grava dados.
import {linkSeed} from '../public/assets/links/seed.js'
import {compileList,linkFeeds,openLinkIndex} from '../public/core/link-feeds.js'
import {readLinkList} from '../public/core/link-transport.js'

const tolerance=10*60*1000
const download=(source,signal)=>readLinkList(source.url,signal,source.limit,source.json)
const validTime=n=>Number.isSafeInteger(n)&&n>0&&n<=8640000000000000

function history(previous){
  if(!Array.isArray(previous))throw Error('Histórico de fontes inválido.')
  const headers=new Map()
  for(const item of previous){
    const source=linkFeeds.find(f=>f.id===item?.id)
    if(!source||headers.has(source.id)||!validTime(item.at)||
      !Number.isSafeInteger(item.serial)||item.serial<1||
      !Number.isSafeInteger(item.count)||item.count<source.min||item.count>source.max)
      throw Error('Histórico de fontes inválido.')
    const {id,at,count,serial}=item
    headers.set(id,{id,at,count,serial})
  }
  return headers
}

function checkAbort(signal){
  if(signal.aborted)throw new DOMException('Coleta cancelada.','AbortError')
}

export async function collectLinks({previous=[],now=Date.now(),read=download,force=false,signal=new AbortController().signal}={}){
  if(!validTime(now)||typeof read!=='function'||typeof force!=='boolean')throw Error('Parâmetros de coleta inválidos.')
  const headers=history(previous)
  const entries=[],failed=[],skipped=[]
  // Uma fonte por vez limita a memória usada pelas respostas e pelos índices.
  for(const source of linkFeeds){
    checkAbort(signal)
    const {id,interval}=source
    const prior=headers.get(id)
    const baseline=prior??linkSeed.find(item=>item.id===id)
    const serial=(prior?.serial??0)+1
    if(!baseline||now<baseline.at||!Number.isSafeInteger(serial)){
      failed.push(id)
      continue
    }
    // A primeira emissão usa a coleta incorporada só como referência de
    // volume e data. Uma repetição no mesmo instante não cria outra edição.
    if(prior&&(now===prior.at||!force&&now-prior.at<interval-tolerance)){
      skipped.push(id)
      continue
    }
    try{
      const text=await read(source,signal)
      checkAbort(signal)
      const entry=await compileList(source,text,{signal,previous:baseline,now})
      checkAbort(signal)
      openLinkIndex(source,entry,now)
      entries.push({...entry,serial})
    }catch{
      checkAbort(signal)
      // Até os erros de JSON podem reproduzir a resposta do fornecedor.
      // A saída de diagnóstico contém somente identificadores conhecidos.
      failed.push(id)
    }
  }
  return {entries,failed,skipped}
}
