import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {hashFile} from '../public/core/large.js'

const MiB=1024*1024
const reference=data=>createHash('sha256').update(data).digest('hex')

test('SHA-256 incremental · compara com Node nos limites de bloco e leitura',async()=>{
  for(const size of [0,1,55,56,63,64,65,MiB-1,MiB,MiB+1,3*MiB+37]){
    const source=Buffer.alloc(size)
    for(let i=0;i<size;i++)source[i]=(i*71+(i>>>16))&255
    const blob=new Blob([source])
    const fractions=[]
    const actual=await hashFile(blob,{onProgress:f=>fractions.push(f)})
    assert.equal(actual,reference(source))
    assert.equal(fractions[0],0)
    assert.equal(fractions.at(-1),1)
    assert.ok(fractions.every((f,i)=>i===0||f>fractions[i-1]))
    assert.deepEqual(new Uint8Array(await blob.arrayBuffer()),new Uint8Array(source))
  }
  await assert.rejects(hashFile({size:1}),/Escolha um arquivo/)
})

test('SHA-256 incremental · lê uma fatia de cada vez e limpa sua cópia',async()=>{
  const source=Buffer.alloc(2*MiB+11,0x7c)
  let offset=0,last
  class Probe extends Blob{
    arrayBuffer(){assert.fail('Leitura integral não permitida')}
    slice(start,end){
      if(last)assert.ok(last.every(x=>x===0))
      assert.equal(start,offset)
      assert.ok(end>start&&end-start<=MiB)
      offset=end
      last=new Uint8Array(source.subarray(start,end))
      return {arrayBuffer:async()=>last.buffer}
    }
  }
  assert.equal(await hashFile(new Probe([source])),reference(source))
  assert.equal(offset,source.length)
  assert.ok(last.every(x=>x===0))
})

test('SHA-256 incremental · cancelar antes, durante ou ao concluir impede retorno parcial',async()=>{
  for(const phase of ['antes','leitura','progresso','fim']){
    const controller=new AbortController()
    let reads=0,last
    class Probe extends Blob{
      slice(start,end){
        reads++
        last=new Uint8Array(end-start).fill(0x7c)
        return {arrayBuffer:async()=>{
          if(phase==='leitura')controller.abort()
          return last.buffer
        }}
      }
    }
    const blob=new Probe([new Uint8Array(MiB+33)])
    if(phase==='antes')controller.abort()
    await assert.rejects(hashFile(blob,{
      signal:controller.signal,
      onProgress:f=>{
        if((phase==='progresso'&&f>0&&f<1)||(phase==='fim'&&f===1))controller.abort()
      }
    }),{name:'AbortError'})
    assert.equal(reads,phase==='antes'?0:phase==='fim'?2:1)
    if(last)assert.ok(last.every(x=>x===0))
  }
})

test('SHA-256 incremental · falhas e leitura incompleta não revelam detalhes',async()=>{
  class Missing extends Blob{
    slice(){throw Error('marcador-ficticio-184')}
  }
  const short=new Uint8Array([7])
  class Short extends Blob{
    slice(){return {arrayBuffer:async()=>short.buffer}}
  }
  for(const input of [new Missing(['abc']),new Short(['abc'])]){
    const fractions=[]
    await assert.rejects(hashFile(input,{onProgress:f=>fractions.push(f)}),{
      message:'Não foi possível ler todos os bytes para calcular o SHA-256.'
    })
    assert.deepEqual(fractions,[0])
  }
  assert.equal(short[0],0)
  assert.equal(await hashFile(new Blob(['abc'])),reference('abc'))
})

// Ensaio estendido manual com a mesma API Blob. Reutiliza uma parte imutável
// para compor a entrada de 1 GiB sem alocar um vetor desse tamanho no teste.
if(process.env.REDACT_TEST_GIB==='1'){
  test('SHA-256 incremental · arquivo sintético de 1 GiB e última parte distinta',async()=>{
    const sample=Buffer.alloc(MiB,0x35)
    const tail=Buffer.alloc(MiB,0xa7)
    const parts=Array(1023).fill(new Blob([sample]))
    const file=new Blob([...parts,tail])
    assert.equal(file.size,1024*MiB)
    const h=createHash('sha256')
    for(let i=0;i<1023;i++)h.update(sample)
    const expected=h.update(tail).digest('hex')
    const fractions=[]
    assert.equal(await hashFile(file,{onProgress:f=>fractions.push(f)}),expected)
    assert.equal(fractions.length,1025)
    assert.equal(fractions.at(-1),1)
  })
}
