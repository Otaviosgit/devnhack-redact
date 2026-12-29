// A função inteira é serializada para um worker. Não importa módulos, não
// usa codecs e não interpreta anexos. O resultado público não inclui offsets.
export async function mediaPrivacy(bytes,extension,remove=null){
  const max=32*1024*1024
  const failure=()=>new Error('A cópia não passou pelas validações de mídia. O original foi preservado.')
  const check=ok=>{if(!ok)throw failure()}
  const requested=remove!==null
  if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>max){
    if(requested)throw failure()
    return null
  }
  if(requested)check(Array.isArray(remove)&&remove.length>0&&remove.length<=128)
  const take=new Set(remove||[])
  if(requested)check(take.size&&take.size<=128&&take.size===remove.length&&remove.every(c=>typeof c==='string'&&c.startsWith('av.')))
  const labels={
    artist:'Artista ou autoria',title:'Título',album:'Álbum',albumartist:'Artista do álbum',comment:'Comentários',
    description:'Descrição',copyright:'Créditos e direitos',date:'Data declarada',location:'Localização declarada',
    software:'Software de criação',device:'Aparelho de origem',picture:'Imagem incorporada',text:'Texto adicional',
    private:'Bloco privado',url:'Endereço associado',composer:'Composição',lyrics:'Letra ou transcrição',
    serial:'Identificador',email:'Identificador de conta',chapter:'Capítulos',vendor:'Identificação do codificador',
    id3:'Etiqueta ID3 incorporada',legacy:'Etiqueta ID3v1',bext:'Identificação de produção BWF',encoder:'Codificador de vídeo',
    xml:'Dados XML de produção',xmp:'Metadados XMP',name:'Nome da faixa',attachment:'Anexos',
    tags:'Etiquetas do contêiner',muxer:'Programa de empacotamento',created:'Criação de contêiner ou faixas',
    changed:'Alteração de contêiner ou faixas',publisher:'Editora',preview:'Prévia incorporada',info:'Informação adicional'
  }
  const advice={
    artist:'Pode revelar quem gravou ou produziu a mídia. Revise os créditos antes de compartilhar.',
    copyright:'Pode incluir nome e contato. Preserve créditos exigidos pela licença.',
    location:'Pode revelar locais de gravação. Confira também cenas, falas e placas.',
    device:'O modelo e a marca podem indicar qual dispositivo foi usado.',
    software:'O nome ou a versão pode identificar o ambiente de produção.',
    vendor:'A identificação do codificador pode indicar o programa usado.',
    picture:'A capa pode mostrar pessoas ou conter metadados próprios. A imagem não foi aberta.',
    attachment:'Pode conter imagens, fontes ou arquivos de terceiros. Nenhum anexo foi aberto.',
    serial:'Um identificador pode vincular esta mídia a outras cópias.',
    created:'Pode revelar horários. A remoção grava zero sem mudar a duração. O relógio de origem pode usar outro fuso.',
    changed:'A remoção grava zero nas marcas de alteração. O programa de leitura pode mostrar uma data de referência.',
    url:'Pode conter um endereço particular. O destino não foi acessado.',
    xmp:'Pode conter autoria, localização e vestígios de edições. A remoção abrange o bloco inteiro.',
    xml:'Pode revelar o projeto e seus participantes. A remoção vale para o bloco inteiro.',
    private:'Pode conter identificadores ou configurações do programa. O conteúdo não foi interpretado.',
    bext:'Pode revelar o responsável, a data e o histórico de codificação. Retirar o bloco pode afetar a sincronização de produção.',
    legacy:'A etiqueta antiga no fim do arquivo pode repetir autoria e comentários. A retirada vale para o grupo inteiro.'
  }
  const write=(buf,p,n,value,le=false)=>{
    for(let i=0;i<n;i++){buf[le?p+i:p+n-1-i]=value&255;value=Math.floor(value/256)}
    check(value===0)
  }
  const put=(buf,p,name)=>{for(let i=0;i<name.length;i++)buf[p+i]=name.charCodeAt(i)}
  const eq=(a,b)=>{
    if(a.length!==b.length)return false
    for(let i=0;i<a.length;i++)if(a[i]!==b[i])return false
    return true
  }

  function inspect(d,plan){
    const n=d.length
    let format,extensions,mime,kind,blocked=false,budget=160000,decoded=0
    const fields=new Map(),limits=new Set(),edits=[],media=[]
    const identify=(name,exts,type,key)=>{format=name;extensions=exts;mime=type;kind=key}
    const warning=reason=>{blocked=true;limits.add(reason)}
    const step=(k=1)=>check((budget-=k)>=0)
    const bound=(p,size,end=n)=>check(Number.isSafeInteger(p)&&p>=0&&size>=0&&p+size<=end&&end<=n)
    const num=(p,len,le=false,end=n)=>{
      bound(p,len,end)
      let x=0
      for(let j=0;j<len;j++)x=x*256+d[le?p+len-1-j:p+j]
      check(Number.isSafeInteger(x))
      return x
    }
    const ascii=(p,len,end=n)=>{
      bound(p,len,end);check(len<=128)
      return String.fromCharCode(...d.subarray(p,p+len))
    }
    const sig=(p,s,end=n)=>p+s.length<=end&&ascii(p,s.length,end)===s
    const read=(p,end,encoding='utf-8')=>{
      if(end<=p||end-p>512||(decoded+=end-p)>131072)return ''
      try{
        const value=new TextDecoder(encoding,{fatal:true}).decode(d.subarray(p,end)).replace(/\0+$/g,'').trim()
        if(!value||value.length>160||/[\p{Cc}\p{Cf}<>]|:\/\/|www\./iu.test(value))return ''
        return value
      }catch{return ''}
    }
    const record=(id,label,value,extra={})=>{
      const code='av.'+kind+'.'+id
      const prior=fields.get(code)
      if(prior){
        if(prior.value!==value)prior.value='Várias ocorrências'
        if(extra.private)prior.private=true
        prior.action=prior.action.replace(' Todas as ocorrências serão tratadas juntas.','')+' Todas as ocorrências serão tratadas juntas.'
        if(!extra.removable)delete prior.removable
      }else{
        check(fields.size<128)
        fields.set(code,{code,label,value,origin:'read',state:'found',...extra})
      }
      return code
    }
    const tag=(id,value='',editable=true,action=advice[id])=>record(id,labels[id],value||'Presença confirmada',{
      origin:'declared',private:!!value,risk:'privacy',removable:editable,
      action:action||'Revise este campo. Pode identificar o projeto, pessoas ou o ambiente de gravação.'
    })
    const facts=(id,label,value)=>record(id,label,value,{action:'Informação técnica usada para verificar a estrutura.'})
    const hold=(id,label,description)=>record(id,label,'Presente',{risk:'privacy',action:description})
    const selected=code=>plan&&take.has(code)
    const change=(p,end,newData)=>{
      bound(p,end-p)
      check(newData.length<=end-p)
      edits.push({p,end,newData})
    }
    const stream=(p,end)=>{check(end>p);bound(p,end-p);media.push([p,end])}

    function mpeg(p){
      if(p+4>n)return null
      const v=num(p,4),ver=(v>>>19)&3,k=(v>>>12)&15,r=(v>>>10)&3
      if((v>>>21)!==2047||ver===1||((v>>>17)&3)!==1||!k||k===15||r===3||(v&3)===2)return null
      const kb=(ver===3?[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320]:[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160])[k]
      const rate=[44100,48000,32000][r]/(ver===3?1:ver===2?2:4)
      return {rate,mono:((v>>>6)&3)===3,length:Math.floor((ver===3?144000:72000)*kb/rate)+((v>>>9)&1)}
    }
    function mp3(){
      identify('MP3',['mp3'],'audio/mpeg','mp3')
      let start=0,end=n
      if(sig(0,'ID3')){
        const size=(p,last)=>{
          const v=num(p,4,false,last)
          check(!(v&0x80808080))
          return d[p]*2097152+d[p+1]*16384+d[p+2]*128+d[p+3]
        }
        bound(0,10)
        const version=d[3]
        if(![3,4].includes(version)||d[4]||d[5]){
          hold('version','Etiqueta ID3','Versão, rodapé ou sinalizadores fora do perfil de edição.')
          warning('Só editamos ID3v2.3 e 2.4 sem cabeçalho estendido, rodapé ou dessincronização.')
          return
        }
        start=10+size(6,n)
        bound(0,start)
        const mapping={TIT2:'title',TALB:'album',TPE1:'artist',TPE2:'albumartist',TCOM:'composer',
          COMM:'comment',APIC:'picture',TENC:'software',TSSE:'software',TYER:'date',TDRC:'date',
          TDAT:'date',TIME:'date',TORY:'date',TDOR:'date',TCOP:'copyright',TPUB:'publisher',
          USLT:'lyrics',TEXT:'artist',UFID:'serial',POPM:'email',TIT3:'description'}
        const kept=[]
        let p=10,changed=false
        while(p<start&&d[p]){
          step();check(kept.length<4096)
          bound(p,10,start)
          const name=ascii(p,4),len=version===4?size(p+4,start):num(p+4,4)
          check(/^[A-Z\d]{4}$/.test(name)&&len>0&&!num(p+8,2))
          const a=p+10,b=a+len
          bound(a,len,start)
          const id=mapping[name]||(name.startsWith('W')?'url':null)
          let code
          if(id){
            let value=''
            if(name.startsWith('T')&&len>1){
              const encoding=['windows-1252','utf-16le','utf-16be','utf-8'][d[a]]
              if(encoding)value=read(a+1,b,d[a]===1&&d[a+1]===254?'utf-16be':encoding)
            }
            code=tag(id,value)
          }else if(['CHAP','CTOC','ASPI','SEEK','SIGN','ENCR','GRID','LINK','MLLT','RBUF'].includes(name)){
            hold('linked','Referências na etiqueta','Uma assinatura, um índice ou uma ligação pode depender da posição original.')
            warning('Este ID3 contém vínculos ou índices sem suporte à regravação.')
          }else{
            hold('other','Outros quadros ID3','Podem conter preferências ou dados de produção. Esses quadros serão mantidos.')
            if(name==='PRIV'||name==='GEOB'){
              hold('binary','Dados adicionais no ID3','Bloco privado ou objeto incorporado. O conteúdo permanece sem interpretação.')
              warning('Um bloco privado ou objeto pode depender de posições ou de uma assinatura.')
            }
          }
          if(code&&selected(code))changed=true
          else kept.push([p,b])
          p=b
        }
        check(p>10&&d.subarray(p,start).every(v=>v===0))
        if(changed){
          // Uma etiqueta ID3 válida precisa de ao menos um quadro.
          const rewritten=new Uint8Array(kept.length?start:0)
          if(kept.length){
            rewritten.set(d.subarray(0,10))
            let at=10
            for(const [a,b] of kept){rewritten.set(d.subarray(a,b),at);at+=b-a}
          }
          change(0,start,rewritten)
        }
      }
      if(end>=start+128&&sig(end-128,'TAG')){
        end-=128
        if(selected(tag('legacy')))change(end,n,new Uint8Array())
      }
      const first=mpeg(start)
      check(first)
      let count=0
      for(let p=start;p<end;){
        step()
        const f=mpeg(p)
        check(f&&f.rate===first.rate&&f.mono===first.mono&&p+f.length<=end)
        p+=f.length; count++
      }
      check(count>=2)
      stream(start,end)
      facts('frames','Quadros MPEG Layer III',String(count))
      limits.add('Cabeçalhos MPEG e etiquetas simples. O áudio, os dados auxiliares e a qualidade da gravação não foram avaliados.')
    }

    function riff(wav){
      identify(wav?'WAV':'AVI',wav?['wav','wave']:['avi'],wav?'audio/wav':'video/x-msvideo',wav?'wav':'avi')
      const le=(p,len=4,end=n)=>num(p,len,true,end)
      check(le(4)===n-8)
      function chunks(a,b){
        const list=[]
        for(let p=a;p<b;){
          step();check(list.length<4096)
          bound(p,8,b)
          const len=le(p+4),end=p+8+len,next=end+len%2
          check(next<=b)
          list.push({p,type:ascii(p,4),a:p+8,end,next,len});p=next
        }
        return list
      }
      const junk=(buf,p=0)=>{put(buf,p,'JUNK');write(buf,p+4,4,buf.length-p-8,true)}
      const tags={IART:'artist',ICRD:'date',ICMT:'comment',INAM:'title',ISFT:'software',ICOP:'copyright',
        ISRC:'device',IENG:'artist',IPRD:'album',ITEC:'artist',IKEY:'text',ILOC:'location',ISBJ:'description'}
      function info(chunk){
        let changed=false
        const keep=[]
        for(const item of chunks(chunk.a+4,chunk.end)){
          const id=tags[item.type]
          if(id&&selected(tag(id,read(item.a,item.end,'windows-1252'))))changed=true
          else{
            if(!id)hold('other','Outros campos INFO','Há campos não interpretados. Eles serão mantidos na cópia.')
            keep.push(item)
          }
        }
        if(changed){
          const buf=new Uint8Array(chunk.next-chunk.p)
          let p=0
          if(keep.length){
            put(buf,0,'LIST');put(buf,8,'INFO');p=12
            for(const item of keep){
              buf.set(d.subarray(item.p,item.next),p);p+=item.next-item.p
            }
            write(buf,4,4,p-8,true)
          }
          junk(buf,p)
          change(chunk.p,chunk.next,buf)
        }
      }
      let fmt,header,block=0,trackCount=0
      function movies(a,b,nested=false){
        let found=false
        for(const c of chunks(a,b)){
          if(c.type==='LIST'){
            check(!nested&&sig(c.a,'rec ',c.end))
            found=movies(c.a+4,c.end,true)||found
          }else if(/^[0-9]{2}(db|dc|pc|wb)$/.test(c.type)){
            check(Number(c.type.slice(0,2))<trackCount)
            if(c.len)found=true
          }else if(c.type!=='JUNK'&&!/^ix[0-9]{2}$/.test(c.type)){
            warning('A lista de mídia AVI contém um bloco fora do perfil.')
          }
        }
        return found
      }
      const extra={bext:'bext',iXML:'xml',axml:'xml',_PMX:'xmp','id3 ':'id3','ID3 ':'id3',DISP:'preview'}
      for(const c of chunks(12,n)){
        const {p,type,a,end,len}=c
        const list=type==='LIST'?ascii(a,4,end):''
        if(type==='fmt '&&wav){
          check(!fmt&&len>=16)
          fmt=true
          const code=le(a,2),channels=le(a+2,2),rate=le(a+4),bits=le(a+14,2)
          block=le(a+12,2)
          if(![1,3].includes(code)||![16,18].includes(len)||len===18&&le(a+16,2)!==0){
            warning('Edição limitada a WAVE PCM e ponto flutuante simples.')
          }else{
            check(channels&&rate&&[8,16,24,32,64].includes(bits)&&block===channels*bits/8&&le(a+8)===block*rate)
            if(code===3)check([32,64].includes(bits))
          }
          facts('rate','Taxa de amostragem',rate+' Hz')
        }else if(type==='data'&&wav){
          check(fmt&&block&&len%block===0);stream(a,end)
        }else if(list==='hdrl'&&!wav){
          check(!header)
          const items=chunks(a+4,end),h=items.find(i=>i.type==='avih')
          check(h&&h.len>=56)
          const tracks=items.filter(i=>i.type==='LIST'&&sig(i.a,'strl',i.end))
          check(tracks.length&&tracks.length===le(h.a+24))
          trackCount=tracks.length
          for(const t of tracks){
            const boxes=chunks(t.a+4,t.end)
            const s=boxes.find(i=>i.type==='strh'),f=boxes.find(i=>i.type==='strf')
            check(s&&s.len>=56&&f&&f.len>0)
            const video=sig(s.a,'vids',s.end)
            if(!video&&!sig(s.a,'auds',s.end))warning('Há fluxo AVI fora do perfil de áudio e vídeo.')
            else check(f.len>=(video?40:16))
            if(boxes.some(i=>i.type==='strn'))hold('name','Nome de faixa AVI','O nome interno da faixa é mantido.')
          }
          facts('tracks','Fluxos de mídia',String(tracks.length));header=true
        }else if(list==='movi'&&!wav){
          check(header&&len>12&&movies(a+4,end))
          stream(a+4,end)
        }else if(list==='INFO')info(c)
        else if(extra[type]){
          const id=extra[type]
          const editable=!(id==='bext'||id==='xml')
          if(selected(tag(id,'',editable,editable?advice[id]:'Bloco de produção. É mantido porque pode definir canais ou sincronização.'))){
            const buf=new Uint8Array(c.next-p);junk(buf);change(p,c.next,buf)
          }
        }else if(type==='C2PA'||type==='MD5 '||type==='ds64'){
          warning('Uma assinatura, resumo ou tabela estendida impede a edição segura.')
        }else if(type==='JUNK'||type==='PAD '){
          if(d.subarray(a,end).some(v=>v))hold('padding','Área reservada preenchida','Pode conter dados antigos ou ajustes do gravador. O conteúdo não foi identificado e será mantido.')
        }else if(!['fact','idx1','indx'].includes(type))hold('unknown','Blocos adicionais','Podem guardar dados de produção, índices ou marcadores. Ficam na cópia.')
      }
      check(media.length===1)
      limits.add(wav?'Amostras de áudio não interpretadas. Revise o que é dito e os blocos mantidos.':
        'AVI de um único volume. A lista de mídia é preservada, sem interpretar quadros ou validar todos os índices.')
    }

    function flac(){
      identify('FLAC',['flac'],'audio/flac','flac')
      const tags={TITLE:'title',ARTIST:'artist',ALBUMARTIST:'albumartist',ALBUM:'album',
        COMPOSER:'composer',PERFORMER:'artist',COPYRIGHT:'copyright',ORGANIZATION:'publisher',
        DATE:'date',YEAR:'date',LOCATION:'location',COMMENT:'comment',DESCRIPTION:'description',
        ENCODER:'software',ENCODEDBY:'software',CONTACT:'email',LYRICS:'lyrics',ISRC:'serial',
        METADATA_BLOCK_PICTURE:'picture',COVERART:'picture',COVERARTMIME:'picture'}
      let p=4,last=false,comments=false
      for(let count=0;!last;count++){
        step();check(count<4096)
        const type=d[p]&127,size=num(p+1,3),a=p+4,end=a+size
        last=!!(d[p]&128)
        bound(a,size)
        check((count===0)===(type===0)&&type!==127)
        if(type===0){
          check(size===34&&num(a,2)>=16&&num(a+2,2)>=num(a,2))
          const rate=num(a+10,3)>>>4
          check(rate)
          facts('rate','Taxa de amostragem',rate+' Hz')
        }else if(type===4){
          check(!comments);comments=true
          let at=a
          const part=()=>{
            const len=num(at,4,true,end)
            at+=4
            bound(at,len,end);at+=len
            return at-len
          }
          const vendor=part(),vendorEnd=at
          const dropVendor=vendor<at&&d.subarray(vendor,at).some(v=>v!==32)&&selected(tag('vendor',read(vendor,at)))
          const total=num(at,4,true,end)
          check(total<=4096)
          at+=4
          const keep=[]
          for(let k=0;k<total;k++){
            step()
            const start=part()
            let pos=start
            while(pos<at&&pos-start<128&&d[pos]!==61){
              check(d[pos]>=32&&d[pos]<=125);pos++
            }
            check(pos>start&&pos<at&&d[pos]===61)
            const id=tags[ascii(start,pos-start).toUpperCase()]
            if(!id)hold('other','Outras etiquetas FLAC','Tags de terceiros podem guardar textos e ajustes de reprodução. Ficam na cópia.')
            if(!id||!selected(tag(id,id==='picture'?'':read(pos+1,at))))keep.push([start-4,at])
          }
          check(at===end)
          if(dropVendor||keep.length!==total){
            const buf=new Uint8Array(size+4)
            let cursor=0
            if(keep.length||(!dropVendor&&vendorEnd>vendor)){
              cursor=4
              if(dropVendor)cursor+=4
              else{buf.set(d.subarray(a,vendorEnd),cursor);cursor+=vendorEnd-a}
              write(buf,cursor,4,keep.length,true);cursor+=4
              for(const [s,e] of keep){buf.set(d.subarray(s,e),cursor);cursor+=e-s}
              buf[0]=4;write(buf,1,3,cursor-4)
            }
            const room=buf.length-cursor
            if(room<4){
              // Identificador de 1–3 bytes. Conservar o tamanho zerando o texto.
              check(dropVendor&&keep.length===total&&room===vendorEnd-vendor)
              buf.set(d.subarray(p,end));buf.fill(32,vendor-p,vendorEnd-p)
            }else{
              buf[cursor]=last?129:1;write(buf,cursor+1,3,room-4)
            }
            change(p,end,buf)
          }
        }else if(type===6){
          check(size>=32)
          const pictureType=num(a,4),mimeLength=num(a+4,4),descLength=num(a+8+mimeLength,4,false,end)
          const pos=a+12+mimeLength+descLength
          check(pictureType<=20&&num(pos+16,4,false,end)===end-pos-20)
          if(selected(tag('picture'))){
            const buf=new Uint8Array(size+4);buf[0]=last?129:1
            write(buf,1,3,size);change(p,end,buf)
          }
        }else if(type===1){
          if(d.subarray(a,end).some(v=>v))warning('O preenchimento FLAC contém bytes inesperados.')
        }else if(type===5){
          hold('chapter','Folha de faixas FLAC','Pode conter identificadores e índices usados na reprodução. Será mantida.')
        }else if(type===3){
          check(size%18===0)
        }else{
          hold('application','Bloco adicional FLAC','Pode conter dados de aplicativos. Não foi interpretado.')
          warning('Bloco reservado ou específico de aplicativo.')
        }
        p=end
      }
      check(p+8<=n&&d[p]===255&&(d[p+1]&254)===248&&(d[p+2]>>>4)!==0&&!(d[p+3]&1))
      const blockSize=d[p+2]>>>4,rateCode=d[p+2]&15
      check(!d[p+4]&&rateCode!==15&&d[p+3]>>>4<=10&&((d[p+3]>>>1)&7)!==3)
      const headerEnd=p+6+(blockSize===6?1:blockSize===7?2:0)+(rateCode===12?1:rateCode>=13?2:0)
      check(headerEnd+3<=n)
      let crc=0
      for(const byte of d.subarray(p,headerEnd)){
        crc^=byte
        for(let i=0;i<8;i++)crc=((crc<<1)^(crc&128?7:0))&255
      }
      check(!crc)
      // Cada quadro completo tem resto zero. O teste conjunto é adicional
      // e não localiza falhas nem substitui a validação de cada quadro.
      const lookup=new Uint16Array(256)
      for(let i=0;i<256;i++){
        let v=i<<8
        for(let j=0;j<8;j++)v=((v<<1)^(v&32768?0x8005:0))&65535
        lookup[i]=v
      }
      for(let i=p;i<n;i++)crc=((crc<<8)&65535)^lookup[(crc>>>8)^d[i]]
      if(crc)warning('CRC conjunto inesperado. Pode haver dano ou dados anexados após o áudio.')
      stream(p,n)
      limits.add('O CRC do primeiro cabeçalho e o restante conjunto dos bytes de áudio foram conferidos. A análise não decodifica amostras, não valida cada quadro nem recalcula o resumo do áudio.')
    }

    function iso(){
      const brand=ascii(8,4),qt=brand==='qt  ',audio=['M4A ','M4B '].includes(brand)
      if(!qt&&!audio&&!/^(isom|iso[2-9]|mp4[12]|avc1|M4V |MSNV|dash|cmfc)$/.test(brand))return
      identify(qt?'MOV':audio?'M4A':'MP4',qt?['mov','qt']:audio?['m4a','m4b','mp4']:['mp4','m4v','m4a'],qt?'video/quicktime':audio?'audio/mp4':'video/mp4','mp4')
      const map={'©ART':'artist','©art':'artist','©nam':'title','©alb':'album','©cmt':'comment','©des':'description',
        '©day':'date','©xyz':'location','©swr':'software','©too':'software','©mak':'device','©mod':'device',
        '©wrt':'composer','©aut':'artist','©cpy':'copyright','©lyr':'lyrics',desc:'description',aART:'albumartist',
        cprt:'copyright',covr:'picture',loci:'location',XMP_:'xmp'}
      const keysMap={'location.ISO6709':'location','location.name':'location','location.note':'location',
        'location.accuracy.horizontal':'location','location.body':'location','creationdate':'date',
        make:'device',model:'device',software:'software',artist:'artist',author:'artist',title:'title',
        comment:'comment',copyright:'copyright',description:'description',publisher:'publisher',album:'album'}
      let hasVideo=false
      const boxes=(a,b)=>{
        const result=[]
        for(let p=a;p<b;){
          step();check(result.length<4096);bound(p,8,b)
          const type=ascii(p+4,4),size=num(p,4)
          const h=size===1?16:8
          check(size||type==='mdat')
          const len=size===1?num(p+8,8,false,b):size||b-p
          check(len>=h&&p+len<=b)
          if(['moof','mvex','sidx','mfra','cmov','rmra','pssh','sinf','saio','uuid','iloc'].includes(type)){
            warning('Fragmentos, proteção, referências ou blocos privados fora do perfil de edição.')
          }
          if((type==='free'||type==='skip')&&d.subarray(p+h,p+len).some(v=>v)){
            hold('padding','Área livre com conteúdo','Pode haver resíduos de edições ou dados de produção. A área é mantida sem interpretar seu conteúdo.')
          }
          result.push({p,type,a:p+h,end:p+len,len,h});p+=len
        }
        return result
      }
      const single=(list,t,optional=false)=>{
        const matches=list.filter(c=>c.type===t)
        check(matches.length===1||!matches.length&&optional)
        return matches[0]
      }
      const free=(buf,p=0)=>{check(p+8<=buf.length);write(buf,p,4,buf.length-p);put(buf,p+4,'free')}
      function useFree(c){
        const buf=new Uint8Array(c.len)
        free(buf);change(c.p,c.end,buf)
      }
      function times(c,min){
        bound(c.a,4,c.end)
        const version=d[c.a],width=version===1?8:4
        check(version<=1&&c.end-c.a>=min+3*(width-4))
        for(const [idx,id] of ['created','changed'].entries()){
          const at=c.a+4+idx*width
          if(!d.subarray(at,at+width).some(v=>v))continue
          let value=''
          try{
            const seconds=num(at,width)
            if(seconds<=255485145599)value=new Date((seconds-2082844800)*1000).toISOString().slice(0,19).replace('T',' ')
          }catch{}
          if(selected(tag(id,value)))change(at,at+width,new Uint8Array(width))
        }
      }
      function meta(c){
        const a=c.a+(sig(c.a+4,'hdlr',c.end)?0:4)
        bound(a,0,c.end)
        const list=boxes(a,c.end),names=single(list,'keys',true),items=single(list,'ilst',true)
        const namesByIndex=[]
        if(names){
          const count=num(names.a+4,4,false,names.end)
          const keys=boxes(names.a+8,names.end)
          check(keys.length===count)
          for(const key of keys){
            let symbol=''
            if(key.type==='mdta'&&key.end-key.a<=128){
              symbol=ascii(key.a,key.end-key.a).replace(/^com\.apple\.quicktime\./,'')
            }
            namesByIndex.push(Object.hasOwn(keysMap,symbol)?keysMap[symbol]:null)
          }
          if(namesByIndex.some(v=>!v))hold('keys','Chaves adicionais de metadados','Os nomes de chaves personalizadas permanecem no arquivo.')
        }
        if(!items){
          if(list.some(v=>!['hdlr','free','keys','skip'].includes(v.type)))hold('meta','Metadados sem lista de valores','Um bloco de dados adicionais será mantido.')
          return
        }
        const keep=[]
        let changed=false
        for(const item of boxes(items.a,items.end)){
          const id=map[item.type]||namesByIndex[num(item.p+4,4)-1]
          if(!id){
            hold('other','Outros campos de mídia','Podem incluir etiquetas privadas e ajustes de reprodução. Ficam na cópia.')
            keep.push(item);continue
          }
          const values=boxes(item.a,item.end)
          check(values.length&&values.every(v=>v.type==='data'&&v.end-v.a>=8))
          const val=values[0]
          const text=values.length===1&&num(val.a,4)===1?read(val.a+8,val.end):''
          if(selected(tag(id,text)))changed=true
          else keep.push(item)
        }
        if(changed){
          const buf=new Uint8Array(items.len)
          let cursor=0
          if(keep.length){
            put(buf,4,'ilst');cursor=8
            for(const item of keep){buf.set(d.subarray(item.p,item.end),cursor);cursor+=item.len}
            write(buf,0,4,cursor)
          }
          free(buf,cursor)
          change(items.p,items.end,buf)
        }
      }
      function metadata(list){
        for(const c of list){
          if(c.type==='meta'){meta(c);continue}
          if(c.type!=='udta')continue
          const end=c.end-c.a>=4&&num(c.end-4,4)===0&&qt?c.end-4:c.end
          let atoms
          try{atoms=boxes(c.a,c.end)}catch{
            if(end===c.end)throw failure()
            atoms=boxes(c.a,end)
          }
          for(const item of atoms){
            const id=map[item.type]
            if(id){
              const size=item.end-item.a
              const value=item.type.startsWith('©')&&size>=4&&num(item.a,2)===size-4?read(item.a+4,item.end):''
              if(selected(tag(id,value)))useFree(item)
            }else if(item.type==='meta')meta(item)
            else if(!['free','skip'].includes(item.type))hold('udta','Outros dados do usuário','Dados de produção ou capítulos que serão mantidos.')
          }
        }
      }
      function table(track,ids){
        const parts=boxes(track.a,track.end)
        metadata(parts)
        const tk=single(parts,'tkhd'),mdia=single(parts,'mdia')
        times(tk,84)
        const id=num(tk.a+(d[tk.a]===1?20:12),4)
        check(id&&!ids.has(id));ids.add(id)
        const data=boxes(mdia.a,mdia.end),head=single(data,'mdhd'),handler=single(data,'hdlr'),minf=single(data,'minf')
        times(head,24)
        check(num(head.a+(d[head.a]===1?20:12),4))
        const type=ascii(handler.a+8,4,handler.end)
        if(type==='vide')hasVideo=true
        if(!['vide','soun'].includes(type)){
          hold('track','Faixa adicional','Legendas, capítulos ou dados do sensor podem conter informações privadas.')
          warning('Há faixas fora do perfil comum de áudio e vídeo.')
        }
        const info=boxes(minf.a,minf.end),stbl=single(info,'stbl')
        const dinf=single(info,'dinf'),dref=single(boxes(dinf.a,dinf.end),'dref')
        const refs=boxes(dref.a+8,dref.end)
        check(refs.length&&refs.length===num(dref.a+4,4))
        for(const ref of refs){
          if(!['url ','alis'].includes(ref.type)||ref.end-ref.a!==4||num(ref.a,4)!==1){
            warning('Referência externa ou privada. Nenhum recurso foi aberto.')
          }
        }
        const tabs=boxes(stbl.a,stbl.end),stsd=single(tabs,'stsd'),stsz=single(tabs,'stsz'),
          stts=single(tabs,'stts'),stsc=single(tabs,'stsc'),co=single(tabs,'stco',true),co64=single(tabs,'co64',true)
        check(!!co!==!!co64)
        const codecs=boxes(stsd.a+8,stsd.end)
        check(codecs.length&&codecs.length===num(stsd.a+4,4))
        for(const entry of codecs){
          const reference=num(entry.a+6,2,false,entry.end)
          check(reference&&reference<=refs.length)
          if(['encv','enca','drms','drmi'].includes(entry.type))warning('Mídia protegida. A estrutura de proteção foi preservada.')
          if(type==='vide'){
            bound(entry.a,78,entry.end)
            const w=num(entry.a+24,2),h=num(entry.a+26,2)
            if(w&&h)facts('dimensions','Dimensões declaradas da faixa',w+' × '+h)
            const length=d[entry.a+42]
            if(length>0&&length<=31)tag('encoder',read(entry.a+43,entry.a+43+length),false,
              'Nome do codificador dentro da descrição de vídeo. Esse campo permanece junto à configuração de reprodução.')
          }else if(type==='soun')bound(entry.a,28,entry.end)
        }
        const count=(box,width)=>{
          const entries=num(box.a+4,4,false,box.end)
          check(entries>0&&box.a+8+entries*width===box.end)
          step(entries);return entries
        }
        const unit=num(stsz.a+4,4,false,stsz.end),total=num(stsz.a+8,4,false,stsz.end)
        check(total>0&&total<=100000000&&stsz.a+12+(unit?0:total*4)===stsz.end)
        if(!unit)step(total)
        const runs=count(stts,8)
        let samples=0
        for(let i=0;i<runs;i++)samples+=num(stts.a+8+8*i,4)
        check(samples===total)
        const mapCount=count(stsc,12),offsets=co||co64,width=co?4:8,number=count(offsets,width)
        let next=0,index=0,per=0,boundary=1
        for(let i=1;i<=number;i++){
          if(i===boundary){
            const q=stsc.a+8+next*12
            check(num(q,4)===i)
            per=num(q+4,4)
            const idx=num(q+8,4)
            check(per&&idx&&idx<=codecs.length)
            boundary=++next<mapCount?num(q+12,4):number+1
            check(boundary>i&&boundary<=number+1)
          }
          const off=num(offsets.a+8+(i-1)*width,width)
          check(index+per<=total)
          let length=unit*per
          if(!unit)for(let j=0;j<per;j++)length+=num(stsz.a+12+(index+j)*4,4)
          check(length>0&&media.some(([a,b])=>off>=a&&off+length<=b))
          index+=per
        }
        check(index===total&&next===mapCount)
      }
      const root=boxes(0,n),ftyp=single(root,'ftyp'),movie=single(root,'moov')
      check(ftyp.p===0&&ftyp.h===8&&ftyp.len>=16&&ftyp.len%4===0)
      for(const m of root)if(m.type==='mdat')stream(m.a,m.end)
      check(media.length>0&&media.length<=16)
      const body=boxes(movie.a,movie.end)
      metadata(root);metadata(body)
      const head=single(body,'mvhd')
      times(head,100);check(num(head.a+(d[head.a]===1?20:12),4))
      const ids=new Set()
      for(const t of body)if(t.type==='trak')table(t,ids)
      check(ids.size>0)
      if(!qt)mime=hasVideo?'video/mp4':'audio/mp4'
      facts('tracks','Faixas no contêiner',String(ids.size))
      limits.add('A inspeção compara os blocos de mídia e os limites das tabelas de amostras. Quadros, som, legendas, dados internos dos codecs e áreas livres podem conter informações adicionais.')
    }

    function ebml(){
      identify('Matroska / WebM',['mkv','mka','webm'],'video/x-matroska','mkv')
      function vint(p,b,id){
        bound(p,1,b)
        const length=Math.clz32(d[p])-23
        check(length>0&&length<=(id?4:8))
        bound(p,length,b)
        const mask=255>>>length
        let value=id?d[p]:d[p]&mask
        let open=!id&&value===mask
        for(let i=1;i<length;i++){value=value*256+d[p+i];open=open&&d[p+i]===255}
        check(open||Number.isSafeInteger(value))
        return {value,length,open}
      }
      function list(a,b){
        const items=[]
        for(let p=a;p<b;){
          step();check(items.length<4096)
          const id=vint(p,b,true),size=vint(p+id.length,b,false),start=p+id.length+size.length
          const end=size.open?b:start+size.value
          check(end<=b)
          if(size.open)warning('Comprimento desconhecido de um elemento EBML. A leitura é parcial.')
          if(id.value===0x1b538667)warning('Uma assinatura EBML pode depender dos dados originais.')
          if(id.value===0xec&&d.subarray(start,end).some(v=>v)){
            hold('padding','Espaço reservado com conteúdo','Pode conter dados de edições anteriores. Este espaço não foi interpretado e será mantido.')
          }
          items.push({id:id.value,p,a:start,end});p=end
        }
        return items
      }
      function one(l,id){
        const found=l.filter(c=>c.id===id)
        check(found.length===1)
        return found[0]
      }
      const children=box=>list(box.a,box.end)
      const editable=l=>!l.some(c=>c.id===0xbf)
      function erase(c,id,ok){
        let value=''
        if(id==='date'){
          check(c.end-c.a===8)
          const ns=new DataView(d.buffer,d.byteOffset+c.a,8).getBigInt64(0)
          value=new Date(978307200000+Number(ns/1000000n)).toISOString()
        }else value=read(c.a,c.end)
        if(selected(tag(id,value,ok,ok?advice[id]:'Há um CRC no elemento pai. O campo é mantido para preservar a verificação.'))){
          const buf=new Uint8Array(c.end-c.p)
          let size=1
          while(buf.length-size-1>=128**size-1)size++
          check(buf.length>=size+1)
          buf[0]=0xec
          write(buf,1,size,buf.length-size-1)
          buf[1]|=128>>(size-1)
          change(c.p,c.end,buf)
        }
      }
      const root=list(0,n),header=children(one(root,0x1a45dfa3)),doc=one(header,0x4282)
      const name=ascii(doc.a,doc.end-doc.a)
      check(name==='matroska'||name==='webm')
      const web=name==='webm'
      identify(web?'WebM':'Matroska',web?['webm','weba']:['mkv','mka'],web?'video/webm':'video/x-matroska','mkv')
      const parts=children(one(root,0x18538067))
      const info=children(one(parts,0x1549a966)),tracks=children(one(parts,0x1654ae6b))
      for(const [id,key] of [[0x4d80,'muxer'],[0x5741,'software']]){
        const c=one(info,id)
        tag(key,read(c.a,c.end),false,'Identificação obrigatória do programa. Fica na cópia.')
      }
      const infoOk=editable(parts)&&editable(info)
      for(const item of info){
        if(item.id===0x7ba9)erase(item,'title',infoOk)
        if(item.id===0x4461)erase(item,'date',infoOk)
        if([0x73a4,0x3cb923,0x3eb923,0x4444].includes(item.id))tag('serial','',false,'Identificador usado para relacionar segmentos. Fica na cópia.')
        if([0x7384,0x3c83ab,0x3e83bb].includes(item.id))hold('filename','Nome de arquivo interno','Pode identificar o projeto ou segmentos relacionados. Fica na cópia.')
      }
      const tracksOk=editable(parts)&&editable(tracks)
      const trackIds=new Set()
      let hasVideo=false
      for(const entry of tracks.filter(c=>c.id===0xae)){
        const fields=children(entry),tid=one(fields,0xd7),codec=one(fields,0x86)
        check(tid.end-tid.a<=8&&codec.end>codec.a)
        const index=num(tid.a,tid.end-tid.a)
        check(index&&!trackIds.has(index));trackIds.add(index)
        one(fields,0x73c5)
        const type=one(fields,0x83)
        check(type.end>type.a&&type.end-type.a<=8)
        if(num(type.a,type.end-type.a)===1)hasVideo=true
        const ok=tracksOk&&editable(fields)
        for(const item of fields){
          if(item.id===0x536e)erase(item,'name',ok)
          if(item.id===0x6d80)warning('Uma faixa possui compressão ou proteção adicional.')
        }
      }
      check(trackIds.size)
      if(hasVideo)extensions=[web?'webm':'mkv']
      else mime=web?'audio/webm':'audio/x-matroska'
      facts('tracks','Faixas no contêiner',String(trackIds.size))
      let blocks=0
      for(const item of parts){
        if(item.id===0x1f43b675){
          const frames=children(item)
          one(frames,0xe7)
          for(const child of frames){
            if(child.id!==0xa3&&child.id!==0xa0)continue
            const block=child.id===0xa3?child:one(children(child),0xa1)
            const number=vint(block.a,block.end,false)
            check(!number.open&&trackIds.has(number.value)&&block.a+number.length+3<block.end)
            blocks++
          }
          stream(item.a,item.end)
        }
        if(item.id===0x1941a469)tag('attachment','',false)
        if(item.id===0x1254c367)tag('tags','',false,'As etiquetas podem ter referências, autoria ou dados privados. Permanecem no arquivo.')
        if(item.id===0x1043a770)tag('chapter','',false,'Capítulos e seus títulos podem identificar pessoas ou locais. Permanecem no arquivo.')
      }
      check(media.length&&blocks)
      limits.add('Dados dos agrupamentos de mídia são preservados sem decodificação. Anexos, etiquetas, capítulos, regiões reservadas, índices e CRC não foram verificados em profundidade.')
    }
    try{
      if(sig(0,'RIFF')&&(sig(8,'WAVE')||sig(8,'AVI ')))riff(sig(8,'WAVE'))
      else if(sig(0,'fLaC'))flac()
      else if(sig(0,'ID3')||mpeg(0)&&mpeg(mpeg(0).length))mp3()
      else if(sig(4,'ftyp')&&n>=12)iso()
      else if(sig(0,'\x1aE\xdf\xa3'))ebml()
    }catch{
      warning('Arquivo truncado, estrutura incompatível ou limite de leitura atingido. Não geramos cópia neste caso.')
    }
    if(!format)return null
    if(blocked){
      record('partial','Leitura parcial','Cópia indisponível',{
        state:'incomplete',risk:'warning',action:'Consulte os limites antes de compartilhar. Verifique o original em um editor confiável.'
      })
      for(const field of fields.values())delete field.removable
    }
    const report={format,extensions,fields:[...fields.values()],limits:[...limits]}
    return {report,mime,blocked,edits,media,fields}
  }

  const source=inspect(bytes,requested)
  if(!requested)return source?.report||null
  check(source&&!source.blocked&&source.edits.length&&source.media.length&&source.report.extensions.includes(extension))
  for(const code of take)check(source.fields.get(code)?.removable)
  let size=bytes.length
  for(const edit of source.edits)size-=edit.end-edit.p-edit.newData.length
  check(size>0&&size<=bytes.length)
  const output=new Uint8Array(size)
  let at=0,last=0
  for(const {p,end,newData} of source.edits.sort((a,b)=>a.p-b.p)){
    check(p>=last)
    output.set(bytes.subarray(last,p),at);at+=p-last
    output.set(newData,at);at+=newData.length
    last=end
  }
  output.set(bytes.subarray(last),at)
  check(at+bytes.length-last===size)
  const after=inspect(output,false)
  check(after&&!after.blocked&&after.report.format===source.report.format&&after.media.length===source.media.length)
  for(const [code,f] of source.fields){
    const g=after.fields.get(code)
    check(take.has(code)?!g:g&&f.state===g.state&&f.value===g.value)
  }
  for(let i=0;i<source.media.length;i++){
    const [p,end]=source.media[i],[q,next]=after.media[i]
    check((source.mime==='audio/mpeg'||p===q)&&eq(bytes.subarray(p,end),output.subarray(q,next)))
  }
  return {...after.report,output,ext:extension,mime:source.mime}
}
