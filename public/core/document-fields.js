// Leitura estática. Função autocontida para o worker do portátil e da versão web.
// O formato vem dos bytes. Nunca usar a extensão para escolher o leitor.
export async function documentFields(bytes,total,extension,tail=new Uint8Array()){
  const KiB=1024
  if(!(bytes instanceof Uint8Array)||!Number.isSafeInteger(total)||total<bytes.length||!bytes.length)return null
  const head=bytes.subarray(0,4096*KiB)
  const end=head.length===total?head:tail instanceof Uint8Array?tail.subarray(-Math.min(total,2048*KiB)):new Uint8Array()
  const fields=[],limits=[]
  const result=(format,extensions=[format.toLowerCase()])=>({format,extensions,fields,limits})
  const add=(code,label,value,extra={})=>fields.push({code,label,value,origin:'read',state:'found',...extra})
  const missing=(code,label,state='incomplete')=>add(code,label,'Não foi possível confirmar',{state})
  const note=text=>{if(!limits.includes(text))limits.push(text)}
  const warning=action=>({risk:'warning',action})
  const requireValid=ok=>{if(!ok)throw Error()}
  const view=data=>new DataView(data.buffer,data.byteOffset,data.byteLength)
  const utf8=data=>new TextDecoder('utf-8',{fatal:true}).decode(data)
  const latin=data=>new TextDecoder('windows-1252').decode(data)
  const signature=(...values)=>values.every((v,i)=>head[i]===v)
  const u32=(data,pos)=>view(data).getUint32(pos,true)
  function crc32(data){
    let value=-1
    for(const byte of data){
      value^=byte
      for(let i=0;i<8;i++)value=(value>>>1)^((value&1)?0xedb88320:0)
    }
    return (~value)>>>0
  }

  const labels={
    author:'Autoria declarada',editor:'Último editor declarado',creator:'Aplicativo de criação',
    producer:'Produtor',created:'Data de criação',modified:'Data de alteração',
    title:'Título',company:'Organização declarada'
  }
  // Não transportar texto de corpo, títulos, destinos ou caminhos para a interface.
  // Mesmo os poucos valores reveláveis ficam mascarados por padrão.
  function properties(prefix,values){
    for(const [id,label] of Object.entries(labels)){
      if(!values.has(id))continue
      const item=values.get(id)
      if(item===null){
        missing(prefix+'.'+id,label)
        note('Campos repetidos, ambíguos ou incompatíveis ficaram sem interpretação.')
        continue
      }
      const normalized=item.trim()
      const date=id==='created'||id==='modified'
      const reveal=date?/^(?:D:\d{4}(?:\d\d){0,5}(?:Z|[+-]\d\d'?\d\d'?)?|\d{4}-\d\d-\d\d(?:T\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)?)?)$/.test(normalized):
        id!=='title'&&/^[\p{L}\p{M}\d ,‘’'()&+_-]{1,96}$/u.test(normalized)
      const value=reveal?normalized:'Presente · valor não exibido'
      const extra={origin:'declared',private:true,action:'Revise as propriedades no aplicativo de origem antes de compartilhar.'}
      if(['author','editor','company'].includes(id))extra.risk='privacy'
      add(prefix+'.'+id,prefix==='xmp'?'XMP · '+label:label,value,extra)
      if(date&&reveal&&!/(?:Z|[+-]\d\d[':]\d\d'?|[+-]\d{4})$/.test(value))
        note('Há uma data sem fuso explícito. A hora foi mantida como declarada.')
    }
  }
  function record(values,id,value){
    if(!id||!Object.hasOwn(labels,id))return
    if(value!==null&&!value.trim())return
    values.set(id,values.has(id)||value===null||value.length>512?null:value)
  }
  function unescapeXml(text){
    requireValid(!/&(?!(?:amp|lt|gt|quot|apos|#\d{1,7}|#x[\da-fA-F]{1,6});)/.test(text))
    return text.replace(/&([^;]{1,9});/g,(_,key)=>{
      if(key[0]!=='#')return {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[key]
      const value=key[1]==='x'?parseInt(key.slice(2),16):Number(key.slice(1))
      requireValid(value>=32&&value<=0x10ffff&&!(value>=0xd800&&value<=0xdfff))
      return String.fromCodePoint(value)
    })
  }
  // Subconjunto XML sem DTD, expansão de entidades, DOM, XSLT ou resolução
  // de recursos. A interpretação por nome local é indiciária.
  function xml(data,kind){
    const encoding=data[0]===255&&data[1]===254?'utf-16le':data[0]===254&&data[1]===255?'utf-16be':'utf-8'
    const text=new TextDecoder(encoding,{fatal:true}).decode(data)
    requireValid(!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text))
    const stack=[],values=new Map()
    const roots={core:['coreProperties'],app:['Properties'],rels:['Relationships'],types:['Types'],xmp:['xmpmeta','RDF']}
    const keys=kind==='core'?{creator:'author',lastModifiedBy:'editor',created:'created',modified:'modified',title:'title'}:
      kind==='app'?{Application:'creator',Company:'company'}:
      kind==='xmp'?{creator:'author',CreatorTool:'creator',Producer:'producer',CreateDate:'created',ModifyDate:'modified',title:'title'}:{}
    let root=false,pos=0,nodes=0,external=0,macro=false
    const name=/[a-zA-Z_][\w.-]{0,95}(?::[a-zA-Z_][\w.-]{0,95})?/y
    function readName(){
      name.lastIndex=pos
      const token=name.exec(text)
      requireValid(token)
      pos=name.lastIndex
      return token[0]
    }
    const short=name=>name.slice(name.indexOf(':')+1)
    const space=()=>{while(pos<text.length&&/\s/.test(text[pos]))pos++}
    while(pos<text.length){
      requireValid(++nodes<=8192)
      if(text[pos]!=='<'){
        let next=text.indexOf('<',pos)
        if(next<0)next=text.length
        const part=unescapeXml(text.slice(pos,next))
        if(!stack.length)requireValid(!part.trim())
        else if(part.trim()){
          const current=stack.at(-1).local
          if((kind==='core'||kind==='app')&&stack.length===2)record(values,keys[current],part)
          if(kind==='xmp'){
            const parent=current==='li'?stack.at(-3)?.local:current
            if(parent)record(values,keys[parent],part)
          }
        }
        pos=next
        continue
      }
      if(text.startsWith('<!--',pos)){
        const stop=text.indexOf('-->',pos+4)
        requireValid(stop>=0)
        pos=stop+3
        continue
      }
      if(text.startsWith('<?',pos)){
        const stop=text.indexOf('?>',pos+2)
        requireValid(stop>=0&&stop-pos<=1024)
        const instruction=text.slice(pos+2,stop)
        requireValid(/^(?:xml|xpacket)\s/.test(instruction))
        const charset=/encoding\s*=\s*["']([^"']*)["']/i.exec(instruction)?.[1]?.toLowerCase()
        if(charset)requireValid(charset===encoding||charset==='utf-16'&&encoding.startsWith('utf-16'))
        pos=stop+2
        continue
      }
      pos++
      if(text[pos]==='/'){
        pos++
        requireValid(stack.length&&readName()===stack.pop().name)
        space()
        requireValid(text[pos++]==='>')
        continue
      }
      const full=readName(),local=short(full)
      if(!stack.length){requireValid(!root&&roots[kind].includes(local));root=true}
      const attributes=new Set()
      let target=false
      for(;;){
        const start=pos
        space()
        if(text[pos]==='/'||text[pos]==='>')break
        requireValid(start!==pos&&attributes.size<48)
        const attr=readName()
        requireValid(!attributes.has(attr))
        attributes.add(attr)
        space()
        requireValid(text[pos++]==='=')
        space()
        const quote=text[pos++]
        requireValid(quote==='"'||quote==="'")
        const stop=text.indexOf(quote,pos)
        requireValid(stop>=0&&stop-pos<=4096)
        const raw=text.slice(pos,stop)
        requireValid(!raw.includes('<'))
        const value=unescapeXml(raw)
        if(kind==='rels'&&local==='Relationship'&&attr==='TargetMode'&&value.trim().toLowerCase()==='external')target=true
        if(kind==='types'&&attr==='ContentType'&&/macroenabled|vbaproject|macrosheet/i.test(value))macro=true
        if(kind==='xmp'&&local==='Description')record(values,keys[short(attr)],value)
        pos=stop+1
      }
      if(target)external++
      if(text[pos]==='/')pos++
      else{requireValid(stack.length<32);stack.push({name:full,local})}
      requireValid(text[pos++]==='>')
    }
    requireValid(root&&!stack.length)
    return {values,external,macro}
  }

  // /Info simples, referenciado pelo trailer. Não interpretar a árvore de
  // páginas, texto de anotação, referências indiretas de valores ou scripts.
  function infoDictionary(data){
    let pos=0
    const keys={Author:'author',Producer:'producer',Creator:'creator',CreationDate:'created',ModDate:'modified',Title:'title'}
    const values=new Map()
    const ws=()=>{while(pos<data.length&&/\s/.test(data[pos]))pos++}
    function readString(){
      const bytes=[]
      if(data[pos]==='('){
        let level=1
        pos++
        while(level){
          requireValid(pos<data.length&&bytes.length<=1024&&level<=12)
          let c=data[pos++]
          if(c==='(')level++
          if(c===')'&&!--level)break
          if(c==='\\'){
            c=data[pos++]
            if(c==='\r'||c==='\n'){if(c==='\r'&&data[pos]==='\n')pos++;continue}
            if(/[0-7]/.test(c)){
              let octal=c
              while(octal.length<3&&/[0-7]/.test(data[pos]))octal+=data[pos++]
              bytes.push(parseInt(octal,8)&255)
              continue
            }
            const escapes={n:'\n',t:'\t',r:'\r',b:'\b',f:'\f'}
            c=escapes[c]||c
          }
          bytes.push(c.charCodeAt(0))
        }
      }else{
        requireValid(data[pos]==='<')
        const stop=data.indexOf('>',++pos)
        requireValid(stop>=0&&stop-pos<=4096)
        const hex=data.slice(pos,stop).replace(/\s/g,'')
        requireValid(/^[\da-fA-F]*$/.test(hex)&&hex.length<=2048)
        for(let i=0;i<hex.length;i+=2)bytes.push(parseInt((hex+'0').slice(i,i+2),16))
        pos=stop+1
      }
      const raw=new Uint8Array(bytes)
      if(bytes[0]===254&&bytes[1]===255)return new TextDecoder('utf-16be',{fatal:true}).decode(raw)
      if(bytes[0]===239&&bytes[1]===187&&bytes[2]===191)return utf8(raw)
      if(bytes.some(n=>n>127))return null
      return String.fromCharCode(...raw)
    }
    for(let i=0;i<128;i++){
      ws()
      if(data.startsWith('>>',pos)){
        requireValid(/^>>\s*endobj\b/.test(data.slice(pos)))
        return values
      }
      const key=/^\/([\w.-]{1,96})/.exec(data.slice(pos,pos+100))
      requireValid(key)
      pos+=key[0].length
      ws()
      const simple=/^(?:\/[\w.-]{1,96}|null|false|true|\d{1,12})\b/.exec(data.slice(pos,pos+100))
      if(simple){record(values,keys[key[1]],null);pos+=simple[0].length}
      else record(values,keys[key[1]],readString())
    }
    throw Error()
  }

  function pdf(){
    const blocks=[head]
    if(end!==head&&end.length){
      if(total<=head.length+end.length){
        const all=new Uint8Array(total)
        all.set(head)
        all.set(end,total-end.length)
        blocks[0]=all
      }else blocks.push(end)
    }
    const partial=blocks[0].length!==total
    const strings=blocks.map(latin)
    const has=re=>strings.some(s=>re.test(s))
    const version=/^%PDF-(\d\.\d)\b/.exec(strings[0].slice(0,16))
    if(version)add('pdf.version','Versão no cabeçalho',version[1],{origin:'declared'})
    else missing('pdf.version','Versão no cabeçalho')
    const closed=!!end.length&&/%%EOF\s*$/.test(strings.at(-1).slice(-1024))
    if(!closed){
      missing('pdf.end','Final do PDF')
      note('Fim do arquivo não confirmado. Peça uma nova cópia ao remetente.')
    }
    if(partial)note('Leitura por amostras. Dados no meio do documento podem ter ficado de fora.')
    note('A busca é literal. Não abrimos páginas, formulários, ações, anexos ou fluxos comprimidos.')
    if(has(/\/(?:JavaScript|JS|Launch|OpenAction|AA)\b/))
      add('pdf.actions','Marcadores de ações','Encontrados',warning('Não autorize a execução de ações.'))
    if(has(/\/(?:EmbeddedFiles?|Filespec|RichMedia)\b/))
      add('pdf.embedded','Anexo ou mídia','Há marcadores',warning('Confirme os anexos com quem enviou o documento.'))
    if(has(/\/(?:URI|GoToR|SubmitForm)\b/))
      add('pdf.external','Referências externas','Há marcadores',warning('Confira o destino por um canal conhecido.'))
    if(has(/\/(?:AcroForm|XFA)\b/))add('pdf.form','Formulário','Há marcadores')
    if(has(/\/ObjStm\b/))note('Objetos em fluxos não foram interpretados.')
    const encrypted=has(/\/Encrypt\b/),info=has(/\/Info\b/),metadata=has(/\/Metadata\b/)
    if(encrypted||!closed){
      if(encrypted){
        add('pdf.encrypted','Proteção do PDF','Há marcador de criptografia',warning('Confirme a origem antes de informar uma senha.'))
        note('A proteção pode impedir a leitura de propriedades e do conteúdo.')
      }
      missing('pdf.info','Propriedades do PDF')
      missing('pdf.xmp','Metadados XMP')
      return result('PDF')
    }
    if(info){
      try{
        const last=strings.at(-1)
        const start=last.lastIndexOf('trailer')
        requireValid(start>=0)
        const trailer=/^trailer\s*<<([^<>]{0,8192}(?:<[\da-fA-F\s]{0,128}>[^<>]{0,256}){0,2})>>/.exec(last.slice(start,start+10240))
        requireValid(trailer)
        const refs=Array.from(trailer[1].matchAll(/\/Info\s+(\d{1,10})\s+(\d{1,5})\s+R\b/g))
        requireValid(refs.length===1)
        const [,id,generation]=refs[0]
        const pattern=new RegExp('(?:^|[\\r\\n])[ \\t]{0,16}'+id+'\\s+'+generation+'\\s+obj\\s*<<','g')
        let dictionary
        for(let n=0;n<strings.length;n++){
          pattern.lastIndex=0
          if(pattern.exec(strings[n])){
            requireValid(!dictionary)
            const pos=pattern.lastIndex
            const raw=blocks[n].subarray(pos,pos+32768)
            dictionary=String.fromCharCode(...raw)
            requireValid(!pattern.exec(strings[n]))
          }
        }
        requireValid(dictionary)
        const values=infoDictionary(dictionary)
        add('pdf.info','Propriedades do PDF','Dicionário simples lido')
        properties('pdf',values)
      }catch{
        missing('pdf.info','Propriedades do PDF')
        note('O dicionário de propriedades está fora da amostra, em formato complexo ou ambíguo.')
      }
    }else if(!partial)add('pdf.info','Propriedades do PDF','Referência não encontrada no trecho lido',{state:'absent'})
    else missing('pdf.info','Propriedades do PDF')
    if(metadata){
      try{
        let values
        for(let n=0;n<strings.length;n++){
          const text=strings[n]
          const type=/\/Type\s*\/Metadata\b/g
          const marker=type.exec(text)
          if(!marker)continue
          requireValid(!values&&!type.exec(text))
          const from=text.lastIndexOf('<<',marker.index)
          const until=text.indexOf('>>',marker.index)
          requireValid(from>=0&&until>from&&until-from<4096)
          const attributes=text.slice(from,until)
          requireValid(/\/Subtype\s*\/XML\b/.test(attributes)&&!/\/Filter\b/.test(attributes))
          const length=/\/Length\s+(\d{1,6})(?=\s*\/|\s*$)/.exec(attributes)
          const stream=/^>>\s*stream\r?\n/.exec(text.slice(until,until+128))
          requireValid(stream&&length&&Number(length[1])<=128*KiB)
          const begin=until+stream[0].length,stop=begin+Number(length[1])
          requireValid(/^\s*endstream\b/.test(text.slice(stop,stop+128)))
          values=xml(blocks[n].subarray(begin,stop),'xmp').values
        }
        requireValid(values)
        add('pdf.xmp','Metadados XMP','Pacote XML lido')
        properties('xmp',values)
      }catch{
        missing('pdf.xmp','Metadados XMP')
        note('Há marcação XMP. O pacote pode estar comprimido, incompleto ou fora do perfil de leitura.')
      }
    }else if(!partial)add('pdf.xmp','Metadados XMP','Marcação não encontrada no trecho lido',{state:'absent'})
    else missing('pdf.xmp','Metadados XMP')
    return result('PDF')
  }

  // Apenas campos extras conhecidos que não redefinem o nome, tamanho ou método.
  function extras(raw){
    let p=0,steps=0
    while(p<raw.length){
      if(++steps>16||p+4>raw.length)return false
      const id=view(raw).getUint16(p,true)
      if(![0x5455,0x000a,0x7875,0xa220].includes(id))return false
      p+=4+view(raw).getUint16(p+2,true)
    }
    return p===raw.length
  }
  function directory(){
    // EOCD e diretório de um único volume. Sem interpretar ZIP64.
    const dv=view(end),short=at=>dv.getUint16(at,true),long=at=>dv.getUint32(at,true)
    const offset=total-end.length
    let stop=-1
    for(let p=end.length-22;p>=Math.max(0,end.length-65557);p--){
      if(long(p)===0x06054b50&&p+22+short(p+20)===end.length){
        requireValid(stop===-1)
        stop=p
      }
    }
    requireValid(stop>=0&&!long(stop+4)&&!(stop>=20&&long(stop-20)===0x07064b50))
    const count=short(stop+10),size=long(stop+12),start=long(stop+16)
    requireValid(count===short(stop+8)&&count<=2048&&size<=2048*KiB&&size>=46*count&&start>=offset&&start+size===offset+stop)
    let p=start-offset,packedTotal=0,originalTotal=0
    const entries=[],names=new Set()
    for(let i=0;i<count;i++){
      requireValid(p+46<=stop&&long(p)===0x02014b50&&short(p+34)===0)
      const flags=short(p+8),method=short(p+10),crc=long(p+16),packed=long(p+20),size=long(p+24)
      const length=short(p+28),local=long(p+42)
      const from=p+46,next=from+length+short(p+30)+short(p+32)
      requireValid(length>0&&length<=1024&&next<=stop&&packed!==0xffffffff&&size!==0xffffffff&&local+30+length+packed<=start)
      const raw=end.subarray(from,from+length)
      const name=utf8(raw).toLowerCase()
      requireValid(!names.has(name)&&!/(?:^|\/)\.\.?\/|^\/|[\\:\x00-\x1f]/.test(name))
      names.add(name)
      const protectedItem=!!(flags&0x2041)||method===99
      const symlink=[3,19].includes(end[p+5])&&(short(p+40)&0xf000)===0xa000
      const readable=!symlink&&extras(end.subarray(from+length,from+length+short(p+30)))
      entries.push({raw,name,local,flags,method,packed,size,crc,protectedItem,readable})
      packedTotal+=packed
      originalTotal+=size
      p=next
    }
    requireValid(p===stop)
    return {entries,names,start,packedTotal,originalTotal}
  }
  function localRecords(entries,start){
    const dv=view(head),short=at=>dv.getUint16(at,true),long=at=>dv.getUint32(at,true)
    let cursor=0
    for(const item of entries.slice().sort((a,b)=>a.local-b.local)){
      const {local,raw,packed,size,method,flags,crc}=item
      requireValid(local===cursor&&long(local)===0x04034b50&&short(local+6)===flags&&short(local+8)===method&&short(local+26)===raw.length)
      requireValid(raw.every((b,j)=>head[local+30+j]===b))
      const extra=short(local+28)
      item.readable=item.readable&&extras(head.subarray(local+30+raw.length,local+30+raw.length+extra))
      item.data=local+30+raw.length+extra
      cursor=item.data+packed
      requireValid(cursor<=start)
      for(const [i,value] of [crc,packed,size].entries()){
        const declared=long(local+14+i*4)
        requireValid(declared===value||(flags&8)&&declared===0)
      }
      if(flags&8){
        if(long(cursor)===0x08074b50)cursor+=4
        requireValid(long(cursor)===crc&&long(cursor+4)===packed&&long(cursor+8)===size)
        cursor+=12
      }
    }
    requireValid(cursor===start)
  }
  async function part(entry){
    const {flags,method,packed,size,data,crc}=entry
    requireValid(!(flags&~0x80e)&&entry.readable&&!entry.protectedItem&&[0,8].includes(method))
    requireValid(packed&&packed<=128*KiB&&size&&size<=128*KiB&&size<=100*packed)
    const source=head.subarray(data,data+packed)
    let output=source
    requireValid(source.length===packed)
    if(method===8){
      // Leitura por blocos e cota independente do tamanho anunciado no ZIP.
      const reader=new Response(source).body.pipeThrough(new DecompressionStream('deflate-raw')).getReader()
      output=new Uint8Array(size)
      let used=0
      try{
        for(;;){
          const {done,value}=await reader.read()
          if(done)break
          requireValid(used+value.length<=size)
          output.set(value,used)
          used+=value.length
        }
        requireValid(used===size)
      }finally{await reader.cancel().catch(()=>{})}
    }
    requireValid(output.length===size&&crc32(output)===crc)
    return output
  }

  async function zip(){
    note('O índice declara nomes e tamanhos. Não abrimos documentos, programas, macros, objetos ou outros arquivos internos.')
    let index
    try{index=directory()}
    catch{
      missing('zip.directory','Diretório ZIP','failed')
      note('Índice inconsistente, fora da amostra ou além dos limites. ZIP64 e vários volumes não são suportados.')
      return result('ZIP')
    }
    const {entries,names,start,packedTotal,originalTotal}=index
    const declared={origin:'declared'}
    add('zip.entries','Entradas no índice',String(entries.length),declared)
    add('zip.size','Tamanho total declarado',originalTotal.toLocaleString('pt-BR')+' bytes',declared)
    if(originalTotal>16*1024*KiB&&originalTotal>=packedTotal*200)
      add('zip.growth','Expansão declarada','Elevada',{...declared,...warning('Evite extrair sem confirmar os tamanhos.')})
    const protectedCount=entries.filter(e=>e.protectedItem).length
    if(protectedCount){
      add('zip.encrypted','Entradas com marcador de proteção',String(protectedCount),declared)
      note('Há dados protegidos. Não tentamos nenhuma senha.')
    }
    const count=re=>entries.filter(e=>re.test(e.name)).length
    const nested=count(/\.(?:zip|rar|7z|gz|tar|xz|iso|bz2)$/)
    if(nested)add('zip.nested','Possíveis contêineres internos',String(nested),{origin:'inferred'})
    const families=[['word/document.xml','DOC'],['xl/workbook.xml','XLS'],['ppt/presentation.xml','PPT']].filter(([path])=>names.has(path))
    if(!names.has('[content_types].xml')||families.length!==1){
      if(families.length||names.has('[content_types].xml')){
        missing('office.structure','Estrutura Office')
        note('A estrutura do pacote não identifica uma só família Office suportada.')
      }
      if(names.has('androidmanifest.xml')&&count(/^(?:classes\d*\.dex|resources\.arsc)$/))return result('APK')
      if(names.has('meta-inf/manifest.mf')&&count(/\.class$/))return result('JAR')
      return result('ZIP',['zip','epub','odt','odp','ods','xpi','vsix'])
    }
    let macro=!!count(/(?:^|\/)vbaproject\.bin$|^xl\/macrosheets\//)
    const objects=count(/^(?:word|xl|ppt)\/(?:embeddings|activex)\/.+/)
    const links=count(/^xl\/(?:externallinks\/.+|connections\.xml$)/)
    if(objects)add('office.objects','Entradas de objetos ou controles',String(objects),{origin:'inferred',...warning('Confirme a necessidade antes de abrir os objetos.')})
    if(links)add('office.connections','Indícios de conexão de dados','Encontrados no índice',{origin:'inferred',...warning('Não permita a atualização de fontes externas sem conferir a origem.')})
    if(names.has('docprops/custom.xml')){
      add('office.custom','Propriedades personalizadas','Indicadas pelo índice',{origin:'inferred',risk:'privacy',action:'Revise os campos personalizados antes de compartilhar.'})
      note('As propriedades personalizadas ficaram sem leitura.')
    }
    const rows=[
      ['core','docprops/core.xml','Autoria e datas'],
      ['app','docprops/app.xml','Aplicativo e organização'],
      ['types','[content_types].xml','Tipos de conteúdo']
    ]
    let readable=head.length===total
    if(readable)try{localRecords(entries,start)}catch{readable=false}
    if(!readable){
      missing('office.headers','Cabeçalhos locais')
      note('Só lemos o índice. Os cabeçalhos divergem ou o pacote ultrapassa 4 MiB.')
    }
    let budget=512*KiB
    async function extract(entry,kind){
      requireValid(readable)
      budget-=Math.max(entry.packed,entry.size)
      requireValid(budget>=0)
      return xml(await part(entry),kind)
    }
    for(const [kind,path,label] of rows){
      const entry=entries.find(e=>e.name===path)
      const code='office.'+kind
      if(!entry){add(code,label,'Parte padrão ausente no índice',{state:'absent'});continue}
      try{
        const parsed=await extract(entry,kind)
        add(code,label,'XML lido')
        properties('office',parsed.values)
        if(kind==='types'&&parsed.macro)macro=true
      }catch{
        missing(code,label)
        note('Uma parte XML está protegida, inconsistente ou além dos limites do leitor.')
      }
    }
    if(macro)add('office.macro','Marcadores de suporte a macros','Presentes',{origin:'inferred',...warning('Não habilite macros sem confirmar a origem.')})
    const rels=entries.filter(e=>/(?:^|\/)_rels\/[^/]*\.rels$/.test(e.name))
    let parsed=0,external=0
    for(const entry of rels.slice(0,24)){
      try{
        external+=(await extract(entry,'rels')).external
        parsed++
      }catch{}
    }
    const covered=parsed===rels.length
    add('office.rels','Partes de relacionamentos lidas',parsed+' de '+rels.length,{state:covered?'found':'incomplete'})
    if(!covered)note('Parte dos vínculos ficou sem leitura. A ficha cobre no máximo 24 XML de relacionamentos.')
    if(external)add('office.external','Vínculos externos declarados',String(external),{...declared,...warning('Confirme o destino antes de seguir um vínculo ou atualizar o documento.')})
    else if(parsed&&covered)add('office.external','Vínculos externos declarados','Sem marcação explícita nas relações lidas',{state:'absent'})
    const family=families[0][1]
    return result(family+(macro?'M':'X'))
  }

  function other(){
    const incomplete=(format,extensions)=>{
      missing('archive.header','Cabeçalho do contêiner','failed')
      note('O cabeçalho está incompleto ou é incompatível com este leitor.')
      return result(format,extensions)
    }
    note('Lemos somente campos do contêiner. Não verificamos os itens internos ou seu conteúdo.')
    if(signature(0x37,0x7a,0xbc,0xaf,0x27,0x1c)){
      if(head.length<32||crc32(head.subarray(12,32))!==u32(head,8))return incomplete('7z')
      add('archive.version','Versão do 7z',head[6]+'.'+head[7])
      const start=32+Number(view(head).getBigUint64(12,true))
      const size=Number(view(head).getBigUint64(20,true))
      if(!Number.isSafeInteger(start+size)||start+size>total)return incomplete('7z')
      add('archive.directory','Diretório declarado',String(size)+' bytes',{origin:'declared'})
      if(size&&head[start]===23)add('archive.encoded','Cabeçalho codificado','Marcador presente')
      return result('7z')
    }
    if(signature(82,97,114,33,26,7)){
      if(head[6]===0&&head.length>=20&&head[9]===0x73){
        const size=view(head).getUint16(12,true)
        if(size<13||size>head.length||(crc32(head.subarray(9,7+size))&65535)!==view(head).getUint16(7,true))return incomplete('RAR')
        add('archive.version','Cabeçalho do RAR','Família RAR 4')
        if(head[10]&128)add('archive.encrypted','Proteção dos cabeçalhos','Marcador presente',{origin:'declared'})
      }else if(head[6]===1&&head[7]===0&&head.length>=15){
        let p=12,size=0
        for(let i=0;i<4;i++){
          if(p>=head.length)return incomplete('RAR')
          const part=head[p++]
          size+=(part&127)*128**i
          if(!(part&128))break
          if(i===3)return incomplete('RAR')
        }
        if(size<2||p+size>head.length||size>128*KiB||crc32(head.subarray(12,p+size))!==u32(head,8)||![1,4].includes(head[p]))return incomplete('RAR')
        add('archive.version','Cabeçalho do RAR','Família RAR 5')
        if(head[p]===4)add('archive.encrypted','Bloco de criptografia','Marcador presente',{origin:'declared'})
      }else return incomplete('RAR')
      return result('RAR')
    }
    if(signature(31,139,8)){
      const extensions=['gz','tgz']
      if(head.length<10||total<18||head[3]&224)return incomplete('gzip',extensions)
      const stamp=u32(head,4)
      if(stamp)add('archive.modified','Data declarada no cabeçalho',new Date(stamp*1000).toISOString(),{origin:'declared',private:true})
      if(head[3]&24)add('archive.name','Nome ou comentário','Indicado pelo cabeçalho',{origin:'declared',private:true,risk:'privacy',action:'Confira se o pacote revela nomes ou comentários.'})
      return result('gzip',extensions)
    }
    if(head.length>=512&&latin(head.subarray(257,262))==='ustar'){
      const checksum=latin(head.subarray(148,156)).replace(/[\0 ]/g,'')
      const sum=head.subarray(0,512).reduce((n,b,i)=>n+(i>=148&&i<156?32:b),0)
      if(!/^[0-7]+$/.test(checksum)||parseInt(checksum,8)!==sum)return incomplete('TAR')
      add('archive.checksum','Soma do primeiro cabeçalho','Conferida')
      add('archive.name','Nome da primeira entrada','Presente · valor não exibido',{private:true})
      return result('TAR')
    }
    return null
  }

  try{
    if(signature(80,75,3,4)||signature(80,75,5,6)||signature(80,75,7,8))return await zip()
    if(/^\s*%PDF-/.test(latin(head.subarray(0,1024))))return pdf()
    return other()
  }finally{
    // Reduz retenção de trechos em mecanismos que expõem RegExp.input.
    void /^$/.test('')
  }
}
