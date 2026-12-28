import {sha256,bytesToHex} from '../assets/sha256/noble.js'

// Um único estado SHA-256 para todos os bytes. Cada leitura dá ao navegador
// uma oportunidade de atualizar o progresso e receber o pedido de cancelamento.
const chunkSize=1024*1024

export async function hashFile(file,{signal,onProgress}={}){
  signal?.throwIfAborted()
  if(!(file instanceof Blob))throw Error('Escolha um arquivo para calcular o SHA-256.')
  const size=file.size
  const state=sha256.create()
  let digest
  function progress(fraction){
    onProgress?.(fraction)
    signal?.throwIfAborted()
  }
  try{
    progress(0)
    for(let start=0;start<size;start+=chunkSize){
      const end=Math.min(size,start+chunkSize)
      let chunk
      try{
        chunk=new Uint8Array(await file.slice(start,end).arrayBuffer())
        signal?.throwIfAborted()
        if(chunk.length!==end-start)throw Error()
        state.update(chunk)
      }catch{
        signal?.throwIfAborted()
        throw Error('Não foi possível ler todos os bytes para calcular o SHA-256.')
      }finally{
        chunk?.fill(0)
      }
      if(end<size)progress(end/size)
    }
    digest=state.digest()
    progress(1)
    return bytesToHex(digest)
  }finally{
    state.destroy()
    digest?.fill(0)
  }
}
