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

export async function collectLinks({previous=[],now=Date.now(),read=download,diagnose=()=>{},force=false,signal=new AbortController().signal}={}){
  if(!validTime(now)||typeof read!=='function'||typeof force!=='boolean')throw Error('Parâmetros de coleta inválidos.')
  const headers=history(previous)
  const entries=[],failed=[],skipped=[]
  const codes=new Set(['HTTP','SIZE','MIME','UTF8','TIMEOUT','ROWS','VOLUME'])
  function rejectSource(id,phase,error){
    failed.push(id)
    let code=phase
    try{if(codes.has(error?.code))code=error.code}catch{}
    diagnose({id,code})
  }
  // Uma fonte por vez limita a memória usada pelas respostas e pelos índices.
  for(const source of linkFeeds){
    checkAbort(signal)
    const {id,interval}=source
    const prior=headers.get(id)
    const bundled=linkSeed.find(item=>item.id===id)
    const baseline=prior??bundled
    const serial=(prior?.serial??0)+1
    if(!bundled||now<bundled.at||now<baseline.at||!Number.isSafeInteger(serial)){
      rejectSource(id,'HISTORY')
      continue
    }
    // A primeira emissão usa a coleta incorporada só como referência de
    // volume e data. Uma repetição no mesmo instante não cria outra edição.
    // Depois de atualizar a distribuição, um canal mais antigo seria recusado
    // pelo cliente. Recoletar só as origens que ficaram atrás do índice
    // incorporado. Nunca assinar a cópia incorporada como se fosse nova.
    const behind=prior&&prior.at<bundled.at
    if(prior&&(now===prior.at||!force&&!behind&&now-prior.at<interval-tolerance)){
      skipped.push(id)
      continue
    }
    let phase='NETWORK'
    try{
      const text=await read(source,signal)
      checkAbort(signal)
      phase='SCHEMA'
      const entry=await compileList(source,text,{signal,previous:baseline,now})
      checkAbort(signal)
      phase='INDEX'
      openLinkIndex(source,entry,now)
      entries.push({...entry,serial})
    }catch(error){
      checkAbort(signal)
      // Até os erros de JSON podem reproduzir a resposta do fornecedor.
      // A saída de diagnóstico contém somente identificadores conhecidos.
      rejectSource(id,phase,error)
    }
  }
  return {entries,failed,skipped}
}
