// Somente códigos conhecidos atravessam a interface da simulação. A resposta
// pode ordenar explicações locais, nunca fornecer conteúdo ou mudar a decisão.
const facts=new Map([
  ['reputation.hit','Alerta na base local','Uma lista de alertas inclui esse servidor. Evite entrar ou informar dados. Confirme a mensagem por outro canal.'],
  ['reputation.similar','Possível imitação de banco','O nome lembra o de uma instituição financeira. Confira pelo aplicativo oficial do banco.'],
  ['reputation.suspect','Suspeita sobre o servidor','O alerta pode se referir a outra página do mesmo servidor. Confira a origem da mensagem.'],
  ['br.pix','Promessa de Pix','Uma promessa de ganho por Pix pode esconder um golpe. Não pague para liberar um prêmio.'],
  ['link.userinfo','Identificação antes de @','O nome antes de @ pode distrair. Confira o servidor depois desse sinal e evite repassar o link.'],
  ['link.idn','Nome internacionalizado','Letras visualmente parecidas podem representar destinos diferentes. Compare com o nome oficial.'],
  ['link.http','Conexão inicial sem HTTPS','Evite digitar dados pessoais. Procure o serviço oficial com conexão protegida.'],
  ['hash.different','Resumo diferente da referência','Esta cópia difere da referência. Confira a versão e baixe da fonte oficial se precisar.'],
  ['hash.listed','Correspondência na lista de bloqueio','A lista local reconheceu esta cópia. Mantenha o arquivo fechado.'],
  ['clam.alert','Alerta do antivírus','O antivírus sinalizou uma possível ameaça. Mantenha o arquivo fechado e peça ajuda para isolá-lo.'],
  ['yara.match','Padrão reconhecido','Uma regra reconheceu um padrão. Pode ser um falso positivo. Verifique a origem antes de abrir.'],
  ['file.double','Extensão dupla','A última extensão pode permitir execução. Mantenha o arquivo fechado e confirme a origem.'],
  ['pdf.encrypted','PDF com proteção','A proteção pode impedir a leitura de partes do documento. Confirme com quem enviou.'],
  ['zip.index','Índice de arquivo compactado','Conferir a lista de itens não revela o comportamento dos arquivos internos.'],
  ['office.macro','Suporte a macros','O documento pode conter instruções. Evite habilitar macros.'],
  ['photo.gps','Localização em foto','Uma foto pode revelar o local da captura. Remova as coordenadas e confira a cópia antes de compartilhar.'],
  ['privacy.signal','Indício de dados pessoais','Revise a ficha e retire informações privadas de uma cópia antes de compartilhar.'],
  ['coverage.partial','Cobertura parcial','Alguma etapa ficou de fora. Confira o que faltou na análise local.'],
  ['coverage.general','Alcance da análise','A análise local tem limites. Confirme a origem por um canal conhecido.']
].map(([code,label,text])=>[code,{label,text}]))

function selection(decision){
  if(!decision)return ['pdf.encrypted','coverage.partial']
  const codes=new Set()
  for(const list of [decision.issues,decision.limits]){
    for(const item of list||[]){
      if(facts.has(item?.code))codes.add(item.code)
      if(codes.size===3)break
    }
    if(codes.size===3)break
  }
  if(decision.sensitive===true&&!codes.has('photo.gps'))codes.add('privacy.signal')
  if(decision.partial===true)codes.add('coverage.partial')
  return codes.size?[...codes]:['coverage.general']
}

// Simula uma ordenação, com tempo para testar o cancelamento sem abrir conexão.
function simulate(request,signal){
  return new Promise(resolve=>{
    const timer=setTimeout(()=>resolve(JSON.stringify({order:request.codes})),650)
    signal.addEventListener('abort',()=>clearTimeout(timer),{once:true})
  })
}

function explain(raw,codes){
  if(typeof raw!=='string'||raw.length>256)throw Error()
  const {order}=JSON.parse(raw)
  if(!Array.isArray(order)||order.length!==codes.length||raw!==JSON.stringify({order})||
    !codes.every(code=>order.includes(code)))throw Error()
  return order.map(code=>facts.get(code).text).join(' ')
}

// Uma prévia por autorização. O adaptador injetável existe para avaliação
// sintética. A interface do aplicativo usa apenas o simulador embutido.
export function assistantTrial(decision,{provider=simulate,timeout=3000}={}){
  const codes=Object.freeze(selection(decision))
  const request=Object.freeze({codes})
  const controller=new AbortController()
  const {signal}=controller
  let used=false
  async function confirm(){
    if(signal.aborted||used)return {state:'closed'}
    used=true
    let timer
    const stopped=new Promise(resolve=>{
      signal.addEventListener('abort',()=>resolve({state:signal.reason}),{once:true})
      timer=setTimeout(()=>controller.abort('timeout'),Math.min(3000,timeout))
    })
    try{
      const response=Promise.resolve(provider(request,signal)).then(raw=>({state:'ready',text:explain(raw,codes)}))
      const result=await Promise.race([stopped,response])
      return signal.aborted?{state:signal.reason}:result
    }catch{return {state:signal.aborted?signal.reason:'failed'}}
    finally{
      clearTimeout(timer)
      if(!signal.aborted)controller.abort('closed')
    }
  }
  return Object.freeze({
    sample:!decision,preview:Object.freeze(codes.map(code=>facts.get(code).label+' · '+code)),
    confirm,cancel:()=>controller.abort('cancelled')
  })
}
