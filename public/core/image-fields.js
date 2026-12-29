// Catálogo privado da imagem. Este leitor roda também como função isolada em
// um worker. Dados do arquivo só podem chegar a "value", nunca a rótulos ou URLs.
export function imageFields(bytes,total=bytes.length){
  if(!(bytes instanceof Uint8Array)||!Number.isSafeInteger(total)||total<bytes.length)return null
  const head=bytes.subarray(0,40*1024*1024)
  const view=b=>new DataView(b.buffer,b.byteOffset,b.length)
  const starts=(b,s,p=0)=>{for(let i=0;i<s.length;i++)if(b[p+i]!==s.charCodeAt(i))return false;return true}
  const format=starts(head,'\x89PNG\r\n\x1a\n')?'PNG':starts(head,'\xff\xd8\xff')?'JPEG':
    starts(head,'RIFF')&&starts(head,'WEBP',8)?'WebP':starts(head,'II*\0')||starts(head,'MM\0*')?'TIFF':''
  if(!format)return null
  const extensions={PNG:['png'],JPEG:['jpg','jpeg','jfif','jif','jfi','jpe'],WebP:['webp'],TIFF:['tif','tiff','dng','nef','arw','cr2','rw2']}
  const fields=[],limits=new Set(),seen=new Set()
  const ensure=ok=>{if(!ok)throw Error()}
  const gap=message=>limits.add(message)
  let remaining=2*1024*1024,steps=16384,entries=4096
  function charge(size=0){
    remaining-=size
    if(--steps<0||remaining<0||fields.length>=160){
      gap('Limite de leitura atingido. Outros blocos ou campos podem existir.')
      throw Error()
    }
  }
  function range(b,p,n){
    ensure(Number.isSafeInteger(n)&&n>=0&&Number.isSafeInteger(p)&&p>=0&&p+n<=b.length)
    return b.subarray(p,p+n)
  }
  const octets=b=>{ensure(b.length<=4096);return String.fromCharCode(...b)}
  const utf=(b,encoding='utf-8')=>new TextDecoder(encoding,{fatal:true,ignoreBOM:true}).decode(b)
  const risk={
    person:'Pode revelar o nome de uma pessoa ou organização. Confirme se tem autorização para divulgar.',
    rights:'Pode identificar o titular da obra. Confira a licença e preserve os créditos exigidos.',
    note:'Pode expor texto, nomes ou referências privadas. Revise o conteúdo antes de enviar.',
    time:'Pode indicar horários e hábitos. O relógio da câmera pode estar incorreto.',
    location:'Pode revelar um local privado ou uma rota. Evite divulgar sem necessidade.',
    device:'Ajuda a identificar o equipamento e a relacionar imagens da mesma origem.',
    id:'Um identificador persistente pode ligar este arquivo a outros trabalhos ou dispositivos.',
    app:'Pode revelar o programa ou a versão que criou ou alterou a imagem.',
    history:'Pode relacionar a cópia a outras versões ou revelar alterações. Revise também os pixels.',
    preview:'Uma prévia pode mostrar partes recortadas ou cobertas na imagem principal. Ela não é exibida.',
    technical:'Descreve a captura. Não comprova a autoria ou a autenticidade da foto.'
  }
  // O código, o rótulo, a explicação e a política de retenção são internos.
  // A retenção copia apenas o texto lido, nunca o bloco de origem.
  const catalog=new Map()
  function group(prefix,name,mapping){
    for(const [key,[label,type,canKeep=false]] of Object.entries(mapping))
      catalog.set(prefix+'.'+key,{label:name+' · '+label,type,canKeep})
  }
  const common={
    author:['Autoria','person',true],copyright:['Direitos autorais','rights',true],
    title:['Título','note',true],description:['Descrição','note',true],comment:['Comentário','note',true],
    keywords:['Palavras-chave','note',true],software:['Programa','app',true],modified:['Modificação','time',true],
    capture:['Data da captura','time',true],make:['Fabricante','device',true],model:['Modelo','device',true]
  }
  group('exif','EXIF',{
    ...common,owner:['Proprietário da câmera','person'],serial:['Número de série da câmera','id'],
    lensmake:['Fabricante da lente','device',true],lensmodel:['Modelo da lente','device',true],
    lensserial:['Número de série da lente','id'],imageid:['ID da imagem','id'],
    offset:['Fuso da captura','time',true],modifiedoffset:['Fuso da modificação','time',true],
    digitized:['Digitalização','time',true],digitizedoffset:['Fuso da digitalização','time',true],
    subsec:['Frações de segundo da captura','time',true],history:['Histórico da imagem','history'],
    subject:['Assunto','note',true],host:['Computador de origem','device'],
    document:['Nome do documento','note'],page:['Nome da página','note'],
    photographer:['Fotógrafo','person',true],editor:['Responsável pela edição','person',true],
    firmware:['Firmware da câmera','device'],rawsoftware:['Revelação do RAW','app',true],
    editsoftware:['Editor de imagem','app',true],metasoftware:['Editor de metadados','app',true],
    exposure:['Tempo de exposição','technical'],iso:['ISO','technical'],aperture:['Abertura','technical'],
    focal:['Distância focal','technical'],flash:['Flash','technical'],orientation:['Orientação de origem','technical']
  })
  group('gps','GPS',{
    coordinates:['Coordenadas da foto','location'],altitude:['Altitude','location'],
    date:['Data do GPS','time'],time:['Hora UTC do GPS','time'],datum:['Referência geodésica','location'],
    destination:['Coordenadas de destino','location'],satellites:['Satélites','location'],area:['Área','location']
  })
  group('png','PNG',{...common,disclaimer:['Aviso','note',true],source:['Origem','note'],creation:['Criação','time',true]})
  group('jpeg','JPEG',{comment:common.comment})
  group('iptc','IPTC',{
    ...common,credit:['Crédito','rights',true],source:['Fonte','person',true],city:['Cidade','location'],
    sublocation:['Local específico','location'],state:['Estado ou província','location'],country:['País','location'],
    countrycode:['Código do país','location'],contact:['Contato','person'],headline:['Manchete','note',true],
    writer:['Autor da legenda','person',true],job:['Referência do trabalho','id'],instructions:['Instruções','note'],
    creation:['Criação','time',true],time:['Horário da criação','time',true],role:['Função do autor','person',true]
  })
  group('xmp','XMP',{
    ...common,created:['Criação','time',true],updated:['Data dos metadados','time',true],
    documentid:['ID do documento','id'],instanceid:['ID da versão','id'],originalid:['ID da origem','id'],
    derived:['Referência a uma versão anterior','history'],history:['Histórico de edição','history'],
    event:['Ação registrada','history'],eventtime:['Data da edição','time'],editor:['Editor registrado','app'],
    latitude:['Latitude declarada','location'],longitude:['Longitude declarada','location'],altitude:['Altitude declarada','location'],
    city:['Cidade','location'],state:['Estado ou província','location'],country:['País','location'],
    sublocation:['Local específico','location'],serial:['Número de série da câmera','id'],lensserial:['Número de série da lente','id'],
    lens:['Lente','device',true],name:['Nome em uma região da imagem','person'],credit:['Crédito','rights',true],
    source:['Fonte','person'],job:['Referência do trabalho','id'],creator:['Criador do documento','person',true],
    path:['Referência de arquivo','history'],format:['Formato declarado','technical']
  })
  function emit(key,label,value,other={}){
    charge()
    const base='img.'+key
    let code=base,n=1
    while(seen.has(code))code=base+'.'+(++n)
    seen.add(code)
    fields.push({code,label,value,origin:'read',state:'found',...other})
  }
  function block(key,label,n,reason,state='unsupported'){
    const value=n===null?'Conteúdo não confirmado':n.toLocaleString('pt-BR')+' bytes'
    emit(key,label,value,{state,risk:'privacy',action:reason})
  }
  function issue(key,label,detail,warning=false){
    gap(detail)
    emit(key,label,'Sem confirmação',{state:'incomplete',action:detail,risk:warning?'warning':'privacy'})
  }
  const invalid='Estrutura inválida, ambígua ou recortada. A presença de outros campos continua incerta.'
  const opaque='O bloco pode conter informações adicionais. O conteúdo não foi interpretado.'
  function inspect(key,label,fn){
    try{fn()}catch{issue(key,label,invalid)}
  }
  function plain(value){
    // Catálogo limitado. Não regravar URLs, controles, marcação ou blocos opacos.
    return value.length<=160&&value===value.trim()&&/^[\p{L}\p{M}\p{Nd} .,_()+:'’©®°-]+$/u.test(value)&&
      !/^[+=-]|[\p{Cf}\p{Cc}\u034f\ufe00-\ufe0f]|(?:https?|data|javascript|file|mailto):/iu.test(value)
  }
  function add(key,input,ok=true,copied=false){
    const {label,type,canKeep}=catalog.get(key)
    if(!ok||!input||!input.trim()||/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(input)){
      issue(key,label,'O valor é inválido, vazio ou contém caracteres de controle. Não foi aproveitado.')
      return
    }
    const exifDate=['exif.capture','exif.modified','exif.digitized'].includes(key)
    const keep=canKeep&&(key.endsWith('offset')?zone(input):plain(input))&&(!exifDate||input.length===19&&stamp(input))&&!seen.has('img.'+key)
    if(copied&&!keep){issue(key,label,'O texto não corresponde ao perfil de retenção do Redact.');return}
    const short=input.length<=512
    const field={action:risk[type],origin:'declared',private:true}
    if(type!=='technical')field.risk='privacy'
    if(keep)field.retain=true
    if(!short){
      field.state='incomplete'
      gap('Há valores acima de 512 caracteres. Apenas o início foi exibido.')
    }
    if(copied){
      field.copied=true
      field.action+=' Texto presente em iTXt do PNG. O rótulo não comprova a origem.'
    }
    emit(key,label,short?input:input.slice(0,512)+'…',field)
  }
  function stamp(v){
    const m=/^(\d{4}):(\d\d):(\d\d)(?: ([01]\d|2[0-3]):[0-5]\d:[0-5]\d)?$/.exec(v)
    if(!m)return false
    const year=+m[1],leap=year%4===0&&(year%100!==0||year%400===0)
    return year>0&&+m[3]>0&&+m[3]<=[0,31,leap?29:28,31,30,31,30,31,31,30,31,30,31][+m[2]]
  }
  const zone=v=>/^[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00)$/.test(v)
  function preview(key,label,b){
    const valid=b&&b.length>=10&&b.length<=262144&&starts(b,'\xff\xd8\xff')&&starts(b,'\xff\xd9',b.length-2)
    if(!valid)return issue(key,label,'Há referência a prévia, sem limites JPEG confirmados. '+risk.preview)
    block(key,label,b.length,'Marcadores JPEG nas duas extremidades. Não houve decodificação. '+risk.preview,'found')
  }

  // TIFF clássico. Os deslocamentos são relativos ao começo do bloco TIFF.
  function tiff(source){
    const b=starts(source,'Exif\0\0')?source.subarray(6):source
    const le=starts(b,'II*\0')
    ensure(le||starts(b,'MM\0*'))
    const d=view(b),u16=p=>d.getUint16(p,le),u32=p=>d.getUint32(p,le)
    const dirs=[]
    function outside(p,n){
      return p>=8&&p+n<=b.length&&dirs.every(([start,end])=>p+n<=start||p>=end)
    }
    function directory(p){
      const count=u16(p),size=count*12+6
      ensure(outside(p,size)&&count<=512&&(entries-=count)>=0)
      dirs.push([p,p+size])
      const map=new Map()
      for(let i=0;i<count;i++){
        const at=p+2+12*i,id=u16(at)
        if(map.has(id)){
          map.set(id,null)
          gap('Uma etiqueta TIFF repetida foi ignorada por ambiguidade.')
          continue
        }
        map.set(id,{type:u16(at+2),n:u32(at+4),at:at+8})
      }
      return {map,next:u32(p+size-4)}
    }
    const root=directory(u32(4)),main=root.map
    const sub=(p,key,label)=>{
      if(!p)return new Map()
      let map=new Map()
      inspect(key,label,()=>{
        const part=directory(p)
        map=part.map
        if(part.next)block(key+'.next','Diretório TIFF adicional',null,opaque)
      })
      return map
    }
    const link=(id,key,label)=>{
      if(!main.has(id))return new Map()
      const e=main.get(id)
      if(e?.type===4&&e.n===1&&u32(e.at))return sub(u32(e.at),key,label)
      issue(key,label,invalid)
      return new Map()
    }
    const exif=link(0x8769,'exif.directory','Diretório EXIF')
    const gps=link(0x8825,'gps.directory','Diretório GPS')
    const thumb=sub(root.next,'thumbnail.directory','Diretório de prévia ou outra página')
    function data(e,types,count=0,limit=4096){
      ensure(e&&types.includes(e.type)&&e.n>0&&(!count||e.n===count))
      const size=e.type===129?e.n:e.n*[0,1,1,2,4,8,1,1,2,4,8,4,8,4][e.type]
      ensure(size<=limit)
      const p=size<=4?e.at:u32(e.at)
      ensure(size<=4||outside(p,size))
      charge(size)
      return range(b,p,size)
    }
    function ascii(e){
      const s=octets(data(e,[2]))
      ensure(/^[\x20-\x7e]+\0+$/.test(s))
      return s.replace(/\0+$/,'').trim()
    }
    function exifText(e){
      if(e?.type!==129)return ascii(e)
      const bytes=data(e,[129])
      ensure(bytes.at(-1)===0)
      return utf(bytes.subarray(0,-1))
    }
    function wide(bytes){
      const be=starts(bytes,'\xfe\xff')||(!starts(bytes,'\xff\xfe')&&!le)
      return utf(bytes,be?'utf-16be':'utf-16le').replace(/^\ufeff/,'').replace(/\0+$/,'')
    }
    function comment(e){
      const raw=data(e,[7])
      if(starts(raw,'ASCII\0\0\0'))return octets(raw.subarray(8)).replace(/\0+$/,'')
      ensure(starts(raw,'UNICODE\0'))
      return wide(raw.subarray(8))
    }
    function rational(e,count=1){
      const v=view(data(e,[5],count))
      return Array.from({length:count},(_,i)=>{
        const a=v.getUint32(i*8,le),z=v.getUint32(i*8+4,le)
        ensure(z>0)
        return a/z
      })
    }
    function num(e){
      const v=view(data(e,[1,3,4],1))
      return e.type===1?v.getUint8(0):e.type===3?v.getUint16(0,le):v.getUint32(0,le)
    }
    const examined=new Set()
    function one(map,id,key,read=ascii,validate=()=>true){
      if(!map.has(id))return
      examined.add(map.get(id))
      inspect(key,catalog.get(key).label,()=>{
        const value=String(read(map.get(id)))
        add(key,value,validate(value))
      })
    }
    const datetime=v=>v.length===19&&stamp(v)
    for(const [id,key] of [[0x10d,'document'],[0x10e,'description'],[0x10f,'make'],[0x110,'model'],[0x11d,'page'],[0x131,'software'],
      [0x13b,'author'],[0x13c,'host'],[0x8298,'copyright']])one(main,id,'exif.'+key,exifText)
    one(main,0x132,'exif.modified',ascii,datetime)
    one(main,0x112,'exif.orientation',num,v=>+v>=1&&+v<=8)
    for(const [i,key] of ['title','comment','author','keywords','subject'].entries())
      one(main,0x9c9b+i,'exif.'+key,e=>utf(data(e,[1]),'utf-16le').replace(/\0+$/,''))
    for(const [id,key] of [[0xa430,'owner'],[0xa431,'serial'],[0xa433,'lensmake'],[0xa434,'lensmodel'],
      [0xa435,'lensserial'],[0xa420,'imageid'],[0x9213,'history'],[0xa436,'title'],[0xa437,'photographer'],
      [0xa438,'editor'],[0xa439,'firmware'],[0xa43a,'rawsoftware'],[0xa43b,'editsoftware'],
      [0xa43c,'metasoftware']])one(exif,id,'exif.'+key,exifText)
    one(exif,0x9003,'exif.capture',ascii,datetime)
    one(exif,0x9004,'exif.digitized',ascii,datetime)
    one(exif,0x9291,'exif.subsec',ascii,s=>/^\d{1,16}$/.test(s))
    for(const [i,key] of ['modifiedoffset','offset','digitizedoffset'].entries())
      one(exif,0x9010+i,'exif.'+key,ascii,zone)
    one(exif,0x9286,'exif.comment',comment)
    one(exif,0x8827,'exif.iso',num)
    one(exif,0x9209,'exif.flash',num)
    for(const [id,key,unit] of [[0x829a,'exposure',' s'],[0x829d,'aperture',''],[0x920a,'focal',' mm']])
      one(exif,id,'exif.'+key,e=>Number(rational(e)[0].toPrecision(6))+unit)
    if(exif.has(0x927c))block('exif.maker','Notas privadas do fabricante',null,risk.device+' '+opaque)
    if(main.has(0x14a))block('exif.subifds','Outros diretórios da imagem',null,opaque)
    if(main.has(0x8773))block('exif.icc','Perfil de cor ICC',null,opaque)
    if(main.has(0x2bc))inspect('xmp.raw','Pacote XMP',()=>xmp(data(main.get(0x2bc),[1,7],0,131072)))
    if(main.has(0x83bb))inspect('iptc.raw','Bloco IPTC',()=>iptc(data(main.get(0x83bb),[1,4,7],0,131072)))
    if(main.has(0x8649))inspect('iptc.photoshop','Recursos Photoshop',()=>resources(data(main.get(0x8649),[1,7],0,131072)))
    if(thumb.has(0x201)||thumb.has(0x202)){
      inspect('thumbnail.jpeg','Miniatura JPEG',()=>{
        const p=num(thumb.get(0x201)),n=num(thumb.get(0x202))
        ensure(outside(p,n))
        preview('thumbnail.jpeg','Miniatura JPEG',range(b,p,n))
      })
    }else if(thumb.size)block('thumbnail.other','Outra página ou prévia',null,risk.preview)
    function axis(id,max,pos,neg){
      const ref=ascii(gps.get(id))
      const [degrees,minutes,seconds]=rational(gps.get(id+1),3)
      const value=degrees+minutes/60+seconds/3600
      ensure((ref===pos||ref===neg)&&minutes<60&&seconds<60&&value<=max)
      return ((ref===neg?-1:1)*value).toFixed(6)
    }
    for(const [p,key] of [[1,'gps.coordinates'],[19,'gps.destination']]){
      if(![0,1,2,3].some(i=>gps.has(p+i)))continue
      inspect(key,catalog.get(key).label,()=>add(key,axis(p,90,'N','S')+', '+axis(p+2,180,'E','W')))
    }
    one(gps,6,'gps.altitude',e=>{
      const ref=num(gps.get(5))
      ensure(ref===0||ref===1)
      return ((ref?-1:1)*rational(e)[0]).toFixed(1)+' m'
    })
    one(gps,29,'gps.date',ascii,s=>s.length===10&&stamp(s))
    one(gps,7,'gps.time',e=>{
      const [h,m,s]=rational(e,3)
      ensure(Number.isInteger(h)&&Number.isInteger(m)&&h<24&&m<60&&s<60)
      return [h,m,Math.floor(s)].map(t=>String(t).padStart(2,'0')).join(':')
    })
    one(gps,8,'gps.satellites')
    one(gps,18,'gps.datum')
    one(gps,28,'gps.area',comment)
    // Etiquetas privadas podem existir mesmo quando todos os itens com nome
    // conhecido foram lidos. Não reutilizar rótulos declarados pelo arquivo.
    function extra(map,known,allTypes=false){
      return [...map].some(([id,e])=>!examined.has(e)&&!known.includes(id)&&
        (allTypes||!e||[1,2,7,13,129].includes(e.type)))
    }
    if(extra(gps,[1,2,3,4,5,19,20,21,22],true)||gps.has(5)&&!gps.has(6))
      block('gps.other','Outros dados GPS',null,risk.location+' '+opaque)
    if(extra(main,[0x14a,0x2bc,0x83bb,0x8649,0x8769,0x8773,0x8825])||
       extra(exif,[0x927c])||extra(thumb,[0x201,0x202]))
      block('exif.other','Outras etiquetas TIFF ou EXIF',null,opaque)
  }

  // IIM tradicional. A codificação explícita evita confundir um nome com
  // outra sequência de caracteres. Dados binários ficam fora da ficha.
  function iptc(b){
    const ids=new Map([[5,'title'],[25,'keywords'],[40,'instructions'],[55,'creation'],[60,'time'],
      [65,'software'],[80,'author'],[85,'role'],[90,'city'],[92,'sublocation'],[95,'state'],[100,'countrycode'],
      [101,'country'],[103,'job'],[105,'headline'],[110,'credit'],[115,'source'],[116,'copyright'],
      [118,'contact'],[120,'description'],[122,'writer']])
    const d=view(b)
    let p=0,utf8=false,other=false,records=0
    while(p<b.length){
      if(b.length-p<=3&&b.subarray(p).every(x=>x===0))break
      ensure(b[p++]===28&&++records<=256)
      const group=b[p++],id=b[p++]
      let n=d.getUint16(p)
      p+=2
      if(n>=32768){
        const digits=n&32767
        ensure(digits>0&&digits<=4)
        n=0
        for(let i=0;i<digits;i++)n=256*n+b[p++]
      }
      const v=range(b,p,n)
      charge(n)
      p+=n
      if(group===1&&id===90){
        utf8=n===3&&starts(v,'\x1b%G')
        if(!utf8)other=true
      }else if(group===2&&ids.has(id)){
        const key='iptc.'+ids.get(id)
        inspect(key,catalog.get(key).label,()=>{
          ensure(n<=4096&&(utf8||v.every(x=>x<128)))
          add(key,utf(v))
        })
      }else if(group!==2||id!==0)other=true
    }
    ensure(records>0)
    if(other)block('iptc.other','Outros registros IPTC',null,opaque)
  }
  function resources(b){
    const d=view(b)
    let p=starts(b,'Photoshop 3.0\0')?14:0,other=false
    if(starts(b,'\x1c'))return iptc(b)
    while(p<b.length){
      charge()
      ensure(starts(b,'8BIM',p))
      const id=d.getUint16(p+4),size=b[p+6]+1
      p+=6+size+(size&1)
      const n=d.getUint32(p)
      p+=4
      const v=range(b,p,n)
      p+=n+(n&1)
      ensure(p<=b.length)
      if(id===0x404)inspect('iptc.raw','Registros IPTC',()=>iptc(v))
      else if(id===0x424)inspect('xmp.raw','Pacote XMP',()=>xmp(v))
      else if(id===0x409||id===0x40c)inspect('thumbnail.photoshop','Miniatura do Photoshop',()=>{
        ensure(view(v).getUint32(0)===1)
        preview('thumbnail.photoshop','Miniatura do Photoshop',range(v,28,view(v).getUint32(20)))
      })
      else if(id===0x40f)block('photoshop.icc','Perfil de cor do Photoshop',n,opaque)
      else other=true
    }
    if(other)block('photoshop.other','Outros recursos do Photoshop',null,opaque)
  }

  // Subconjunto declarativo de RDF/XML. Nenhum DOM, resolução de URI, DTD,
  // entidade externa ou execução de instruções. Só publica valores depois
  // de validar o fechamento dos elementos e a vinculação dos prefixos.
  function xmp(b){
    ensure(b.length>0&&b.length<=131072)
    charge(b.length)
    const xml=utf(b).replace(/^\ufeff/,'').trim()
    ensure(!xml.includes('<!')&&!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(xml))
    const rdf='http://www.w3.org/1999/02/22-rdf-syntax-ns#'
    const names=new Map([
      ['http://purl.org/dc/elements/1.1/',{creator:'author',description:'description',rights:'copyright',subject:'keywords',title:'title',format:'format'}],
      ['http://ns.adobe.com/xap/1.0/',{CreatorTool:'software',CreateDate:'created',ModifyDate:'modified',MetadataDate:'updated'}],
      ['http://ns.adobe.com/xap/1.0/mm/',{DocumentID:'documentid',InstanceID:'instanceid',OriginalDocumentID:'originalid',DerivedFrom:'derived',History:'history'}],
      ['http://ns.adobe.com/xap/1.0/sType/ResourceEvent#',{action:'event',when:'eventtime',softwareAgent:'editor',instanceID:'instanceid'}],
      ['http://ns.adobe.com/xap/1.0/sType/ResourceRef#',{filePath:'path',documentID:'documentid',instanceID:'instanceid'}],
      ['http://ns.adobe.com/photoshop/1.0/',{City:'city',State:'state',Country:'country',Credit:'credit',Source:'source',TransmissionReference:'job',DateCreated:'capture'}],
      ['http://ns.adobe.com/exif/1.0/',{DateTimeOriginal:'capture',GPSLatitude:'latitude',GPSLongitude:'longitude',GPSAltitude:'altitude',UserComment:'comment'}],
      ['http://ns.adobe.com/exif/1.0/aux/',{SerialNumber:'serial',Lens:'lens',LensSerialNumber:'lensserial'}],
      ['http://cipa.jp/exif/1.0/',{BodySerialNumber:'serial',LensSerialNumber:'lensserial',LensModel:'lens'}],
      ['http://ns.adobe.com/tiff/1.0/',{Make:'make',Model:'model',Artist:'author',Software:'software',Copyright:'copyright'}],
      ['http://iptc.org/std/Iptc4xmpCore/1.0/xmlns/',{Location:'sublocation'}],
      ['http://www.metadataworkinggroup.com/schemas/regions/',{Name:'name'}]
    ])
    const pending=[],stack=[]
    const rootScope=new Map([['xml','http://www.w3.org/XML/1998/namespace']])
    const entity=new Map([['amp','&'],['apos',"'"],['gt','>'],['lt','<'],['quot','"']])
    function decode(s){
      return s.replace(/&(?:(amp|apos|gt|lt|quot|#\d{1,7}|#x[\da-fA-F]{1,6});)?/g,(_,name)=>{
        ensure(name)
        if(entity.has(name))return entity.get(name)
        const n=name[1]==='x'?parseInt(name.slice(2),16):Number(name.slice(1))
        ensure(n>0&&n<=0x10ffff&&(n<0xd800||n>0xdfff))
        return String.fromCodePoint(n)
      })
    }
    let p=0,roots=0,other=false
    const namePattern=/[A-Za-z_][A-Za-z0-9_.-]*(?::[A-Za-z_][A-Za-z0-9_.-]*)?/y
    const space=()=>{while(p<xml.length&&/\s/.test(xml[p]))p++}
    function name(){
      namePattern.lastIndex=p
      const m=namePattern.exec(xml)
      ensure(m&&m[0].length<=160)
      p=namePattern.lastIndex
      return m[0]
    }
    function queue(key,value){
      ensure(pending.length<160)
      pending.push(['xmp.'+key,value])
    }
    while(p<xml.length){
      charge()
      const top=stack.at(-1)
      if(xml[p]!=='<'){
        const end=xml.indexOf('<',p)
        ensure(end>=0)
        const value=decode(xml.slice(p,end)).trim()
        if(value){
          ensure(top)
          if(top.key)queue(top.key,value)
          else other=true
        }
        p=end
        continue
      }
      p++
      if(xml[p]==='?'){
        p++
        const pi=name(),end=xml.indexOf('?>',p)
        ensure((pi==='xml'||pi==='xpacket')&&end!==-1&&!top)
        p=end+2
        continue
      }
      if(xml[p]==='/'){
        p++
        ensure(top&&name()===top.tag)
        space()
        ensure(xml[p++]==='>')
        stack.pop()
        continue
      }
      ensure(stack.length<24&&(top||++roots===1))
      const tag=name(),attrs=new Map(),scope=new Map(top?.scope||rootScope)
      for(;;){
        const start=p
        space()
        if(xml[p]==='/'||xml[p]==='>')break
        charge()
        const attr=name()
        ensure(start<p-attr.length&&attrs.size<96&&!attrs.has(attr))
        space()
        ensure(xml[p++]==='=')
        space()
        const quote=xml[p++]
        ensure(quote==='"'||quote==="'")
        const end=xml.indexOf(quote,p)
        ensure(end>=0)
        const raw=xml.slice(p,end)
        ensure(!raw.includes('<'))
        const value=decode(raw)
        attrs.set(attr,value)
        if(attr==='xmlns'||attr.startsWith('xmlns:')){
          ensure(value.length<=512)
          scope.set(attr.slice(6),value)
        }
        p=end+1
      }
      ensure(scope.size<=96)
      function resolve(q,attribute=false){
        const [prefix,local]=q.includes(':')?q.split(':'):['',q]
        const uri=attribute&&!prefix?'':scope.get(prefix)
        ensure(!prefix||uri)
        const mapping=names.get(uri)
        if(mapping&&Object.hasOwn(mapping,local))return mapping[local]
        if(uri===rdf&&['li','Alt','Seq','Bag'].includes(local))return top?.key
        if(uri!==rdf&&uri!=='adobe:ns:meta/'&&prefix!=='xml')other=true
        return undefined
      }
      const key=resolve(tag)
      if(key==='history'||key==='derived')queue(key,'Registro presente')
      for(const [attr,value] of attrs){
        if(attr==='xmlns'||attr.startsWith('xmlns:'))continue
        const k=resolve(attr,true)
        if(k)queue(k,value)
      }
      const close=xml[p]==='/'
      if(close)p++
      ensure(xml[p++]==='>')
      if(!close)stack.push({scope,key,tag})
    }
    ensure(!stack.length&&roots===1)
    for(const [key,val] of pending)add(key,val)
    if(other||!pending.length)block('xmp.other','Outras propriedades XMP',b.length,opaque)
  }

  function textPNG(kind,b){
    charge(b.length)
    const cut=b.indexOf(0)
    ensure(cut>0&&cut<=79)
    const keyword=octets(b.subarray(0,cut))
    ensure(/^[\x20-\x7e\xa1-\xff]+$/.test(keyword)&&keyword.trim()===keyword&&!keyword.includes('  '))
    const known=new Map([['Author','author'],['Title','title'],['Copyright','copyright'],['Description','description'],
      ['Software','software'],['Source','source'],['Creation Time','creation'],['Comment','comment'],['Disclaimer','disclaimer']])
    let p=cut+1,value
    if(kind==='zTXt'||kind==='iTXt'&&b[p]===1){
      ensure(b[p+(kind==='iTXt'?1:0)]===0)
      return block('png.compressed','Texto compactado',b.length,'O texto não foi descompactado. '+risk.note)
    }
    if(kind==='iTXt'){
      ensure(b[p]===0&&b[p+1]===0)
      p+=2
      const language=b.indexOf(0,p),translation=b.indexOf(0,language+1)
      ensure(language>=p&&translation>language)
      const data=b.subarray(translation+1)
      if(keyword==='XML:com.adobe.xmp')return xmp(data)
      ensure(data.length<=4096)
      value=utf(data)
      if(keyword.startsWith('Redact img.')){
        const key=keyword.slice(11)
        ensure(language===p&&translation===p+1&&catalog.has(key))
        return add(key,value,true,true)
      }
      if(translation!==p+1)block('png.translation','Idioma ou tradução da chave',translation-p,opaque)
    }else value=octets(b.subarray(p))
    if(known.has(keyword))return add('png.'+known.get(keyword),value)
    // As chaves livres também podem conter nomes, caminhos ou instruções.
    if(/[\p{Cc}\p{Cf}]/u.test(value)||value.length>512)return block('png.other','Outro texto PNG',b.length,opaque)
    emit('png.other','Outro texto PNG',keyword+' · '+value,{origin:'declared',private:true,risk:'privacy',action:risk.note})
  }
  function trailing(end){
    if(end<total){
      const why='Há dados após o fim declarado do arquivo. A finalidade desses bytes é desconhecida.'
      gap(why)
      emit('structure.trailing','Dados adicionais',(total-end).toLocaleString('pt-BR')+' bytes',{risk:'warning',action:why})
    }
  }
  function png(){
    const table=Uint32Array.from({length:256},(_,v)=>{
      for(let k=0;k<8;k++)v=v&1?(v>>>1)^0xedb88320:v>>>1
      return v
    })
    const d=view(head)
    let p=8,pixels=false
    while(p<head.length){
      charge()
      const n=d.getUint32(p),kind=octets(range(head,p+4,4)),v=range(head,p+8,n)
      ensure(/^[A-Za-z]{2}[A-Z][A-Za-z]$/.test(kind))
      let c=0xffffffff
      for(let i=p+4;i<p+n+8;i++)c=table[(c^head[i])&255]^(c>>>8)
      const crc=(c^0xffffffff)>>>0
      ensure((p===8)===(kind==='IHDR'))
      p+=12+n
      if(d.getUint32(p-4)!==crc){
        issue('structure.crc','Integridade do bloco PNG','A soma CRC de um bloco não confere. Ele não foi interpretado.',true)
        continue
      }
      if(kind==='IHDR')ensure(n===13&&view(v).getUint32(0)>0&&view(v).getUint32(4)>0)
      else if(kind==='IDAT')pixels=true
      else if(kind==='IEND'){ensure(!n&&pixels);return trailing(p)}
      else if(kind==='eXIf')inspect('exif.raw','Bloco EXIF',()=>tiff(v))
      else if(['tEXt','iTXt','zTXt'].includes(kind))inspect('png.raw','Bloco de texto PNG',()=>textPNG(kind,v))
      else if(kind==='tIME')inspect('png.modified','Data PNG',()=>{
        ensure(n===7)
        const values=[view(v).getUint16(0),...v.subarray(2)].map((k,i)=>String(k).padStart(i?2:4,'0'))
        const s=values.slice(0,3).join(':')+' '+values.slice(3).join(':')
        add('png.modified',s+' UTC',stamp(s))
      })
      else if(kind==='iCCP')block('png.icc','Perfil de cor ICC',n,opaque)
      else if(kind==='caBX')block('png.jumbf','Bloco JUMBF',n,'Pode registrar procedência. Nenhuma assinatura foi validada.')
      else if(kind==='acTL')block('png.animation','Animação PNG',n,'Quadros adicionais podem conter outras informações.')
      else if(!['PLTE','tRNS','bKGD','pHYs','sRGB','gAMA','cHRM','hIST','sBIT','sPLT','cICP','mDCV','cLLI','fcTL','fdAT'].includes(kind))
        block('png.unknown','Outro bloco PNG',n,opaque)
    }
    ensure(false)
  }
  function jpeg(){
    const d=view(head),ns='http://ns.adobe.com/xap/1.0/\0'
    let p=2,scan=false,pixels=false
    while(p<head.length){
      charge()
      if(scan){
        while(p<head.length){
          if(head[p++]!==255)continue
          while(head[p]===255)p++
          if(head[p]===0||head[p]>=0xd0&&head[p]<=0xd7){p++;continue}
          p--
          break
        }
        scan=false
      }
      ensure(head[p++]===255)
      while(head[p]===255)p++
      const id=head[p++]
      if(id===0xd9){ensure(pixels);return trailing(p)}
      if(id===1)continue
      ensure(id>=0xc0&&id!==0xd8&&!(id>=0xd0&&id<=0xd7))
      const length=d.getUint16(p),v=range(head,p+2,length-2)
      p+=length
      if(id===0xda){scan=true;pixels=true}
      else if(id===0xe1&&starts(v,'Exif\0\0'))inspect('exif.raw','Bloco EXIF',()=>tiff(v))
      else if(id===0xe1&&starts(v,ns))inspect('xmp.raw','Pacote XMP',()=>xmp(v.subarray(ns.length)))
      else if(id===0xe1&&starts(v,'http://ns.adobe.com/xmp/extension/'))block('xmp.extended','XMP estendido',v.length,opaque)
      else if(id===0xed)inspect('iptc.raw','Recursos Photoshop ou IPTC',()=>resources(v))
      else if(id===0xfe)inspect('jpeg.comment','Comentário JPEG',()=>{
        charge(v.length)
        ensure(v.length<=4096)
        add('jpeg.comment',utf(v))
      })
      else if(id===0xe0&&starts(v,'JFIF\0')){
        ensure(v.length>=14)
        const n=v[12]*v[13]*3
        if(n>0||v.length>14){
          ensure(n>0&&14+n===v.length)
          block('thumbnail.jfif','Prévia RGB JFIF',n,risk.preview,'found')
        }
      }else if(id===0xe0&&starts(v,'JFXX\0')&&v[5]===16)preview('thumbnail.jfxx','Prévia JPEG JFXX',v.subarray(6))
      else if(id===0xe2&&starts(v,'ICC_PROFILE\0'))block('jpeg.icc','Perfil de cor ICC',v.length,opaque)
      else if(id===0xe2&&starts(v,'MPF\0'))block('jpeg.mpf','Índice de múltiplas imagens',v.length,risk.preview)
      else if(id===0xeb&&starts(v,'JP'))block('jpeg.jumbf','Bloco JUMBF',v.length,'Pode registrar procedência. Nenhuma assinatura foi validada.')
      else if(id>=0xe0&&id<=0xef&&!(id===0xee&&starts(v,'Adobe')&&v.length===12))
        block('jpeg.unknown','Outro segmento JPEG',v.length,opaque)
    }
    ensure(false)
  }
  function webp(){
    const d=view(head),end=d.getUint32(4,true)+8
    ensure(end>=12&&end<=total)
    let p=12,pixels=false
    const actual=new Set()
    let flags=0
    while(p<end){
      charge()
      const kind=octets(range(head,p,4)),n=d.getUint32(p+4,true),v=range(head,p+8,n)
      p+=8+n+(n&1)
      ensure(p<=end&&p<=head.length&&(!(n&1)||head[p-1]===0))
      actual.add(kind)
      if(kind==='EXIF')inspect('exif.raw','Bloco EXIF',()=>tiff(v))
      else if(kind==='XMP ')inspect('xmp.raw','Pacote XMP',()=>xmp(v))
      else if(kind==='ICCP')block('webp.icc','Perfil de cor ICC',n,opaque)
      else if(kind==='VP8X'){ensure(n===10);flags=v[0]}
      else if(kind==='ANIM')block('webp.animation','Animação WebP',n,'Quadros adicionais podem conter outras informações.')
      else if(['VP8 ','VP8L','ANMF'].includes(kind))pixels=true
      else if(kind!=='ALPH')block('webp.unknown','Outro bloco WebP',n,opaque)
    }
    for(const [flag,k] of [[8,'EXIF'],[4,'XMP '],[32,'ICCP']]){
      if(Boolean(flags&flag)!==actual.has(k))
        issue('structure.flags','Indicação de metadados WebP','Há divergência entre a declaração e os blocos do WebP.',true)
    }
    ensure(pixels)
    trailing(end)
  }
  try{
    if(format==='PNG')png()
    else if(format==='JPEG')jpeg()
    else if(format==='TIFF')tiff(head)
    else webp()
    if(total>head.length)issue('structure.truncated','Leitura parcial','Apenas uma parte do arquivo estava disponível para leitura.')
  }catch{
    const cut=total>head.length
    const detail=cut?'A leitura terminou antes do fim do arquivo. Pode haver outros campos.':invalid
    gap(detail)
    if(steps>0&&remaining>=0&&fields.length<160)issue('structure.partial','Leitura parcial',detail,!cut)
  }
  if(fields.some(f=>f.state==='unsupported'))gap('Alguns blocos foram identificados sem leitura do conteúdo.')
  return {format,extensions:extensions[format],fields,limits:[...limits]}
}
