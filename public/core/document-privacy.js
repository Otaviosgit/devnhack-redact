// Leitor e gravador autocontidos para o Worker web e portátil.
// Nenhum nome, valor de propriedade ou texto do documento sai desta função.
export async function documentPrivacy(bytes,extension,remove=null){
  const max=32*1024*1024
  const expect=ok=>{if(!ok)throw Error('Estrutura não confirmada.')}
  const ext=typeof extension==='string'?extension.toLowerCase():''
  const isPDF=bytes instanceof Uint8Array&&bytes[0]===37&&bytes[1]===80&&bytes[2]===68&&bytes[3]===70&&bytes[4]===45
  const isZip=bytes instanceof Uint8Array&&bytes[0]===80&&bytes[1]===75&&((bytes[2]===3&&bytes[3]===4)||(bytes[2]===5&&bytes[3]===6))
  if(!isPDF&&!isZip)return null
  const failure='Não foi possível confirmar a remoção sem alterar o conteúdo. Nenhuma cópia foi criada.'
  const chosen=new Set(Array.isArray(remove)?remove:[])
  if(remove!==null&&(!Array.isArray(remove)||!chosen.size||chosen.size!==remove.length||remove.length>64))throw Error(failure)
  const table=new Uint32Array(256)
  for(let i=0;i<256;i++){
    let c=i
    for(let b=0;b<8;b++)c=(c>>>1)^((c&1)?0xedb88320:0)
    table[i]=c
  }
  const crc32=data=>{
    let c=-1
    for(const byte of data)c=(c>>>8)^table[(c^byte)&255]
    return (c^-1)>>>0
  }
  const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength)
  const utf8=b=>new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(b)
  const equal=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i])
  const copy=b=>new Uint8Array(b)
  const join=parts=>{
    const size=parts.reduce((n,p)=>n+p.length,0)
    expect(size<=max)
    const out=new Uint8Array(size)
    let pos=0
    for(const part of parts){out.set(part,pos);pos+=part.length}
    return out
  }
  async function unpack(entry){
    const {method,packed,size,crc}=entry
    let result=packed
    if(method===8){
      result=new Uint8Array(size)
      let cursor=0
      const input=new ReadableStream({pull(controller){
        if(cursor>=packed.length)return controller.close()
        controller.enqueue(packed.subarray(cursor,cursor+4096))
        cursor+=4096
      }})
      const reader=input.pipeThrough(new DecompressionStream('deflate-raw')).getReader()
      let pos=0
      try{
        while(true){
          const {done,value}=await reader.read()
          if(done)break
          expect(pos+value.length<=size)
          result.set(value,pos);pos+=value.length
        }
        expect(pos===size)
      }finally{await reader.cancel().catch(()=>{})}
    }
    expect(result.length===size&&crc32(result)===crc)
    return result
  }

  // Um único diretório, uma cópia de cada caminho e nenhum trecho sem dono.
  async function archive(data,warn){
    const dv=view(data),u16=p=>dv.getUint16(p,true),u32=p=>dv.getUint32(p,true)
    let end=-1
    for(let p=data.length-22;p>=Math.max(0,data.length-65557);p--){
      if(u32(p)===0x06054b50&&p+22+u16(p+20)===data.length){expect(end===-1);end=p}
    }
    expect(end>=0&&u32(end+4)===0)
    const count=u16(end+10),offset=u32(end+16)
    expect(count===u16(end+8)&&count<=512&&offset+u32(end+12)===end&&end-offset<=2097152)
    const entries=[],paths=new Set()
    let pos=offset,total=0,unknownExtra=false,extraDates=false
    function extra(a,b){
      while(a<b){
        expect(a+4<=b)
        const tag=u16(a),size=u16(a+2)
        expect(tag!==1&&tag!==0x7075&&tag!==0x6375&&a+4+size<=b)
        if([0x5455,0x000a,0x5855].includes(tag))extraDates=true
        else if(![0x7875,0xa220].includes(tag))unknownExtra=true
        a+=4+size
      }
    }
    for(let i=0;i<count;i++){
      expect(u32(pos)===0x02014b50&&u16(pos+34)===0&&(u16(pos+40)&0xf000)!==0xa000)
      const flags=u16(pos+8),method=u16(pos+10),crc=u32(pos+16),length=u32(pos+20),size=u32(pos+24)
      if(flags&1)warn('clean.zip.encrypted','Entrada protegida por criptografia','Não foi possível conferir o conteúdo cifrado.')
      const nameSize=u16(pos+28),nameEnd=pos+46+nameSize,comment=nameEnd+u16(pos+30),next=comment+u16(pos+32)
      expect(next<=end&&nameSize<=1024&&!(flags&~0x80e)&&(method===0||method===8))
      expect(size<=4*1024*1024&&size<=Math.max(65536,length*150)&&(total+=size)<=24*1024*1024)
      const nameBytes=data.subarray(pos+46,nameEnd),name=utf8(nameBytes)
      expect((flags&2048||/^[\x20-\x7e]+$/.test(name))&&name&&!/[\\:\u0000-\u001f\u007f\ufeff]/.test(name))
      expect(!name.startsWith('/')&&!name.includes('//')&&!name.split('/').some(part=>part==='..'||part==='.'))
      const path=name.normalize('NFC').toLowerCase()
      expect(!paths.has(path));paths.add(path)
      extra(nameEnd,comment)
      const start=u32(pos+42)
      expect(start<offset&&u32(start)===0x04034b50&&u16(start+6)===flags&&u16(start+8)===method&&u16(start+26)===nameSize)
      const localName=start+30+nameSize,payload=localName+u16(start+28)
      expect(payload+length<=offset&&equal(nameBytes,data.subarray(start+30,localName)))
      extra(localName,payload)
      let stop=payload+length
      if(flags&8){
        expect([crc,length,size].every((v,i)=>[0,v].includes(u32(start+14+i*4))))
        if(u32(stop)===0x08074b50)stop+=4
        expect(u32(stop)===crc&&u32(stop+4)===length&&u32(stop+8)===size)
        stop+=12
      }else expect(u32(start+14)===crc&&u32(start+18)===length&&u32(start+22)===size)
      entries.push({name,path,method,flags,size,crc,start,stop,header:data.subarray(start,payload),
        packed:data.subarray(payload,payload+length),central:data.subarray(pos,comment),comment:data.subarray(comment,next)})
      pos=next
    }
    expect(pos===end)
    const order=[...entries].sort((a,b)=>a.start-b.start)
    pos=0
    for(const entry of order){expect(entry.start===pos);pos=entry.stop}
    expect(pos===offset)
    for(const entry of entries)entry.body=await unpack(entry)
    return {entries,order,extraDates,unknownExtra,end:data.subarray(end,end+22),comment:data.subarray(end+22)}
  }

  function rewriteArchive(data,zip,changes){
    const local=[],central=[],starts=new Map()
    const clearComments=chosen.has('clean.zip.entries')
    let start=0
    function header(bytes,entry,isCentral){
      const result=copy(bytes),dv=view(result),newBody=changes.get(entry)
      if(newBody){
        const shift=isCentral?2:0
        dv.setUint16(6+shift,entry.flags&~14,true)
        dv.setUint16(8+shift,0,true)
        dv.setUint32(14+shift,crc32(newBody),true)
        dv.setUint32(18+shift,newBody.length,true)
        dv.setUint32(22+shift,newBody.length,true)
      }
      if(isCentral){
        dv.setUint32(42,starts.get(entry),true)
        if(clearComments)dv.setUint16(32,0,true)
      }
      return result
    }
    for(const entry of zip.order){
      starts.set(entry,start)
      const replacement=changes.get(entry)
      if(replacement){
        local.push(header(entry.header,entry,false),replacement)
        start+=entry.header.length+replacement.length
      }else{
        local.push(data.subarray(entry.start,entry.stop))
        start+=entry.stop-entry.start
      }
    }
    for(const entry of zip.entries){
      central.push(header(entry.central,entry,true))
      if(!clearComments)central.push(entry.comment)
    }
    const end=copy(zip.end),dv=view(end)
    dv.setUint32(12,central.reduce((n,p)=>n+p.length,0),true)
    dv.setUint32(16,start,true)
    const clear=chosen.has('clean.zip.comment')
    if(clear)dv.setUint16(20,0,true)
    return join([...local,...central,end,...(clear?[]:[zip.comment])])
  }

  // Subconjunto XML sem carregar DTD, recursos ou esquemas.
  function xml(text){
    expect(text.length<=1048576&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text))
    let i=text.startsWith('\ufeff')?1:0,root=null
    const nodes=[],stack=[]
    const name=/[a-zA-Z_][\w.-]*(?::[a-zA-Z_][\w.-]*)?/y
    const space=/[ \t\r\n]*/y
    const read=pattern=>{pattern.lastIndex=i;const found=pattern.exec(text);expect(found);i=pattern.lastIndex;return found[0]}
    const decode=s=>{
      expect(!/&(?!(?:lt|gt|amp|apos|quot|#\d{1,7}|#x[\da-fA-F]{1,6});)/.test(s))
      return s.replace(/&([^;]+);/g,(_,v)=>{
        if(!v.startsWith('#'))return {lt:'<',gt:'>',amp:'&',apos:"'",quot:'"'}[v]
        const n=v[1]==='x'?parseInt(v.slice(2),16):Number(v.slice(1))
        expect(([9,10,13].includes(n)||n>=32)&&!(n>=0xd800&&n<=0xdfff)&&n<=0x10ffff)
        return String.fromCodePoint(n)
      })
    }
    if(text.startsWith('<?xml',i)){
      const stop=text.indexOf('?>',i)
      expect(stop>i&&stop-i<=256)
      const decl=text.slice(i,stop)
      expect(/^<\?xml\s+version\s*=\s*(['"])1\.0\1(?:\s+encoding\s*=\s*(['"])UTF-8\2)?(?:\s+standalone\s*=\s*(['"])(?:yes|no)\3)?\s*$/i.test(decl))
      i=stop+2
    }
    while(i<text.length){
      const start=i,parent=stack.at(-1)
      if(text[i]!=='<'){
        const end=text.indexOf('<',i)
        i=end===-1?text.length:end
        const value=decode(text.slice(start,i))
        expect(!value.includes(']]>')&&(parent||!value.trim()))
        if(parent&&value.trim())parent.content=true
        continue
      }
      if(text.startsWith('<!--',i)){
        const end=text.indexOf('--',i+4)
        expect(end>0&&text[end+2]==='>')
        i=end+3
        continue
      }
      i++
      if(text[i]==='/'){
        i++;expect(parent&&read(name)===parent.qname);read(space);expect(text[i++]==='>')
        parent.end=i;stack.pop();continue
      }
      const qname=read(name),attrs=Object.create(null),ns=Object.create(parent?.ns||null)
      let count=0
      for(;;){
        const gap=read(space)
        if(text[i]==='>'||text[i]==='/')break
        expect(gap&&++count<=128)
        const key=read(name)
        expect(!(key in attrs));read(space);expect(text[i++]==='=');read(space)
        const quote=text[i++],end=text.indexOf(quote,i)
        expect((quote==='"'||quote==="'")&&end>=i&&end-i<=65536)
        const raw=text.slice(i,end)
        expect(!raw.includes('<'))
        attrs[key]=decode(raw);i=end+1
        if(key==='xmlns'||key.startsWith('xmlns:'))ns[key.slice(6)]=attrs[key]
      }
      const empty=text[i]==='/'
      if(empty)i++
      expect(text[i++]==='>'&&stack.length<64&&nodes.length<30000)
      const [a,b]=qname.split(':')
      const node={qname,name:b||a,uri:ns[b?a:'']||'',ns,attrs,start,end:i,depth:stack.length}
      if(parent)parent.nested=true
      else{expect(!root);root=node}
      nodes.push(node)
      if(!empty)stack.push(node)
    }
    expect(root&&stack.length===0)
    return {root,nodes}
  }

  async function inspect(data,write){
    let format=isPDF?'PDF':'ZIP',mime=isPDF?'application/pdf':'application/zip',permitted=true,build,zip,changes
    const fields=[],limits=[]
    const note=s=>{if(!limits.includes(s))limits.push(s)}
    const block=s=>{permitted=false;note(s)}
    const add=(code,label,action,options={})=>{
      if(fields.some(f=>f.code===code))return
      fields.push({code,label,value:'Presente',origin:'read',state:'found',private:true,risk:'privacy',action,...options})
    }
    const warn=(code,label,action)=>add(code,label,action,{origin:'inferred',private:false,risk:'warning',value:'Há indícios'})
    const missing=(code,label)=>add(code,label,'Mantenha o original privado até concluir a revisão.',{state:'incomplete',value:'Não confirmado',private:false})
    const releasable=(code,label,action)=>add(code,label,action,{origin:'declared',removable:true})
    try{
      expect(data.length<=max)
      if(isPDF)inspectPDF()
      else await inspectZIP()
    }catch{
      missing('clean.structure','Estrutura e integridade')
      block(data.length>max?'A cópia de documentos aceita até 32 MiB.':'Não foi possível validar a estrutura inteira nos limites de leitura. A cópia foi desativada.')
    }
    if(ext!==format.toLowerCase())block('A extensão não corresponde ao formato reconhecido para a cópia.')
    if(!permitted||!build)for(const field of fields)delete field.removable
    if(write)expect(permitted&&build&&[...chosen].every(code=>fields.some(f=>f.code===code&&f.removable)))
    return {report:{format,extensions:[format.toLowerCase()],fields,limits},zip,changes,mime,output:write?build():null}

    async function inspectZIP(){
      zip=await archive(data,warn)
      const byName=new Map(zip.entries.map(e=>[e.name,e]))
      const has=re=>zip.entries.some(e=>re.test(e.path))
      if(zip.comment.length)releasable('clean.zip.comment','Comentário do arquivo ZIP','Remova o comentário geral antes de compartilhar.')
      if(zip.entries.some(e=>e.comment.length))releasable('clean.zip.entries','Comentários das entradas','Remova os comentários de todos os itens do pacote.')
      if(zip.extraDates||zip.entries.some(e=>view(e.central).getUint16(14,true))){
        add('clean.zip.dates','Datas internas do pacote','As datas podem revelar quando os itens foram alterados. Elas permanecem na cópia.',{origin:'declared'})
      }
      if(zip.unknownExtra)block('O pacote possui campos adicionais que este leitor não reconhece.')
      if(has(/(?:^|\/)(?:_xmlsignatures|meta-inf)(?:\/|$)|(?:signature|vbasignature)\.|^mimetype$/)){
        warn('clean.zip.protected','Pacote especial ou possível assinatura','A edição pode invalidar a assinatura ou o formato.')
        block('Não são alterados pacotes especiais ou com indícios de assinatura.')
      }
      if(has(/\.(?:exe|dll|ps1|sh|js|vbs|cmd|bat|hta|jar|lnk|msi)$/)){
        warn('clean.zip.code','Arquivo executável ou script no pacote','Não execute o conteúdo. Confirme a procedência em outro canal.')
        block('Arquivos com código em seu interior ficam disponíveis apenas para leitura.')
      }
      if(has(/(?:^|\/)(?:vbaproject\.bin|activex|macrosheets)(?:\/|$)/)){
        warn('clean.office.macros','Macros ou controles ativos','Não habilite macros ou controles ativos.')
        block('Não alteramos pacotes com macros ou controles ativos.')
      }
      if(has(/(?:^|\/)(?:embeddings|oleobjects|embeddedobjects)\//)){
        warn('clean.office.objects','Objetos incorporados','Revise os objetos no programa de origem sem abrir os anexos.')
        block('Objetos incorporados não foram examinados internamente.')
      }
      if(has(/(?:^|\/)(?:comments[^/]*\.xml|comments\/|threadedcomments\/|commentauthors\.xml|people\.xml|persons\/)/)){
        add('clean.office.comments','Comentários ou participantes','Revise e remova conversas e nomes no programa de origem.',{origin:'inferred'})
      }
      if(has(/^ppt\/notesslides\/[^/]+\.xml$/))add('clean.office.notes','Notas de apresentação','Revise as anotações do apresentador no programa de origem.',{origin:'inferred'})
      if(has(/^(?:xl\/revisions\/|word\/versions\/)/))add('clean.office.history','Histórico de revisões','Confira se há versões anteriores antes de compartilhar.',{origin:'inferred'})
      if(has(/^docprops\/thumbnail\./))add('clean.office.thumbnail','Miniatura do documento','A prévia pode revelar conteúdo visual. Revise no editor original.')
      if(has(/^docprops\/custom\.xml$|^customxml\//))add('clean.office.custom','Propriedades ou XML personalizados','Confira dados de negócio e identificadores no editor original.')
      if(has(/^xl\/(?:externallinks\/|connections\.xml|querytables\/)/))warn('clean.office.connections','Conexões externas','Evite atualizar conexões de fontes desconhecidas.')
      const family=[
        ['word/document.xml','DOCX','wordprocessingml.document','document','wordprocessingml'],
        ['xl/workbook.xml','XLSX','spreadsheetml.sheet','workbook','spreadsheetml'],
        ['ppt/presentation.xml','PPTX','presentationml.presentation','presentation','presentationml']
      ]
      const hits=family.filter(([path])=>byName.has(path))
      changes=new Map()
      if(hits.length||has(/^\[content_types\]\.xml$|^_rels\//)){
        expect(hits.length===1)
        const [main,type,kind,root,ns]=hits[0]
        format=type
        mime='application/vnd.openxmlformats-officedocument.'+kind
        const office='http://schemas.openxmlformats.org/'
        const packageNS=office+'package/2006/'
        const relationships=office+'officeDocument/2006/relationships'
        let budget=0,active=false
        const parse=entry=>{
          expect(entry&&entry.size<=1048576&&(budget+=entry.size)<=6291456)
          return xml(utf8(entry.body))
        }
        // O texto dos parágrafos e das células nunca é incluído no relatório.
        for(const entry of zip.entries){
          if(!/\.xml$|\.rels$/.test(entry.path))continue
          const text=utf8(entry.body)
          if(/<(?:[\w.-]+:)?(?:ins|del|delText|moveFrom|moveTo|rPrChange|pPrChange|tblPrChange|trackRevisions)\b/.test(text)){
            add('clean.office.revisions','Marcas de revisão ou edições anteriores','Aceite ou rejeite as alterações e reveja o texto excluído no editor original.',{origin:'inferred'})
          }
          if(/<(?:[\w.-]+:)?(?:comment|commentRangeStart|threadedComment)\b/.test(text))add('clean.office.comments','Comentários ou participantes','Revise as conversas no programa de origem.',{origin:'inferred'})
          if(/<(?:[\w.-]+:)?(?:vanish|webHidden)\b|\b(?:state\s*=\s*["'](?:veryHidden|hidden)|hidden\s*=\s*["'](?:1|true))["']/.test(text)){
            add('clean.office.hidden','Texto, linhas ou planilhas ocultas','Mostre e revise o conteúdo oculto no editor original.',{origin:'inferred'})
          }
          if(/<(?:[\w.-]+:)?(?:script|oleObject|object|control|altChunk|attachedTemplate)\b|macroEnabled|vbaProject|digital-signature/i.test(text)){
            warn('clean.office.active','Assinatura, código ou objeto ativo','Confira o documento no programa original sem habilitar conteúdo.')
            active=true
          }
        }
        if(active)block('Há indícios de conteúdo ativo ou assinatura. O leitor não altera esse pacote.')
        const types=parse(byName.get('[Content_Types].xml'))
        expect(types.root.name==='Types'&&types.root.uri===packageNS+'content-types')
        const overrides=new Map()
        for(const n of types.nodes.slice(1)){
          expect(n.depth===1&&n.uri===types.root.uri&&['Override','Default'].includes(n.name))
          if(n.name==='Override'){
            const key=n.attrs.PartName
            expect(key?.startsWith('/')&&!overrides.has(key))
            overrides.set(key,n.attrs.ContentType)
          }
        }
        const rels=[]
        for(const entry of zip.entries.filter(e=>e.path.endsWith('.rels'))){
          const tree=parse(entry)
          expect(tree.root.name==='Relationships'&&tree.root.uri===packageNS+'relationships')
          const ids=new Set()
          for(const n of tree.nodes.slice(1)){
            const {Id,Target,TargetMode,Type}=n.attrs
            expect(n.name==='Relationship'&&n.depth===1&&n.uri===tree.root.uri&&Target&&Type&&Id&&!ids.has(Id))
            ids.add(Id)
            if(TargetMode==='External'||/^(?:[a-zA-Z][\w+.-]*:|\/\/)/.test(Target)){
              warn('clean.office.external','Referências externas','Nenhum destino foi acessado. Revise links e recursos vinculados no editor original.')
              continue
            }
            expect(!TargetMode||TargetMode==='Internal')
            if(entry.name==='_rels/.rels')rels.push({target:Target.replace(/^\//,''),type:Type})
          }
        }
        function requirePart(path,type,rel){
          expect(overrides.get('/'+path)===type&&rels.filter(r=>r.type===rel).length===1&&rels.some(r=>r.type===rel&&r.target===path))
        }
        requirePart(main,mime+'.main+xml',relationships+'/officeDocument')
        const mainRoot=parse(byName.get(main)).root
        expect(mainRoot.name===root&&mainRoot.uri===office+ns+'/2006/main')
        const cp=packageNS+'metadata/core-properties',ap=office+'officeDocument/2006/extended-properties'
        const dc='http://purl.org/dc/elements/1.1/',dt='http://purl.org/dc/terms/'
        const primary=[
          [dc,'creator','Autor'],[cp,'lastModifiedBy','Último editor'],[dc,'title','Título'],[dc,'subject','Assunto'],
          [dc,'description','Descrição'],[cp,'keywords','Palavras-chave'],[cp,'category','Categoria'],
          [dc,'identifier','Identificador'],[dt,'created','Data de criação'],[dt,'modified','Data de alteração'],
          [cp,'lastPrinted','Última impressão'],[cp,'revision','Número da revisão'],[cp,'version','Versão declarada'],
          [cp,'contentStatus','Estado do conteúdo'],[dc,'language','Idioma declarado']
        ]
        const other=['Application','AppVersion','Company','Manager','Template','HyperlinkBase']
        const extended=['Aplicativo','Versão do aplicativo','Organização','Gerência','Modelo','Base dos hiperlinks']
        function properties(path,uri,rootName,specs,contentType,rel){
          const entry=byName.get(path)
          if(!entry){
            expect(!overrides.has('/'+path)&&!rels.some(r=>r.type===rel))
            return
          }
          requirePart(path,contentType,rel)
          const {root,nodes}=parse(entry)
          expect(root.uri===uri&&root.name===rootName)
          const ranges=[],used=new Set()
          for(const node of nodes.slice(1)){
            if(node.depth!==1)continue
            const prop=specs.find(([ns,name])=>node.uri===ns&&node.name===name)
            if(!prop)continue
            expect(!used.has(node.name)&&!node.nested)
            used.add(node.name)
            if(!node.content)continue
            const code='clean.office.'+node.name.toLowerCase()
            const reason={
              creator:'Pode identificar quem criou o documento.',
              lastModifiedBy:'Pode identificar outra pessoa que trabalhou no arquivo.',
              Application:'Pode identificar a ferramenta usada.',
              AppVersion:'Pode revelar a versão do programa de edição.',
              Company:'Pode revelar um vínculo profissional.',
              Manager:'Pode identificar outra pessoa da equipe.',
              Template:'Pode revelar o nome de um modelo interno.',
              revision:'Indica quantas vezes o arquivo pode ter sido revisado.',
              created:'Pode revelar quando o trabalho começou.',
              modified:'Pode revelar o horário da última alteração.',
              lastPrinted:'Pode revelar o horário da impressão.',
              identifier:'Pode vincular a cópia a um cadastro interno.'
            }[node.name]
            const action=node.name==='HyperlinkBase'?'Confira a base que resolve os links relativos. Removê-la pode mudar os destinos.':(reason||'Pode revelar detalhes internos sobre o documento.')+' Remova a propriedade se for desnecessária.'
            if(node.name==='HyperlinkBase')add(code,prop[2],action,{origin:'declared'})
            else releasable(code,prop[2],action)
            if(write&&chosen.has(code))ranges.push(node)
          }
          if(ranges.length){
            let text=utf8(entry.body)
            for(const {start,end} of ranges.reverse())text=text.slice(0,start)+text.slice(end)
            xml(text)
            changes.set(entry,new TextEncoder().encode(text))
          }
        }
        properties('docProps/core.xml',cp,'coreProperties',primary,'application/vnd.openxmlformats-package.core-properties+xml',packageNS+'relationships/metadata/core-properties')
        properties('docProps/app.xml',ap,'Properties',other.map((name,i)=>[ap,name,extended[i]]),'application/vnd.openxmlformats-officedocument.extended-properties+xml',relationships+'/extended-properties')
        note('A cópia altera só os campos escolhidos. Texto, revisões, comentários de edição, mídias e dados personalizados podem continuar visíveis.')
      }else note('A cópia mantém os itens, os nomes e as datas. O conteúdo interno não passa por limpeza recursiva.')
      build=()=>rewriteArchive(data,zip,changes)
    }

    // Perfil PDF conservador. O gravador não reconstrói páginas ou fluxos.
    function inspectPDF(){
      const chunks=[]
      const cap=Math.min(data.length,8*1024*1024)
      for(let i=0;i<cap;i+=8192)chunks.push(String.fromCharCode(...data.subarray(i,Math.min(i+8192,cap))))
      const s=chunks.join('')
      const evidence=[
        [/\/(?:JS|JavaScript)\b/,'script','JavaScript no PDF','Não permita a execução de scripts.',true],
        [/\/(?:OpenAction|AA|Launch|SubmitForm|GoToR|RichMedia)\b/,'active','Ação automática ou interativa','Confira a origem antes de abrir ou interagir com o documento.',true],
        [/\/(?:EmbeddedFiles?|Filespec|FileAttachment|Collection)\b/,'attachments','Objetos ou anexos incorporados','Não abra anexos desconhecidos.',true],
        [/\/(?:Sig|ByteRange|DocMDP)\b/,'signature','Possível assinatura digital','Uma alteração pode invalidar a assinatura.',true],
        [/\/Encrypt\b/,'encrypted','Proteção por criptografia','Use o editor autorizado para examinar este documento.',true],
        [/\/(?:ObjStm|XRefStm|XRef|Linearized)\b/,'complex','Estrutura compactada ou linearizada','Use o editor de origem para remover os dados.',false],
        [/\/Prev\b|%%EOF[\s\S]*%%EOF/,'history','Edições anteriores ou incrementais','Versões anteriores podem conter texto e valores antigos.',false],
        [/\/(?:Annot|Annots|Popup|Text)\b/,'annotations','Comentários ou anotações','Revise as anotações no editor original.',false],
        [/\/(?:Metadata|XML)\b|<\?xpacket\b/,'xmp','Metadados XML adicionais','Dados semelhantes podem estar no bloco XMP.',false],
        [/\/(?:AcroForm|XFA|OCProperties)\b/,'hidden','Formulários ou camadas','Revise os campos e camadas ocultas no editor original.',false],
        [/\/(?:URI|GoToE)\b/,'links','Links ou referências','Nenhum link foi aberto. Confira os destinos antes de usar.',true]
      ]
      for(const [pattern,key,label,action,alert] of evidence){
        if(!pattern.test(s))continue
        if(alert)warn('clean.pdf.'+key,label,action)
        else add('clean.pdf.'+key,label,action,{origin:'inferred'})
        block('Este PDF possui indícios de recursos fora do perfil de cópia simples. As marcações podem vir de dados internos.')
      }
      if(data.length>cap){missing('clean.pdf.partial','Leitura parcial do PDF');block('A inspeção ampliada de PDF leu apenas os primeiros 8 MiB.');return}
      if(!permitted)return
      const header=/^%PDF-1\.[0-7](?:\r\n|\n|\r)/.exec(s)
      const footer=/startxref[ \t\r\n]+(\d{1,8})[ \t\r\n]+%%EOF[ \t\r\n]*$/.exec(s)
      expect(header&&footer)
      const xref=Number(footer[1])
      expect(s.startsWith('xref',xref)&&xref<footer.index&&s.indexOf('startxref')===footer.index)
      let p=xref+4,bound=footer.index,tokens=0
      const white=/[\x00\t\n\f\r ]*/y,atom=/[^\x00\t\n\f\r ()<>\[\]{}/%]+/y
      const take=pattern=>{
        pattern.lastIndex=p
        const got=pattern.exec(s)
        expect(got&&pattern.lastIndex<=bound)
        p=pattern.lastIndex
        return got[0]
      }
      const skip=()=>take(white)
      const eol=()=>take(/[ \t]*(?:\r\n|\n|\r)/y)
      eol();take(/0[ \t]+/y)
      const size=Number(take(/\d{1,5}/y))
      expect(size>=3&&size<=10000);eol()
      take(/0000000000 65535 f/y);eol()
      const index=[]
      for(let id=1;id<size;id++){
        const start=Number(take(/\d{10}/y))
        take(/ 00000 n/y);eol()
        expect(start>=header[0].length&&start<xref)
        index.push({id,start})
      }
      take(/trailer/y);skip()
      const references=[]
      function readValue(depth=0){
        expect(++tokens<=150000&&depth<=32&&p<bound)
        const start=p,c=s[p]
        if(c==='('){
          let nest=1
          p++
          while(p<bound&&nest){
            const ch=s[p++]
            if(ch==='\\')p++
            else if(ch==='(')nest++
            else if(ch===')')nest--
          }
          expect(nest===0&&p<=bound)
          return {kind:'text',start,end:p}
        }
        if(c==='<'&&s[p+1]!=='<'){
          take(/<[\da-fA-F\x00\t\n\f\r ]*>/y)
          return {kind:'text',start,end:p}
        }
        if(c==='/'){
          p++
          const name=take(atom)
          // Nomes escapados impediriam verificar as marcações acima.
          expect(!name.includes('#'))
          return {kind:'name',name,start,end:p}
        }
        if(c==='['){
          p++;skip()
          while(p<bound&&s[p]!==']'){readValue(depth+1);skip()}
          expect(s[p++]===']')
          return {kind:'array'}
        }
        if(s.startsWith('<<',p)){
          p+=2;skip()
          const map=new Map()
          while(p<bound&&!s.startsWith('>>',p)){
            const key=readValue(depth+1)
            expect(key.kind==='name'&&!map.has(key.name))
            skip()
            const value=readValue(depth+1)
            map.set(key.name,{...value,keyStart:key.start});skip()
          }
          expect(s.startsWith('>>',p));p+=2
          return {kind:'dict',map}
        }
        const raw=take(atom)
        if(/^[1-9]\d{0,4}$/.test(raw)){
          const pattern=/[\x00\t\n\f\r ]+0[\x00\t\n\f\r ]+R(?=[\x00\t\n\f\r ()<>\[\]{}/%])/y
          pattern.lastIndex=p
          if(pattern.test(s)){
            p=pattern.lastIndex
            expect(p<=bound&&Number(raw)<size)
            references.push(Number(raw))
            return {kind:'ref',id:Number(raw)}
          }
        }
        expect(/^(?:true|false|null|[+-]?(?:\d+\.?\d*|\.\d+))$/.test(raw))
        return {kind:'atom',raw}
      }
      const trailer=readValue().map
      skip()
      expect(p===bound&&trailer&&trailer.get('Size')?.raw===String(size))
      expect([...trailer.keys()].every(k=>['Size','Root','Info','ID'].includes(k)))
      if(trailer.has('ID'))add('clean.pdf.id','Identificador do documento','O identificador permanece para evitar quebrar referências.')
      const root=trailer.get('Root')?.id,info=trailer.get('Info')?.id
      expect(root&&(!trailer.has('Info')||info&&info!==root))
      index.sort((a,b)=>a.start-b.start)
      expect(/^(?:%[\x80-\xff]{4,}[\r\n]+)?[ \t\r\n]*$/.test(s.slice(header[0].length,index[0].start)))
      const objects=new Map()
      for(let i=0;i<index.length;i++){
        const {id,start}=index[i]
        p=start;bound=index[i+1]?.start??xref
        expect(take(/\d+/y)===String(id))
        take(/[ \t]+0[ \t]+obj\b/y);skip()
        const object=readValue()
        objects.set(id,object)
        skip()
        if(s.startsWith('stream',p)){
          const length=object.map?.get('Length')?.raw
          expect(object.kind==='dict'&&id!==info&&id!==root&&/^\d{1,8}$/.test(length))
          take(/stream(?:\r\n|\n)/y)
          p+=Number(length)
          expect(p<=bound)
          take(/(?:\r\n|\r|\n)?endstream\b/y);skip()
        }
        take(/endobj\b/y);skip()
        expect(p===bound)
      }
      const catalog=objects.get(root)?.map
      expect(catalog?.get('Type')?.name==='Catalog'&&objects.get(catalog.get('Pages')?.id)?.map?.get('Type')?.name==='Pages')
      const ranges=[]
      if(info){
        const props=objects.get(info)?.map
        expect(props&&references.filter(id=>id===info).length===1)
        const labels=new Map([['Author','Autor'],['Title','Título'],['Subject','Assunto'],['Keywords','Palavras-chave'],['Creator','Aplicativo de origem'],['Producer','Gerador do PDF'],['CreationDate','Data de criação'],['ModDate','Data de alteração']])
        for(const [name,item] of props){
          if(name==='Trapped'&&item.kind==='name')continue
          expect(item.kind==='text')
          if(!labels.has(name)){
            add('clean.pdf.custom','Propriedades personalizadas','Examine também as propriedades personalizadas no editor original.')
            continue
          }
          const code='clean.pdf.'+name.toLowerCase()
          releasable(code,labels.get(name),'Remova esta propriedade do dicionário de informações da cópia.')
          if(write&&chosen.has(code))ranges.push([item.keyStart,item.end])
        }
      }
      note('A limpeza de PDF alcança apenas propriedades diretas do dicionário Info. As páginas, imagens e fluxos internos não são renderizados nem limpos.')
      build=()=>{
        const out=copy(data)
        for(const [start,end] of ranges)out.fill(32,start,end)
        return out
      }
    }
  }
  try{
    const before=await inspect(bytes,remove!==null)
    if(remove===null)return before.report
    const {output}=before
    expect(output&&!equal(bytes,output))
    const after=await inspect(output,false)
    expect(before.report.format===after.report.format&&!after.report.fields.some(f=>f.state==='incomplete'||chosen.has(f.code)))
    const kept=before.report.fields.filter(f=>!chosen.has(f.code))
    expect(kept.length===after.report.fields.length&&kept.every(f=>after.report.fields.some(g=>g.code===f.code&&g.state===f.state)))
    if(before.zip){
      const a=before.zip,b=after.zip
      expect(a.entries.length===b.entries.length)
      for(let i=0;i<a.entries.length;i++){
        const prev=a.entries[i],next=b.entries[i],changed=before.changes.get(prev)
        expect(next.name===prev.name&&equal(next.body,changed||prev.body))
        if(!changed)expect(equal(prev.packed,next.packed))
        expect(chosen.has('clean.zip.entries')?!next.comment.length:equal(prev.comment,next.comment))
      }
      expect(chosen.has('clean.zip.comment')?!b.comment.length:equal(a.comment,b.comment))
    }
    return {...before.report,output,ext,mime:before.mime}
  }catch{throw Error(failure)}
}
