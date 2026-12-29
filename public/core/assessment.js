// Textos locais. A decisão de um link só recebe o endereço já reduzido a sinais.
const alerts=report=>report.findings.filter(f=>f.level==='warning'||f.level==='danger')
const strongest=list=>list.find(f=>f.level==='danger')||list[0]
const limitsOf=report=>report.findings.filter(f=>f.level==='limit')
const gap=(code,title,detail)=>({code,title,detail,partial:true})

// Só escolhe frases fixas. Texto, host, nome, autoria, hashes e detalhes do
// arquivo nunca entram como valores na explicação.
export function explainLocally(report,decision){
  const codes=new Set([...decision.issues,...decision.limits].map(f=>f.code))
  if('host' in report){
    if(codes.has('reputation.hit'))return 'O nome exato do servidor aparece em uma lista de alertas de fraude. A lista pode conter erros. Não siga o link. Confira a mensagem diretamente no aplicativo oficial.'
    if(codes.has('reputation.similar'))return 'O nome se parece com um domínio de instituição financeira, mas leva a outro endereço. Não informe senha, código ou Pix. Confira no aplicativo do banco.'
    if(codes.has('br.shipping'))return 'Uma cobrança por entrega pode ser uma isca. Consulte o pedido no aplicativo da loja ou da transportadora antes de pagar.'
    if(codes.has('br.tax'))return 'Mensagens sobre bloqueio de CPF ou imposto atrasado podem assustar para induzir um pagamento. Confira a situação diretamente no serviço oficial da Receita Federal.'
    if(codes.has('br.traffic'))return 'Uma multa ou ameaça de suspensão pode ser inventada. Consulte a situação no canal oficial do Detran do seu estado.'
    if(codes.has('br.benefit'))return 'A promessa de liberar um benefício pode ser usada para pedir dinheiro ou dados pessoais. Consulte o canal oficial do programa.'
    if(codes.has('br.bank'))return 'Quem se apresenta como atendente pode estar tentando obter sua senha ou um código. Encerre o contato e procure o banco pelo aplicativo.'
    if(codes.has('br.receipt'))return 'Um comprovante pode ser falso ou esconder um arquivo perigoso. Confirme o crédito no extrato do seu banco antes de entregar o produto.'
    if(codes.has('br.offer'))return 'Uma oferta pode pressionar você a pagar fora da loja. Procure o produto no aplicativo oficial e confira quem recebe o pagamento.'
    if(codes.has('reputation.suspect')&&decision.risk!=='danger')return 'O Phishunt encontrou um endereço suspeito nesse servidor. Pode ser outra página do mesmo site. Confira a mensagem em um canal que você já conhece.'
    if(codes.has('br.pix'))return 'Prometer dinheiro em troca de um Pix é um sinal de golpe. Não faça uma transferência para liberar um prêmio. Confira a oferta diretamente com a instituição.'
    if(codes.has('br.nested'))return 'Um nome conhecido no começo do endereço pode enganar. Leia o domínio destacado. É ele que indica o site em que você entraria.'
    if(codes.has('br.service')||codes.has('br.spelling'))return 'Alguém pode usar o nome ou trocar uma letra de um serviço conhecido para pedir dados ou dinheiro. Abra o aplicativo oficial por conta própria.'
    if(codes.has('link.userinfo'))return 'Imagine uma etiqueta falsa antes do @. O navegador usa o nome que vem depois dele. Entre pelo aplicativo oficial e não repasse o endereço.'
    if(codes.has('link.control'))return 'O que parece estar escrito pode ser diferente do que o navegador entende. Peça ao remetente um novo endereço por outro canal.'
    if(decision.sensitive)return 'Alguns links funcionam como uma chave. Quem receber uma cópia pode conseguir acesso. Peça uma versão pública antes de compartilhar.'
    if(codes.has('link.idn'))return 'Duas letras que parecem iguais podem levar a sites diferentes. Compare o nome mostrado aqui com o endereço que você usa normalmente.'
    if(codes.has('link.http'))return 'A conexão pode começar sem proteção. Evite digitar dados pessoais. Procure o site oficial com HTTPS.'
    if(decision.issues.length)return 'Há sinais no endereço que merecem cuidado. Não seguimos o link. Confirme o destino por um contato conhecido antes de entrar.'
    return decision.partial?'A comparação com as listas ficou incompleta. Confira a origem por um contato de confiança. Não visitamos a página.':
      'O servidor não apareceu nas listas de alertas. Um golpe novo ou uma página falsa em um site conhecido pode passar despercebido. Não visitamos a página.'
  }
  if(codes.has('clam.alert'))return 'O antivírus encontrou um sinal de ameaça. Deixe o arquivo fechado e peça orientação. O Redact não removeu nem isolou o arquivo.'
  if(codes.has('hash.different'))return 'A cópia e a referência não combinam. Pode ser outra versão ou um arquivo alterado. Não execute esta cópia.'
  if(codes.has('file.double'))return 'O nome pode parecer o de uma foto ou documento. A última parte indica que o arquivo pode executar instruções. Não abra e confirme a origem.'
  if(decision.risk==='danger')return 'Há sinais de risco que justificam manter o arquivo fechado. Isso não confirma uma infecção. Confira com a fonte oficial e não encaminhe esta cópia.'
  if(report.photo?.fields.gps==='read')return 'A imagem guarda coordenadas mesmo sem mostrar um mapa. Crie uma cópia e confira se a localização saiu. Veja se reflexos ou placas ainda revelam o lugar.'
  if(codes.has('pdf.encrypted'))return 'Parte do documento pode estar trancada por senha. Não conseguimos examinar essa parte. Confirme com quem enviou antes de abrir.'
  if(codes.has('zip.index'))return 'É como conferir o índice de uma pasta sem abrir cada item. Os arquivos dentro dela ainda podem conter ameaças.'
  if(decision.partial)return 'Alguma parte da verificação ficou de fora. Mesmo se outro teste não tiver dado um alerta, ainda há dúvidas. Confira os limites e a origem do arquivo.'
  if(decision.risk==='warning')return 'O tipo de arquivo ou o conteúdo pede cuidado. Confira se esperava receber este formato e procure a fonte oficial antes de abrir.'
  return 'Procuramos sinais conhecidos nos bytes. Um risco novo pode não deixar esses sinais. Confira a origem e nunca habilite conteúdo só porque uma mensagem pediu.'
}

export function assessLink(report){
  const issues=alerts(report)
  const {reputation}=report
  const limits=limitsOf(report),checks=['Servidor e porta interpretados pelo navegador',
    'Protocolo, caracteres, possíveis redirecionamentos e dados de acesso',
    'Sinais de imitação de serviços, falsas cobranças, benefícios e golpes com Pix']
  let used=0
  const status={
    hit:'servidor sinalizado',miss:'sem correspondência',suspect:'suspeita no mesmo servidor',
    registered:'nome presente no cadastro',subdomain:'subdomínio de um nome no cadastro',similar:'grafia semelhante a uma referência'
  }
  const omittedStates={disabled:'desativada',stale:'fora do prazo',unavailable:'indisponível'}
  for(const source of reputation?.sources||[]){
    const {state,title,provider,id,at,count}=source
    const date=at?' · coleta em '+new Date(at).toLocaleString('pt-BR'):''
    if(status[state]){
      used++
      checks.push(provider+' · '+title+' · '+(id==='bcb'&&state==='miss'?'sem vínculo identificado, sem indicação de fraude':status[state])+
        ' em '+count.toLocaleString('pt-BR')+' nomes'+date)
    }else if(omittedStates[state]){
      limits.push(gap('link.source.'+id,title+' · '+omittedStates[state],'Essa fonte ficou fora da comparação'+date+'.'))
    }
  }
  if(reputation&&!reputation.eligible)limits.push(gap('link.excluded','Servidor sem comparação','IP, endereço local, reservado ou sem domínio reconhecido.'))
  if(reputation?.suspect)issues.push({code:'reputation.suspect',level:'warning',scope:'open',title:'Suspeita registrada pelo Phishunt',
    detail:'O Phishunt sinalizou um endereço nesse servidor. Pode ser outra página. A suspeita não confirma fraude.'})
  if(reputation?.sources.some(s=>s.state==='similar'))issues.unshift({code:'reputation.similar',level:'warning',scope:'open',title:'Possível imitação bancária',
    detail:'O endereço lembra um domínio do cadastro do Banco Central. A grafia ou o destino é diferente. Confira pelo aplicativo oficial antes de continuar.'})
  if(reputation?.hit)issues.unshift({code:'reputation.hit',level:'danger',scope:'open',title:'Servidor listado pelo PhishDestroy',
    detail:'O nome exato do servidor aparece na base de alertas do PhishDestroy. Pode haver falso positivo. Não forneça dados nem faça pagamentos.'})
  const excluded=!reputation?.eligible&&(/\.(?:test|example|invalid)\.?$|(?:^|\.)example\.(?:com|net|org|edu)\.?$/i.test(report.host)
    ?'Domínio reservado para exemplos.':/^(?:\[|[\d.]+$)/.test(report.host)?'O endereço usa um IP.':'Nome local, reservado ou sem domínio reconhecido.')
  const missing=Object.entries({disabled:'desativada',unavailable:'indisponível',stale:'fora do prazo'}).flatMap(([state,message])=>
    (reputation?.sources||[]).filter(s=>s.state===state).map(s=>s.title+' '+message))
  const partial=!reputation?.complete
  const main=strongest(issues.filter(f=>f.scope!=='share'))
  const privateData=issues.some(f=>f.scope==='both'||f.scope==='share')
  const risk=main?.level||'limit'
  return {
    risk,issues,limits,checks,partial,
    rating:reputation?.hit?'Ameaça conhecida':risk==='danger'?'Fortes indícios de golpe':
      risk==='warning'?'Endereço suspeito':partial?'Análise inconclusiva':'Nenhum indício identificado',
    verdict:risk==='danger'?'Não abra agora':'Confirme o endereço antes de entrar',
    reason:main?.detail||'O texto do endereço não confirma quem controla o site. Compare o domínio com o de um canal oficial que você já conhece.',
    scope:reputation&&!reputation.eligible?'Sem consulta às bases locais':reputation?'Endereço · '+used+' de '+reputation.sources.length+' bases locais':'Apenas o endereço',
    omitted:(partial?(reputation?.eligible?missing.join(' · ')+'. ':excluded+' Só analisamos o endereço. '):'')+
      'A página não foi acessada. Golpes novos, páginas específicas e redirecionamentos podem passar despercebidos.',
    share:privateData?'Não repasse o link. Ele pode incluir credenciais ou dar acesso a uma área privada. Peça um endereço público.':
      risk==='danger'?'Não encaminhe o link. Avise quem enviou por um canal de confiança.':
      'Revise o caminho e os parâmetros antes de repassar. Podem conter informações pessoais mesmo sem um aviso.',
    sensitive:privateData,
    advice:risk==='danger'?'Acesse o serviço pelo aplicativo oficial. Se precisar confirmar a mensagem, use um contato que já conhece.':
      'Confira o domínio letra por letra. Até uma página falsa pode usar HTTPS. Se houver dúvida, use o aplicativo oficial.'
  }
}

// Aviso editorial sobre a data assinada, independente da data da última consulta.
// Uma consulta recente não altera a data de emissão nem o resultado anterior.
export function ruleGaps(yara,issued,now){
  if(!yara||yara.state!=='complete'||!yara.count){
    if(yara?.state==='large')return [gap('file.large','Acima do limite do navegador','O YARA-X não examinou o conteúdo deste arquivo.')]
    if(!issued)return [gap('yara.missing','Base indisponível','Não havia uma base de regras autenticada para a análise.')]
    return [gap('yara.incomplete','YARA-X sem conclusão','As regras não terminaram de examinar o arquivo.')]
  }
  const limits=[]
  const age=now-Date.parse(issued)
  if(!Number.isFinite(age)||age< -86400000)limits.push(gap('yara.date','Data da base incerta','Confira o relógio do dispositivo e a emissão da base.'))
  else if(age>30*86400000)limits.push(gap('yara.old','Base com mais de 30 dias','Podem faltar padrões recentes. Confira as atualizações e repita a análise.'))
  if(yara.disabled.length)limits.push(gap('yara.disabled','Fontes desativadas',yara.disabled.join(', ')))
  return limits
}

export function assessFile(report,{match,listed,antivirus}={}){
  const {yara,photo}=report
  const issues=alerts(report), checks=[...report.checks]
  const limits=limitsOf(report)
  for(const item of ruleGaps(yara,report.issued,report.scannedAt)){
    if(!limits.some(f=>f.code===item.code))limits.push(item)
  }
  if(yara?.state==='complete'){
    for(const item of yara.findings)issues.push({...item,code:'yara.match',title:item.title+' · YARA-X'})
    checks.push('Análise '+yara.mode+' · '+yara.count.toLocaleString('pt-BR')+' regras YARA-X nos bytes do arquivo · base nº '+yara.serial)
    checks.push('Fontes usadas · '+yara.sources.join(', '))
    limits.push({code:'yara.scope',title:'Cobertura das regras',detail:'Padrões conhecidos podem não aparecer em conteúdo compactado ou criptografado. Ameaças novas também podem passar despercebidas.'})
  }
  if(report.hash&&typeof listed==='boolean'){
    if(listed)issues.unshift({code:'hash.listed',level:'danger',title:'Presente na lista de bloqueio',detail:'O SHA-256 coincide com uma entrada da sua lista local. Confira a procedência dessa lista e isole o arquivo.'})
    checks.push(listed?'Correspondência na lista de bloqueio':'Sem correspondência exata na lista local')
  }
  if(match===false)issues.unshift({code:'hash.different',level:'danger',title:'SHA-256 diferente',detail:'Confira a versão e a fonte do valor de referência. Descarte a cópia se a diferença persistir.'})
  if(match===true)checks.push('SHA-256 igual à referência informada')
  if(antivirus==='detection')issues.unshift({code:'clam.alert',level:'danger',title:'Alerta do ClamAV',detail:'O antivírus sinalizou uma possível ameaça. Mantenha o arquivo fechado e procure ajuda para isolá-lo.'})
  const scanned=antivirus==='none'||antivirus==='detection'
  if(scanned){
    checks.push('Varredura local com ClamAV')
    limits.push({code:'clam.scope',title:'Alcance do antivírus',detail:'O antivírus pode não reconhecer ameaças recentes ou acessar todas as partes do arquivo.'})
  }else if(antivirus==='incomplete')limits.push(gap('clam.incomplete','Varredura sem conclusão','O antivírus não terminou a verificação. Confira o aviso antes de tentar novamente.'))
  else limits.push({code:'clam.absent',title:'Sem varredura antivírus',detail:'A busca por padrões não substitui um antivírus atualizado.'})
  if(photo)checks.push(photo.width?'Estrutura da foto e grupos de metadados reconhecidos':'Assinatura da imagem e extensão, sem abrir os pixels')
  if(photo?.partial||report.photoFailed)limits.push(gap('photo.partial','Ficha da foto incompleta',photo?.limits[0]||'Parte da estrutura da imagem não pôde ser lida.'))
  limits.push({code:'file.static',title:'Sem execução',detail:'Não foram verificados o comportamento em execução, a assinatura digital ou a reputação externa.'})
  const fields=report.sheet?.fields||[]
  const privateField=fields.find(f=>f.risk==='privacy'&&f.state==='found')
  if(report.sheet?.failed)limits.push(gap('sheet.failed','Ficha incompleta',report.sheet.failed))
  if(report.sheet?.format)checks.push('Leitura estrutural · '+report.sheet.format+' · confira os limites na ficha')
  if(fields.some(f=>['failed','incomplete'].includes(f.state)))limits.push(gap('sheet.partial','Campos não confirmados','Consulte as lacunas na ficha do arquivo.'))
  for(const f of fields){
    if((f.risk==='warning'||f.risk==='danger')&&!issues.some(item=>item.code===f.code))issues.push({code:f.code,level:f.risk,title:f.label,detail:f.action||'Confira a procedência antes de abrir.'})
  }
  const main=strongest(issues)
  const gaps=limits.filter(f=>f.partial)
  const partial=!!report.partial||gaps.length>0
  const risk=main?.level||'limit'
  const verdict=risk==='danger'?'Não abra agora':risk==='warning'?'Revise antes de abrir':
    !partial&&antivirus==='none'?'Sem alertas nesta análise':'Resultado inconclusivo'
  const advice=risk==='danger'?'Não execute nem habilite conteúdo. Confirme com o remetente por outro canal ou obtenha uma nova cópia da fonte oficial.':
    !scanned?'Confirme a origem e use um antivírus atualizado antes de abrir.':'Confirme a origem com quem enviou. Mesmo sem detecções, ainda pode haver riscos.'
  const reason=main?.code==='yara.match'
    ? 'Uma regra reconheceu um padrão que merece atenção. Confira a correspondência abaixo. Pode haver falso positivo.'
    : main?main.title+'. '+main.detail:
    partial?'A leitura ficou incompleta. Mantenha o arquivo fechado até conferir os limites e a origem.':
    !scanned?'Nenhum padrão de risco foi reconhecido na triagem. A presença de vírus continua incerta.':
    'A triagem e o antivírus não detectaram ameaças nos bytes examinados. Isso não garante segurança.'
  const omitted=gaps.length?gaps.map(f=>f.title).join(' · ')+'. '+gaps[0].detail:
    !scanned?'Sem varredura antivírus. Comportamento e autoria não foram verificados.':
    'Comportamento, autoria e ameaças desconhecidas continuam sem confirmação.'
  const sensitive=!!privateField||!!photo&&['author','device','gps','capture','thumbnail'].some(key=>['read','declared'].includes(photo.fields[key]))
  const share=risk==='danger'?'Não encaminhe o arquivo. Ele pode colocar outras pessoas em risco.':
    photo?.fields.gps==='read'?'Remova a localização antes de publicar. A foto contém coordenadas GPS. Crie uma cópia e confira se elas saíram.':
    photo?(sensitive?'Há metadados que podem identificar alguém. ':'')+'Confira a ficha e proteja rostos, reflexos e textos visíveis em uma cópia.':
    privateField?'Confira a ficha antes de enviar. '+privateField.label+'. '+(privateField.action||'Revise os dados pessoais em uma cópia.'):
    'Conteúdo pessoal não foi revisado. Confira nomes, dados de acesso e metadados antes de enviar uma cópia.'
  return {risk,issues,limits,checks,verdict,advice,reason,share,sensitive,omitted,partial,
    scope:partial?'Cobertura parcial':scanned?'Triagem e antivírus':'Triagem sem antivírus',
    canEdit:!!photo&&!!photo.width&&!!photo.height&&risk!=='danger'&&photo.matchesExtension!==false}
}
