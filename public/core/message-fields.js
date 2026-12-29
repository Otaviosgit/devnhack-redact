// Autocontido para execução no Worker. Entram bytes e pixels, saem apenas
// indicadores, categorias fechadas e nomes de servidor privados, nunca URLs.
export async function messageFields(bytes,total,extension,tail,pixels,decodeQr){
  if(!(bytes instanceof Uint8Array)||!Number.isSafeInteger(total)||total<bytes.length||total===0)return null
  const ext=String(extension||'').toLowerCase()
  const fields=[],limits=[]
  const finish=(format,extensions)=>({format,extensions,fields,limits})
  const add=(code,label,value,options={})=>fields.push({code,label,value,origin:'read',state:'found',...options})
  const declared={origin:'declared'},inferred={origin:'inferred'},attention={risk:'warning'}
  const caution={...attention,action:'Confira a origem em um canal independente e compare o SHA-256 com o publicado pelo fornecedor.'}
  const starts=(data,prefix)=>prefix.every((v,i)=>v===data[i])
  const ascii=(from,len)=>String.fromCharCode(...bytes.subarray(from,from+len))
  function destination(raw){
    if(!raw||raw.length>4096||!/^https?:\/\/[^/?#]/i.test(raw)||/[\p{Cc}\p{Cf}\s\\]/u.test(raw))return null
    try{
      const parsed=new URL(raw)
      const name=parsed.hostname.replace(/\.$/,'')
      if(!name||name.length>253||!(/^\[[0-9a-f:.]+\]$/i.test(name)||name.split('.').every(s=>/^[a-z0-9_-]{1,63}$/i.test(s))))return null
      return {name,warning:!!(parsed.username||parsed.password||parsed.protocol==='http:'||parsed.port||name.includes('xn--'))}
    }catch{return null}
  }
  function addHost(code,label,host){
    add(code,label,host.name,{private:true,origin:'declared',...(host.warning?attention:{}),
      action:host.warning?'Confira o servidor. Há credenciais, porta especial, nome internacionalizado ou conexão HTTP.':'Confirme o destino por um canal independente antes de abrir.'})
  }

  function qr(format,extensions){
    const result=finish(format,extensions)
    const fail=(state,value)=>{
      add('qr.scan','Leitura de QR',value,{state})
      limits.push('Não foi possível examinar o código nos pixels desta imagem.')
      return result
    }
    if(!pixels||typeof decodeQr!=='function')return fail('unsupported','Pixels indisponíveis')
    const {width,height,data}=pixels
    if(![width,height].every(n=>Number.isSafeInteger(n)&&n>=24&&n<=1280)||
      !(data instanceof Uint8ClampedArray)||data.length!==width*height*4)return fail('incomplete','Dimensões ou pixels fora do limite')
    let raw
    try{raw=decodeQr(data,width,height)}catch{return fail('failed','Falha na decodificação')}
    limits.push('Uma leitura local de até 1.280 px por lado. Outros códigos, cortes, desfoque ou redução da imagem podem impedir a leitura.')
    if(raw===null){
      add('qr.scan','Leitura de QR','Nenhum código decodificado',{state:'absent'})
      return result
    }
    if(typeof raw!=='string'||raw.length>8192)return fail('incomplete','Resultado fora do limite')
    const value=raw.trim()
    const host=destination(value)
    const pix=/^000201/.test(value)&&/BR\.GOV\.BCB\.PIX/i.test(value)
    const type=pix?'Possível cobrança Pix':host?'Endereço web':/^https?:/i.test(value)?'Endereço incompleto ou ambíguo':
      /^wifi:/i.test(value)?'Credenciais Wi-Fi':/^mailto:/i.test(value)?'E-mail':/^tel:/i.test(value)?'Chamada telefônica':
      /^(?:sms|smsto):/i.test(value)?'Mensagem':/^begin:(?:vcard|vevent)/i.test(value)?'Contato ou compromisso':
      /^[a-z][\w+.-]*:/i.test(value)?'Ação de aplicativo':'Dados sem ação identificada'
    add('qr.action','Ação sugerida pelo QR',type,{...inferred,risk:pix||(!host&&type==='Ação de aplicativo')?'warning':'privacy',
      action:pix?'Confira o beneficiário e o valor no aplicativo oficial antes de pagar.':'Confira a origem e cubra o código na cópia se contiver dados privados.'})
    if(host)addHost('qr.host','Destino do QR',host)
    limits.push(pix?'Não validamos a cobrança, o destinatário, o valor ou a integridade do Pix. Nenhum pagamento iniciado.':
      'O conteúdo ficou no aparelho. Nenhuma ação do código foi iniciada.')
    return result
  }
  if(starts(bytes,[0x89,80,78,71,13,10,26,10]))return qr('PNG',['png'])
  if(starts(bytes,[255,216,255]))return qr('JPEG',['jpg','jpeg','jpe','jfif'])
  if(ascii(0,4)==='RIFF'&&ascii(8,4)==='WEBP')return qr('WebP',['webp'])
  if(['GIF87a','GIF89a'].includes(ascii(0,6)))return qr('GIF',['gif'])

  function region(offset,size){
    if(!Number.isSafeInteger(offset)||offset<0||offset+size>total)return null
    if(offset+size<=bytes.length)return bytes.subarray(offset,offset+size)
    if(tail instanceof Uint8Array&&tail.length<=total&&offset>=total-tail.length){
      const i=offset-(total-tail.length)
      return tail.subarray(i,i+size)
    }
    return null
  }
  const view=part=>new DataView(part.buffer,part.byteOffset,part.byteLength)
  function portableExecutable(){
    const mz=finish('MZ',['exe','dll','scr','cpl','sys','ocx','com'])
    limits.push('Não executamos o programa. Cabeçalhos podem ser alterados. A confiança no fornecedor não foi verificada.')
    const unread=()=>{
      add('pe.header','Cabeçalho de programa','Estrutura não confirmada',{state:'incomplete',...caution})
      return mz
    }
    if(bytes.length<64)return unread()
    const at=view(bytes).getUint32(60,true)
    const chunk=region(at,24)
    if(at<64||!chunk||!starts(chunk,[80,69,0,0]))return unread()
    const header=view(chunk),machine=header.getUint16(4,true)
    const arch=({332:'x86',34404:'x64',43620:'ARM64',452:'ARM'})[machine]||'Não reconhecida'
    const size=header.getUint16(20,true),flags=header.getUint16(22,true)
    const optional=region(at+24,size)
    if(!optional||size<2)return unread()
    const magic=view(optional).getUint16(0,true)
    if(![267,523].includes(magic))return unread()
    const offset=magic===523?112:96
    if(size<offset)return unread()
    const result=finish('PE',mz.extensions)
    add('pe.kind','Programa do Windows',(flags&8192?'Biblioteca':'Binário')+' · '+(magic===523?'PE32+':'PE32'),caution)
    add('pe.machine','Arquitetura indicada',arch,declared)
    const entry=(text,state)=>add('pe.certificate','Assinatura incorporada',text,{state,...declared})
    add('pe.trust','Validade da assinatura','Não verificada',{state:'unsupported'})
    const count=view(optional).getUint32(offset-4,true)
    if(count>Math.floor((size-offset)/8)){entry('Diretório inconsistente','incomplete');return result}
    if(count<5){entry('Sem diretório na tabela','absent');return result}
    const position=view(optional).getUint32(offset+32,true),length=view(optional).getUint32(offset+36,true)
    if(!position&&!length){entry('Sem referência na tabela','absent');return result}
    if(position<at+24+size||position%8!==0||length<8||position+length>total){
      entry('Referência inconsistente','incomplete')
      return result
    }
    const cert=region(position,Math.min(28,length))
    if(!cert){entry('Tabela indicada fora dos blocos lidos','incomplete');return result}
    const declaredLength=view(cert).getUint32(0,true)
    if(declaredLength<8||declaredLength>length||![0x100,0x200].includes(view(cert).getUint16(4,true))){
      entry('Registro parcial ou inválido','incomplete');return result
    }
    if(view(cert).getUint16(6,true)!==2){entry('Tipo de certificado não examinado','unsupported');return result}
    // Marcador PKCS#7 SignedData na primeira entrada WIN_CERTIFICATE.
    const skip=cert[9]<128?0:cert[9]-128
    const marker=[6,9,42,134,72,134,247,13,1,7,2]
    if(cert[8]!==48||cert[9]===128||skip>4||declaredLength<10+skip+marker.length||
      !starts(cert.subarray(10+skip),marker)){entry('Registro PKCS#7 sem marcador confirmado','incomplete');return result}
    let contentLength=skip?0:cert[9]
    for(let i=0;i<skip;i++)contentLength=contentLength*256+cert[10+i]
    if(contentLength<=marker.length||contentLength+10+skip>declaredLength){
      entry('Tamanho do registro PKCS#7 inconsistente','incomplete');return result
    }
    add('pe.certificate','Assinatura incorporada','Marcador de assinatura PKCS#7 presente')
    limits.push('Só verificamos o marcador do primeiro registro. Não validamos a assinatura, certificados, revogação ou assinaturas externas.')
    return result
  }
  if(starts(bytes,[77,90])&&(bytes.length<4||bytes.subarray(0,64).includes(0)))return portableExecutable()
  if(starts(bytes,[208,207,17,224,161,177,26,225])&&['msi','msp','mst'].includes(ext)){
    add('installer.ole','Contêiner','Cabeçalho OLE')
    add('installer.package','Pacote do Windows','Possível instalador, correção ou transformação',{...caution,...inferred})
    add('installer.trust','Assinatura do pacote','Não examinada',{state:'unsupported'})
    limits.push('A extensão sugere Windows Installer. A estrutura OLE também é usada por documentos. Nenhuma ação interna foi executada.')
    return finish('OLE',['msi','msp','mst'])
  }
  if(starts(bytes,[127,69,76,70])||ascii(0,4)==='xar!'){
    const elf=bytes[0]===127
    add('installer.kind','Cabeçalho',elf?'Binário ELF':'Pacote XAR',caution)
    add('installer.trust','Assinatura do pacote','Não examinada',{state:'unsupported'})
    limits.push('Só o cabeçalho foi reconhecido. Não executamos programas ou itens internos.')
    return finish(elf?'ELF':'XAR',elf?['elf','bin','run','so']:['pkg','xar'])
  }

  function message(text){
    let partial=total>bytes.length||total>256*1024
    const cutoff=()=>{partial=true}
    function split(part){
      const border=part.indexOf('\n\n')
      if(border<1||border>32768)return null
      const lines=part.slice(0,border).split('\n')
      if(lines.length>256)return null
      const result=new Map()
      let name=''
      for(const line of lines){
        if(line.length>998||/[\x00-\x08\x0b-\x1f\x7f]/.test(line))return null
        if(/^[ \t]/.test(line)&&name){
          const list=result.get(name)
          list[list.length-1]=(list[list.length-1]+' '+line.trim()).trim()
        }else{
          const found=/^([a-z0-9-]{1,78}):(.*)$/i.exec(line)
          if(!found)return null
          name=found[1].toLowerCase()
          if(!result.has(name))result.set(name,[])
          result.get(name).push(found[2].trim())
        }
      }
      return {head:result,body:part.slice(border+2)}
    }
    const content=text.replace(/\r\n/g,'\n')
    const mail=split(content)
    if(ext!=='eml'&&(!mail?.head.has('from')||
      !['date','subject','message-id','mime-version'].some(k=>mail.head.has(k))))return null
    const result=finish('EML',['eml'])
    limits.push('O remetente é declarado. Não autenticamos a mensagem, seguimos links ou abrimos anexos.')
    if(!mail){
      add('eml.header','Cabeçalhos','Ausentes, inválidos ou acima do limite',{state:'incomplete'})
      limits.push('A extensão sugere um e-mail. Não foi possível interpretar o cabeçalho.')
      return result
    }
    function mailbox(field,code,label){
      const values=mail.head.get(field)
      if(!values){
        if(field==='from'){
          add(code,label,'Campo ausente',{state:'absent',...attention})
          cutoff()
        }
        return null
      }
      const address=values.length===1?values[0]:''
      const simple=/^(?:[^@<>,\r\n]{0,160}<([^<>]+)>|([^<>\s]+))$/.exec(address)
      const value=simple?.[1]||simple?.[2]||''
      const item=/^([A-Za-z0-9.!#$%&'*+/=?^_{}|~\x60-]{1,64})@([a-z0-9.-]{1,253})$/i.exec(value)
      if(!item||!item[2].includes('.')||!item[2].split('.').every(s=>/^[a-z0-9-]{1,63}$/i.test(s))){
        cutoff()
        add(code,label,'Campo ambíguo, repetido ou não interpretado',{...declared,state:'incomplete',...attention})
        return null
      }
      const domain=item[2].toLowerCase()
      add(code,label,domain,{...declared,private:true})
      return {domain,address:item[1]+'@'+domain}
    }
    const from=mailbox('from','eml.sender','Domínio do remetente')
    const reply=mailbox('reply-to','eml.reply','Domínio para resposta')
    if(from&&reply&&from.address!==reply.address){
      add('eml.mismatch','Resposta redirecionada',from.domain===reply.domain?'Outro endereço no mesmo domínio':'Domínio diferente do remetente',
        {...inferred,...attention,action:'Confirme o endereço por outro canal antes de responder.'})
    }
    const one=(part,key,fallback='')=>{
      const group=part.head.get(key)
      if(group&&group.length!==1){cutoff();return null}
      return group?.[0]??fallback
    }
    let host=null,attachments=0,links=0,images=false,active=false,checked=0,malformed=false
    function examine(part,level){
      const type=one(part,'content-type','text/plain')
      const encoding=one(part,'content-transfer-encoding','7bit')?.toLowerCase()
      const disposition=one(part,'content-disposition')
      if(!type||!encoding||disposition===null)return cutoff()
      if(/^attachment\b/i.test(disposition)||/;\s*filename\*?\s*=/i.test(disposition)||/;\s*name\*?\s*=/i.test(type)){
        attachments++
        return
      }
      const mime=type.split(';',1)[0].trim().toLowerCase()
      if(mime.startsWith('multipart/')){
        if(level||!['7bit','8bit','binary'].includes(encoding))return cutoff()
        const m=/;\s*boundary\s*=\s*(?:"([^"\r\n]{1,70})"|([^;\s"]{1,70}))(?:\s*;|\s*$)/i.exec(type)
        if(!m)return cutoff()
        const marker='--'+(m[1]||m[2])
        let begin=-1,parts=0
        for(let i=0;i<part.body.length;){
          const next=part.body.indexOf('\n',i),end=next<0?part.body.length:next
          const line=end-i<128?part.body.slice(i,end).trimEnd():''
          if(line===marker||line===marker+'--'){
            if(begin!==-1){
              if(++parts>16)return cutoff()
              const item=split(part.body.slice(begin,i))
              if(item)examine(item,level+1)
              else cutoff()
            }
            if(line===marker+'--'){if(!parts)cutoff();return}
            begin=end+1
          }
          i=end+1
        }
        return cutoff()
      }
      if(!['text/plain','text/html'].includes(mime))return cutoff()
      let body=part.body
      if(encoding==='quoted-printable'){
        if(/=(?![0-9a-f]{2}|\n)/i.test(body))cutoff()
        body=body.replace(/=\n/g,'').replace(/=([0-9a-f]{2})/gi,(_,v)=>String.fromCharCode(parseInt(v,16)))
      }else if(encoding==='base64'){
        try{body=atob(body)}catch{return cutoff()}
      }else if(!['7bit','8bit'].includes(encoding))return cutoff()
      checked++
      const html=mime==='text/html'
      if(html){
        if(/<img\b[^>]{0,1024}\bsrc\s*=\s*['"]?https?:\/\//i.test(body))images=true
        if(/<(?:script|form|iframe)\b/i.test(body))active=true
      }
      const re=html?/\bhref\s*=\s*['"]?(https?:\/\/[^\s<>'"]+)/gi:/(https?:\/\/[^\s<>'"]+)/gi
      for(const match of body.matchAll(re)){
        if(links>=32)return cutoff()
        if(match[1].length>4096){links++;malformed=true;cutoff();continue}
        let end=match[1].length
        if(!html)while(end&&'),.;!?'.includes(match[1][end-1]))end--
        const raw=match[1].slice(0,end)
        const parsed=destination(raw)
        links++
        if(!parsed){malformed=true;cutoff();continue}
        if(!host||(!host.warning&&parsed.warning))host=parsed
      }
    }
    examine(mail,0)
    if(attachments)add('eml.attachments','Partes com anexo',String(attachments),{
      ...declared,...attention,action:'Confirme o envio e examine cada arquivo separadamente.'})
    if(images)add('eml.images','Referência a imagem externa','Pode informar que o e-mail foi aberto',{...inferred,...attention,
      action:'Deixe o carregamento de imagens externas desativado.'})
    if(active)add('eml.active','Conteúdo HTML','Há marcas de formulário, quadro ou script',attention)
    if(checked&&links)add('eml.links','Ocorrências de links HTTP ou HTTPS',String(links))
    if(host)addHost('eml.host',links>1?'Um dos servidores indicados':'Servidor indicado',host)
    if(malformed)add('eml.unread','Destino não interpretado','Um endereço está incompleto ou ambíguo',{state:'incomplete',...attention})
    if(!checked||partial){
      add('eml.coverage','Leitura do e-mail',checked?'Parcial':'Corpo não examinado',{state:'incomplete'})
      limits.push('Há um trecho fora do limite ou não interpretado. Confira o original com o remetente.')
    }
    limits.push('Até 256 KiB, 16 partes MIME em um nível e 32 ocorrências em texto ou href. O destino mostrado pode ser um entre vários.')
    return result
  }

  const utf16=starts(bytes,[255,254])?'utf-16le':starts(bytes,[254,255])?'utf-16be':'utf-8'
  const text=new TextDecoder(utf16).decode(bytes.subarray(0,256*1024))
  const eml=message(text)
  if(eml)return eml
  if(!text||/[\x00-\x08\x0e-\x1f]/.test(text.slice(0,8192)))return null
  const prefix=text.slice(0,4096).trimStart()
  const shell=/^#![ \t]*([^\r\n]{1,256})/.exec(prefix)?.[1]
  const languages=[
    ['PowerShell',['ps1','psm1','psd1'],/\b(?:pwsh|powershell)\b/i],
    ['JavaScript',['js','mjs','cjs','jse'],/\b(?:node|deno|bun)\b/i],
    ['Python',['py','pyw'],/\bpython(?:\d+(?:\.\d+)?)?\b/i],
    ['Shell',['sh','bash','zsh','command','run'],/\b(?:ba|da|k|z)?sh\b/i],
    ['Lote do Windows',['bat','cmd']],
    ['Windows Script Host',['vbs','vbe','wsf','wsh']],
    ['PHP',['php'],/\bphp\b/i]
  ]
  const observed=shell?languages.find(x=>x[2]?.test(shell)):
    /^@?echo[ \t]+off(?:\s|$)/i.test(prefix)?languages[4]:
    /^<\?php\b/i.test(prefix)?languages[6]:null
  const match=observed||languages.find(x=>x[1].includes(ext))
  if(!match&&!shell)return null
  const kind=match?.[0]||'Interpretador não reconhecido'
  add('script.kind',observed||shell?'Indício no início do texto':'Tipo sugerido pela extensão',kind,{...caution,...inferred})
  if(observed&&ext&&!observed[1].includes(ext))add('script.mismatch','Extensão','Difere do início do texto',{...inferred,...attention})
  if(match===languages[0]||match===languages[5]){
    const hasStart=/^(?:#|') SIG # Begin signature block\s*$/im.test(text)
    const hasEnd=/^(?:#|') SIG # End signature block\s*$/im.test(text)
    if(hasStart||hasEnd)add('script.signature','Marcas de assinatura',hasStart&&hasEnd?'Delimitadores presentes':'Delimitadores incompletos',
      {state:hasStart&&hasEnd?'found':'incomplete'})
  }
  add('script.trust','Assinatura do script','Não verificada',{state:'unsupported'})
  limits.push('Leitura estática de texto. Não executamos instruções e não confirmamos o comportamento ou a autoria.')
  if(total>256*1024||total>bytes.length||text.includes('\ufffd')){
    add('script.partial','Texto','Leitura parcial ou codificação incerta',{state:'incomplete'})
    limits.push('Somente os primeiros 256 KiB em UTF-8 ou UTF-16 com marca inicial.')
  }
  return finish('Script',observed?.[1]||match?.[1]||[])
}
