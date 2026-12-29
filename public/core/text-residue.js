// Leitura de registros em texto simples. As linhas originais são preservadas
// integralmente, exceto pelos registros selecionados e suas continuações.
export function textResidue(bytes,extension,remove=null){
  if(!(bytes instanceof Uint8Array)||bytes.length<8)return null
  const peek=new TextDecoder().decode(bytes.subarray(0,131072))
  const prefix=peek.split(/\r?\n\r?\n/,1)[0]
  const key=/^BEGIN:VCARD\r?\n/i.test(peek)?'vcf':/^BEGIN:VCALENDAR\r?\n/i.test(peek)?'ics':
    /^(?:[A-Za-z0-9-]+):/.test(prefix)&&/^From:/im.test(prefix)&&/^(?:Date|To|Received|Subject|Message-ID):/im.test(prefix)?'eml':null
  if(!key)return null
  const [format,extensions,mime]={
    eml:['EML',['eml'],'message/rfc822'],
    vcf:['vCard',['vcf','vcard'],'text/vcard'],
    ics:['iCalendar',['ics'],'text/calendar']
  }[key]
  const ext=typeof extension==='string'?extension.toLowerCase():''
  const failure='Não foi possível confirmar a remoção. Nenhuma cópia foi criada.'
  const expect=ok=>{if(!ok)throw Error(failure)}
  const encode=text=>new TextEncoder().encode(text)
  const same=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i])
  const chosen=new Set(Array.isArray(remove)?remove:[])
  if(remove!==null)expect(Array.isArray(remove)&&chosen.size>0&&chosen.size===remove.length&&chosen.size<=64)
  function inspect(data){
    const fields=[],limits=[],records=[]
    let allowed=true,body='',eol='',tail='',bom=''
    const note=text=>{if(!limits.includes(text))limits.push(text)}
    const block=text=>{allowed=false;note(text)}
    const add=(id,label,action,options={})=>{
      const code='residue.'+key+'.'+id
      if(!fields.some(f=>f.code===code))fields.push({code,label,action,origin:'declared',private:true,risk:'privacy',state:'found',value:'Presente',...options})
      return code
    }
    const mark=(rec,id,label,action,removable=true)=>{
      rec.code=add(id,label,action,removable?{removable:true}:{})
    }
    const alert=(id,label,action)=>add(id,label,action,{risk:'warning',origin:'inferred',value:'Há indícios',private:false})
    const count=name=>records.filter(r=>r.name===name).length
    const first=name=>records.find(r=>r.name===name)
    const val=name=>first(name)?.value
    try{
      if(data.length>(key==='eml'?2097152:524288)){
        block(key==='eml'?'A análise ampliada de EML aceita até 2 MiB.':'O limite para contatos e calendários é de 512 KiB.')
        throw Error()
      }
      const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(data)
      expect(!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)&&same(encode(text),data))
      eol=text.includes('\r\n')?'\r\n':'\n'
      expect(!/\r(?!\n)|(?:^|[^\r])\n/.test(eol==='\n'?text.replaceAll('\n',''):text))
      if(eol==='\n')note('O arquivo usa quebras de linha simples. A cópia mantém esse padrão.')
      if(text.startsWith('\ufeff')){expect(key!=='eml');bom='\ufeff'}
      let head=text.slice(bom.length)
      if(key==='eml'){
        const pos=head.indexOf(eol+eol)
        expect(pos>0&&pos<=131072)
        tail=eol+eol;body=head.slice(pos+tail.length);head=head.slice(0,pos)
      }else if(head.endsWith(eol)){head=head.slice(0,-eol.length);tail=eol}
      let offset=0,lines=0
      while(offset<=head.length){
        let end=head.indexOf(eol,offset)
        if(end<0)end=head.length
        const line=head.slice(offset,end)
        expect(line.length&&line.length<=8192&&++lines<=4096)
        if(key==='eml')expect(encode(line).length<=998)
        const prev=records.at(-1)
        if(/^[ \t]/.test(line)){
          expect(prev&&prev.raw.length+line.length<65536)
          prev.raw+=eol+line
          prev.text+=line.slice(key==='eml'?0:1)
        }else{
          expect(records.length<1024)
          records.push({raw:line,text:line})
        }
        offset=end+eol.length
      }
      expect(records.length>=2)
      for(const rec of records){
        const colon=rec.text.indexOf(':')
        expect(colon>0&&colon<=1024)
        const parts=rec.text.slice(0,colon).toLowerCase().split(';')
        rec.name=parts.shift()
        rec.params=parts
        rec.value=rec.text.slice(colon+1).trim()
        expect(/^[a-z0-9.-]{1,80}$/.test(rec.name))
        if(key==='eml')expect(!parts.length)
      }
      if(key==='eml')email()
      else if(key==='vcf')card()
      else calendar()
      if(!extensions.includes(ext))block('A extensão não corresponde ao conteúdo reconhecido.')
    }catch{
      add('structure','Estrutura incompleta','Revise o arquivo no programa de origem.',{origin:'read',state:'incomplete',private:false,value:'Não confirmado'})
      block('Não foi possível confirmar os registros e os limites do arquivo. A cópia foi bloqueada.')
    }
    if(!allowed)for(const f of fields)delete f.removable
    return {report:{format,extensions,fields,limits},records,body,allowed,
      build:kept=>encode(bom+kept.map(r=>r.raw).join(eol)+tail+body)}

    function email(){
      const map=new Map([
        ['from',['Remetente','O endereço continua visível no cabeçalho da mensagem.']],
        ['to',['Destinatários','A cópia preserva os destinatários declarados.']],
        ['cc',['Destinatários em cópia','A lista de destinatários em cópia permanece no arquivo.']],
        ['bcc',['Destinatários ocultos','O arquivo pode incluir endereços ocultos dos demais participantes.']],
        ['date',['Data e fuso da mensagem','A data e o fuso podem revelar hábitos de envio.']],
        ['subject',['Assunto','O título pode conter nomes, locais ou informações privadas.']],
        ['message-id',['Identificador da mensagem','Pode vincular a cópia à conversa original.']],
        ['references',['Referências de conversa','Identificadores podem ligar a mensagem a outros participantes.']],
        ['in-reply-to',['Identificador da resposta','Este campo pode identificar a conversa anterior.']],
        ['reply-to',['Endereço para resposta','Confirme quem receberia a resposta. O destino pode diferir do remetente.']],
        ['sender',['Responsável pelo envio','O envio pode ter sido feito em nome de outra pessoa.']]
      ])
      const extras=new Map([
        ['x-originating-ip',['IP de origem','Pode expor um endereço de rede.']],
        ['x-original-to',['Destinatário original','Pode revelar um endereço de redirecionamento.']],
        ['delivered-to',['Endereço de entrega','Pode revelar a caixa de entrada de destino.']],
        ['x-received',['Registro adicional de trânsito','Pode conter servidores e endereços de rede.']],
        ['x-mailer',['Programa de e-mail','Pode identificar o programa e a versão usados.']],
        ['user-agent',['Aplicativo de envio','Pode identificar o dispositivo ou o programa de envio.']],
        ['comments',['Comentários de cabeçalho','Podem revelar observações incluídas pelo remetente.']]
      ])
      for(const r of records){
        const n=r.name
        if(['return-path','received'].includes(n))mark(r,'trace','Rota de entrega e retorno','Remova em conjunto os servidores, endereços e horários registrados na entrega.')
        else if(extras.has(n))mark(r,n,...extras.get(n))
        else if(map.has(n))mark(r,n,...map.get(n),false)
        else if(/signature|^arc-|^dkim|^domainkey|^x-pgp|^x-smime/.test(n)){
          alert('signature','Assinatura ou autenticação encadeada','A edição pode invalidar a autenticação da mensagem.')
          block('Mensagens com sinais de assinatura ficam disponíveis apenas para inspeção.')
        }else if(!['mime-version','content-type','content-transfer-encoding'].includes(n)){
          add('other','Outros cabeçalhos','Esses registros podem revelar informações técnicas ou pessoais.')
          if(!/^(?:x-[a-z0-9-]+|authentication-results|received-spf)$/.test(n))block('Há cabeçalhos fora do perfil simples de mensagem.')
        }
      }
      if(/-----BEGIN (?:PGP|PKCS|CMS|CERTIFICATE)/i.test(body)||/signed|pkcs|encrypted/i.test(val('content-type')||'')){
        alert('crypto','Possível assinatura ou conteúdo cifrado','Mantenha a mensagem original para conferência.')
        block('Não são alteradas mensagens com sinais de criptografia.')
      }
      if(/^(?:Content-Disposition:[^\n]*attachment|Content-Type:[^\n]*name=)/im.test(body)||first('content-disposition')||/multipart\//i.test(val('content-type')||'')){
        alert('parts','Partes MIME ou possíveis anexos','O leitor não extrai nem executa anexos.')
        block('A mensagem pode conter anexos ou várias partes.')
      }
      if(/text\/html/i.test(val('content-type')||'')||/<(?:html|script|iframe|img)\b/i.test(body)){
        alert('html','Marcação HTML ou conteúdo ativo','Evite carregar imagens externas ou abrir recursos da mensagem.')
        block('A cópia de mensagens com HTML está desativada.')
      }
      if(/https?:\/\//i.test(body))alert('links','Links na mensagem','Os links permanecem no corpo. Nenhum destino foi acessado.')
      expect(count('from')===1&&count('date')===1&&val('from')?.includes('@')&&val('date'))
      for(const name of ['content-type','content-transfer-encoding','mime-version','return-path','subject','message-id'])expect(count(name)<=1)
      if(count('return-path'))expect(count('received'))
      if(first('content-type')&&!/^text\/plain(?:\s*;\s*charset\s*=\s*(?:"(?:utf-8|us-ascii)"|utf-8|us-ascii))?$/i.test(val('content-type')))block('Somente mensagens de texto simples em UTF-8 ou ASCII podem gerar cópia.')
      if(first('content-transfer-encoding')&&!/^(?:7bit|8bit)$/i.test(val('content-transfer-encoding')))block('O corpo codificado não foi decodificado.')
      if(first('mime-version')&&val('mime-version')!=='1.0')block('Versão de MIME fora do perfil simples.')
      note('A cópia serve para compartilhar um registro editado. Preserve o original como evidência. Endereços, assunto, identificadores e corpo podem continuar visíveis.')
    }

    function card(){
      expect(records[0].text.toUpperCase()==='BEGIN:VCARD'&&records.at(-1).text.toUpperCase()==='END:VCARD')
      expect(count('begin')===1&&count('end')===1&&count('version')===1&&['3.0','4.0'].includes(val('version')))
      expect(records[1].name==='version'&&count('fn')===1&&val('fn')&&count('n')<=1)
      if(val('version')==='3.0')expect(count('n')===1&&val('n'))
      const props=new Map([
        ['fn',['Nome exibido','O nome identifica a pessoa e fica na cópia.',false]],
        ['n',['Nome estruturado','O nome completo fica na cópia para manter a identificação.',false]],
        ['nickname',['Apelido','Pode ligar o contato a outras identidades.']],
        ['tel',['Telefones','Podem expor números pessoais e de trabalho.']],
        ['email',['Endereços de e-mail','Podem ligar a pessoa a contas pessoais ou profissionais.']],
        ['adr',['Endereços físicos','Podem revelar moradia ou local de trabalho.']],
        ['label',['Etiquetas de endereço','Podem repetir o endereço postal.']],
        ['geo',['Coordenadas','Podem revelar uma localização precisa.']],
        ['tz',['Fuso horário','Pode sugerir uma região de residência.']],
        ['bday',['Aniversário','Pode expor a data de nascimento.']],
        ['anniversary',['Data comemorativa','Pode revelar uma informação familiar.']],
        ['gender',['Gênero','Pode ser uma informação pessoal sensível.']],
        ['org',['Organização','Pode revelar um vínculo profissional.']],
        ['title',['Cargo','Pode identificar uma função na organização.']],
        ['role',['Função','Pode revelar a atividade da pessoa.']],
        ['note',['Notas','Podem conter observações privadas sobre a pessoa.']],
        ['categories',['Categorias','Podem revelar grupos ou vínculos pessoais.']],
        ['url',['Sites','Os endereços não foram acessados.']],
        ['impp',['Contas de mensagens','Podem vincular perfis da pessoa.']],
        ['related',['Pessoas relacionadas','Pode identificar outras pessoas.']],
        ['prodid',['Programa de origem','Pode identificar o aplicativo usado para criar o cartão.']],
        ['rev',['Última revisão','Pode revelar o momento da edição.']],
        ['uid',['Identificador do contato','Pode ligar cadastros. A remoção pode criar duplicatas ao importar.']],
        ['photo',['Foto vinculada ou incorporada','Pode identificar a pessoa ou conter metadados próprios.']],
        ['logo',['Logotipo','Pode indicar uma organização.']],
        ['sound',['Som vinculado ou incorporado','Pode conter uma gravação de voz.']]
      ])
      for(const r of records.slice(1,-1)){
        if(r.name==='version'){expect(!r.params.length);continue}
        if(!props.has(r.name)){
          add('other','Dados adicionais do contato','Pode haver campos personalizados ou identificadores adicionais.')
          block('Cartões com extensões, grupos ou campos não reconhecidos ficam em modo de leitura.')
          continue
        }
        mark(r,r.name,...props.get(r.name))
        if(!r.params.every(param=>/^(?:type=[a-z0-9,-]+|value=(?:text|uri|date|date-and-or-time)|pref=\d{1,3}|charset=utf-8|language=[a-z0-9-]+)$/.test(param))){
          block('Cartões com codificação especial, parâmetros complexos ou dados binários ficam em modo de leitura.')
        }
      }
      note('Cada opção remove todas as ocorrências daquele tipo. O nome e os dados mantidos ainda identificam a pessoa. Nenhum contato é importado.')
    }

    function calendar(){
      expect(records[0].text.toUpperCase()==='BEGIN:VCALENDAR'&&records.at(-1).text.toUpperCase()==='END:VCALENDAR')
      const props=new Map([
        ['prodid',['Aplicativo de origem','O identificador do programa fica no calendário.',false]],
        ['uid',['Identificador do evento','Pode vincular o evento à agenda original.',false]],
        ['dtstamp',['Data de registro','O horário de registro fica na cópia.',false]],
        ['dtstart',['Início do evento','O horário do compromisso fica na cópia.',false]],
        ['dtend',['Fim do evento','O horário de término fica na cópia.',false]],
        ['summary',['Título do evento','Pode revelar o assunto da reunião.',false]],
        ['location',['Local do evento','Pode incluir endereço físico ou sala virtual.']],
        ['geo',['Coordenadas do evento','Podem revelar uma localização precisa.']],
        ['description',['Descrição do evento','Pode incluir pauta, dados pessoais ou acesso à reunião.']],
        ['comment',['Comentários','Podem conter observações internas.']],
        ['contact',['Contato do evento','Pode incluir telefones e endereços.']],
        ['categories',['Categorias do evento','Podem revelar grupos ou vínculos.']],
        ['url',['Endereço do evento','Pode conter acesso individual à reunião.']],
        ['created',['Data de criação','Pode indicar quando o evento foi criado.']],
        ['last-modified',['Última edição','Pode indicar quando o evento foi revisto.']]
      ])
      for(const r of records){
        if(props.has(r.name))mark(r,r.name,...props.get(r.name))
        if(['organizer','attendee'].includes(r.name))add('people','Participantes ou organizador','Revise os participantes na agenda de origem.')
        if(r.name==='attach'||(r.name==='begin'&&r.value.toUpperCase()==='VALARM'))alert('active','Anexo ou alerta agendado','Não importe um evento desconhecido. Nenhum anexo ou alarme foi aberto.')
      }
      expect(count('begin')===2&&count('end')===2&&count('version')===1&&val('version')==='2.0')
      const start=records.findIndex(r=>r.text.toUpperCase()==='BEGIN:VEVENT')
      expect(start===3&&records.at(-2).text.toUpperCase()==='END:VEVENT')
      expect(count('prodid')===1&&records.slice(1,start).every(r=>['prodid','version'].includes(r.name)&&!r.params.length&&r.value))
      for(const n of ['uid','dtstamp','dtstart'])expect(count(n)===1&&val(n))
      expect(/^\d{8}T\d{6}Z$/.test(val('dtstamp')))
      for(const r of records.slice(start+1,-2)){
        if(!props.has(r.name)||r.name==='prodid'||r.params.length)block('Convites, recorrências, parâmetros, anexos e extensões exigem revisão na agenda de origem.')
        if(['dtstart','dtend'].includes(r.name))expect(/^\d{8}T\d{6}Z?$/.test(r.value))
        if(!['comment','categories','contact'].includes(r.name))expect(count(r.name)===1)
      }
      note('A cópia mantém o título, o horário e o identificador. Remover o local não apaga dados repetidos no título. Nenhum evento foi importado.')
    }
  }
  const before=inspect(bytes)
  if(remove===null)return before.report
  expect(before.allowed&&[...chosen].every(code=>before.report.fields.some(f=>f.code===code&&f.removable)))
  const kept=before.records.filter(r=>!chosen.has(r.code))
  const output=before.build(kept)
  const after=inspect(output)
  expect(output.length<bytes.length&&after.allowed&&before.body===after.body&&after.records.length===kept.length)
  expect(kept.every((rec,i)=>rec.raw===after.records[i].raw))
  expect(!after.report.fields.some(f=>chosen.has(f.code)))
  return {...before.report,output,ext,mime}
}
