import assert from 'node:assert/strict'
import test from 'node:test'

// Ensaio em memória. Edições, datas, transições e domínios são fictícios.
// Não é um leitor de nenhum dos formatos publicados pelo CERT Polska.
const minute=60_000
const start=Date.UTC(2026,0,1)
const july=Date.UTC(2026,6,1)
const listed='aviso.exemplo.test'
const entry=(name=listed,until=july)=>({name,until})
const snapshot=(edition=1,at=start,add=[entry()])=>({edition,at,full:true,add,remove:[]})
const change=(edition,at,add=[],remove=[])=>({edition,at,full:false,add,remove})

// Só os nomes ASCII reservados dos testes. Sem URLs, caminhos ou resolução.
function host(text){
  if(typeof text!=='string'||text.length>254)return null
  const name=text.toLowerCase().replace(/\.$/,'')
  if(name.length>253||!name.endsWith('.test'))return null
  return name.split('.').every(label=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))?name:null
}

const advice={
  missing:'Sem edição disponível para comparar.',
  stale:'Edição desatualizada. Aguarde uma atualização completa.',
  invalid:'Atualização inválida. Não foi possível concluir a comparação.',
  gap:'Faltam alterações. Aguarde uma edição completa.',
  skipped:'Nome fora do escopo desta simulação.',
  hit:'Há um alerta para este nome ou um domínio acima dele. Evite entrar e confirme a origem.',
  absent:'Sem correspondência nesta edição. Isso não descarta fraude. Confira o endereço por um canal conhecido.'
}

function simulation(){
  let edition=0,at=null,active=new Map(),fault='missing'
  function apply(update,now){
    const {edition:next,at:issued,full,add,remove}=update??{}
    if(!Number.isSafeInteger(next)||next<=edition||!Number.isSafeInteger(issued)||!Number.isSafeInteger(now)||
      issued>now||(at!==null&&issued<at)||typeof full!=='boolean'||!Array.isArray(add)||!Array.isArray(remove)||
      (full&&remove.length))return fault='invalid'
    if(now-issued>=5*minute)return fault='stale'
    // A numeração sequencial existe apenas no ensaio. Uma alteração isolada
    // não recompõe uma sequência perdida nem uma base antiga.
    if(!full&&(fault||next!==edition+1||issued-at>5*minute))return fault='gap'
    const candidate=full?new Map():new Map(active)
    const touched=new Set()
    for(const item of add){
      const key=host(item?.name)
      if(!key||touched.has(key)||!Number.isSafeInteger(item.until)||item.until<=issued)return fault='invalid'
      touched.add(key)
      candidate.set(key,item.until)
    }
    for(const name of remove){
      const key=host(name)
      if(!key||touched.has(key))return fault='invalid'
      touched.add(key)
      candidate.delete(key)
    }
    active=candidate
    edition=next
    at=issued
    fault=null
  }
  function compare(text,now,local=[]){
    const result=state=>({
      state,message:advice[state],local:[...local],edition:edition||null,at,
      source:'CERT Polska · simulação',scope:'Foco em usuários na Polônia. A cobertura para o Brasil é incerta.',
      online:false
    })
    const name=host(text)
    if(!name)return result('skipped')
    if(fault)return result(fault)
    if(!Number.isSafeInteger(now)||now<at||now-at>=5*minute)return result('stale')
    // Pesquisar de rótulo em rótulo conserva a distinção entre vizinhos.
    const labels=name.split('.')
    for(let i=0;i<labels.length-1;i++){
      if(active.get(labels.slice(i).join('.'))>now)return result('hit')
    }
    return result('absent')
  }
  return {apply,compare}
}

test('CERT PL simulado · nome exato ou descendente, sem espalhar o alerta ao pai ou a vizinhos',()=>{
  const source=simulation()
  source.apply(snapshot(),start)
  for(const name of [listed,'AVISO.EXEMPLO.TEST.','a.b.'+listed]){
    assert.equal(source.compare(name,start).state,'hit')
  }
  for(const name of ['exemplo.test','vizinho.exemplo.test','outro'+listed,listed+'.outra.test']){
    assert.equal(source.compare(name,start).state,'absent')
  }
  for(const name of ['test','a..test',listed+'/caminho','pessoa@'+listed,'*.exemplo.test']){
    assert.equal(source.compare(name,start).state,'skipped')
  }
})

test('CERT PL simulado · sem edição, expiração em cinco minutos e relógio anterior à edição',()=>{
  const source=simulation()
  assert.equal(source.compare(listed,start).state,'missing')
  source.apply(snapshot(),start)
  assert.equal(source.compare(listed,start+5*minute-1).state,'hit')
  for(const time of [NaN,start-1,start+5*minute,start+24*60*minute]){
    for(const name of [listed,'outro.test'])assert.equal(source.compare(name,time).state,'stale')
  }
  source.apply(snapshot(2,start),start+5*minute)
  assert.equal(source.compare(listed,start+5*minute).edition,1)
  assert.equal(source.compare(listed,start+5*minute).state,'stale')
})

test('CERT PL simulado · exclusão explícita e ausência em nova edição completa retiram o sinal',()=>{
  const source=simulation()
  const child='a.'+listed
  source.apply(snapshot(),start)
  source.apply(change(2,start+minute,[entry(child)],[listed]),start+minute)
  assert.equal(source.compare(listed,start+minute).state,'absent')
  assert.equal(source.compare(child,start+minute).state,'hit')
  source.apply(snapshot(3,start+2*minute,[]),start+2*minute)
  assert.equal(source.compare(child,start+2*minute).state,'absent')
})

test('CERT PL simulado · seis meses de calendário e reinclusão em nova edição',()=>{
  const source=simulation()
  source.apply(snapshot(),start)
  source.apply(snapshot(2,july-minute),july-minute)
  assert.equal(source.compare(listed,july-1).state,'hit')
  assert.equal(source.compare(listed,july).state,'absent')
  source.apply(change(3,july,[entry(listed,Date.UTC(2027,0,1))]),july)
  assert.equal(source.compare(listed,july).state,'hit')
})

test('CERT PL simulado · lacunas suspendem a comparação até a próxima edição completa',()=>{
  for(const [edition,time] of [[3,start+minute],[2,start+6*minute]]){
    const source=simulation()
    source.apply(snapshot(),start)
    source.apply(change(edition,time),time)
    assert.equal(source.compare(listed,time).state,'gap')
    source.apply(change(edition+1,time),time)
    assert.equal(source.compare('outra.test',time).state,'gap')
    source.apply(snapshot(edition+2,time,[]),time)
    assert.equal(source.compare(listed,time).state,'absent')
  }
})

test('CERT PL simulado · atualização inválida não substitui a última edição aceita',()=>{
  for(const bad of [
    null,{},snapshot(1),snapshot(2,start+minute),snapshot(2,start-1),
    snapshot(2,start,[entry(),entry('fora-do-escopo')]),
    change(2,start,[entry()],[listed]),snapshot(2,start,[entry(listed,start)])
  ]){
    const source=simulation()
    source.apply(snapshot(),start)
    source.apply(bad,start)
    const result=source.compare(listed,start)
    assert.equal(result.state,'invalid')
    assert.equal(result.edition,1)
    assert.equal(result.at,start)
    source.apply(snapshot(3,start,[]),start)
    assert.equal(source.compare(listed,start).state,'absent')
  }
})

test('CERT PL simulado · cobertura regional, privacidade e preservação dos alertas locais',()=>{
  const source=simulation()
  source.apply(snapshot(),start)
  const local=['Endereço com caracteres incomuns']
  for(const name of ['marcador.test','marcador.'+listed,listed+'?marcador']){
    const report=source.compare(name,start,local)
    assert.deepEqual(report.local,local)
    assert.equal(report.online,false)
    assert.match(report.scope,/Polônia.*Brasil/)
    assert.doesNotMatch(JSON.stringify(report),/marcador/)
    if(report.state==='absent')assert.match(report.message,/não descarta fraude/)
  }
})
