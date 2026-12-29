// Leitura estática e autocontida para o Worker. Todos os offsets são
// absolutos. Saltar um bloco não equivale a ter examinado seu conteúdo.
export function mediaFields(bytes,total,extension,tail){
  if(!(bytes instanceof Uint8Array)||!Number.isSafeInteger(total)||total<bytes.length||bytes.length<3)return null
  bytes=bytes.subarray(0,4*1024*1024)
  if(!(tail instanceof Uint8Array)||tail.length>total)tail=new Uint8Array()
  tail=tail.subarray(Math.max(0,tail.length-2*1024*1024))
  const tailAt=total-tail.length
  const fields=new Map(),gaps=new Set()
  let format,extensions,units=8192,reads=256*1024
  const limit=msg=>gaps.add(msg)
  function kind(name,...suffixes){format=name;extensions=suffixes}
  function field(code,label,value,origin='read',state='found',extra={}){
    const next={code,label,value,origin,state,...extra}
    const old=fields.get(code)
    if(old){
      if(old.value!==value||old.state!==state){
        limit('Há declarações diferentes para o mesmo campo. Confira a origem.')
        if(old.state==='found')old.state='incomplete'
      }
      return
    }
    fields.set(code,next)
  }
  const sensitive={risk:'privacy',action:'Revise este dado antes de compartilhar. Copie sem metadados em uma ferramenta compatível.'}
  function presence(code,label,valid=true){
    field('media.'+code,label,valid?'Campo preenchido':'Referência sem leitura completa','declared',valid?'found':'incomplete',sensitive)
    if(!valid)limit('Há referências de metadados sem valores confirmados.')
  }
  function assert(ok){if(!ok)throw Error('Estrutura de mídia incompleta.')}
  function step(){assert(--units>=0)}
  function part(pos,n,end=total){
    assert(pos>=0&&n>=0&&Number.isSafeInteger(pos+n)&&pos+n<=end&&end<=total&&(reads-=n)>=0)
    if(pos+n<=bytes.length)return bytes.subarray(pos,pos+n)
    if(pos>=tailAt)return tail.subarray(pos-tailAt,pos-tailAt+n)
    throw Error('Fora da janela de leitura.')
  }
  function number(pos,n,end,le=false){
    const b=part(pos,n,end)
    let x=0
    for(let i=0;i<n;i++)x=x*256+b[le?n-1-i:i]
    assert(Number.isSafeInteger(x))
    return x
  }
  function ascii(pos,n,end){assert(n<=256);return String.fromCharCode(...part(pos,n,end))}
  function signature(pos,s){return pos+s.length<=bytes.length&&ascii(pos,s.length)===s}
  function id(pos,end){return Array.from(part(pos,16,end),n=>n.toString(16).padStart(2,'0')).join('')}
  function dimensions(w,h,origin='declared'){
    assert(w>0&&h>0)
    field('media.dimensions','Dimensões',w+' × '+h+' px',origin)
  }
  function duration(seconds,estimate=false){
    if(!(seconds>0&&Number.isFinite(seconds)))return
    field('media.duration','Duração'+(estimate?' aproximada':''),seconds<0.001?'< 0,001 s':Number(seconds.toFixed(3)).toString().replace('.',',')+' s',estimate?'inferred':'declared')
  }
  function date(code,label,raw){
    // Aceitar só datas reais em padrões conhecidos, nunca o texto arbitrário da tag.
    const m=/^(\d{4})(?:[:-](\d\d)[:-](\d\d)(?:[ T](\d\d):(\d\d):(\d\d)(?:\.\d{1,9})?(Z|[+-](?:(?:0\d|1[0-3]):?[0-5]\d|14:?00))?)?)?$/.exec(raw)
    if(!m||+m[1]<1||m[2]&&(!+m[3]||+m[2]<1||+m[2]>12||+m[3]>new Date(Date.UTC(+m[1],+m[2],0)).getUTCDate())||
        +m[4]>23||+m[5]>59||+m[6]>59){presence(code,label,false);return}
    field('media.'+code,label,raw,'declared','found',{private:true})
    if(m[4]&&!m[7]&&code!=='capture')limit('Há uma data sem fuso informado. Não a trate como hora local confirmada.')
  }
  function c2pa(start,end,complete=true){
    // Exigir o tipo de conteúdo C2PA de uma descrição JUMBF no bloco apropriado.
    let found=false
    try{
      const size=number(start,4,end),desc=number(start+8,4,end)
      found=size>=34&&ascii(start+4,4,end)==='jumb'&&desc>=26&&desc+8<=size&&
        ascii(start+12,4,end)==='jumd'&&id(start+16,end)==='6332706100110010800000aa00389b71'&&
        !!(number(start+32,1,end)&2)&&desc>=30&&ascii(start+33,5,end)==='c2pa\0'
      const child=number(start+desc+8,4,end)
      complete=complete&&start+size<=end&&child>=8&&desc+8+child<=size&&ascii(start+desc+12,4,end)==='jumb'
    }catch{complete=false}
    field('c2pa.presence','Procedência C2PA',found?'Estrutura JUMBF do manifesto localizada':'Bloco declarado sem manifesto confirmado',
      found?'read':'declared',found&&complete?'found':'incomplete')
    field('c2pa.integrity','Integridade do manifesto','Vínculo com os bytes e assinatura não validados','read','unsupported')
    field('c2pa.trust','Confiança no emissor','Emissor e certificados não verificados','read','unsupported')
    limit('A estrutura C2PA pode mudar ou desaparecer na conversão. Ela não confirma a autenticidade da cena.')
  }
  function jpeg(){
    let pos=2
    while(pos<bytes.length){
      step()
      if(bytes[pos++]!==255)break
      while(bytes[pos]===255){step();pos++}
      const type=bytes[pos++]
      if(type===0xda||type===0xd9)break
      const len=number(pos,2),end=pos+len
      if(len<2)break
      if(type===0xeb&&len>=10&&signature(pos+2,'JP')&&number(pos+6,4,end)===1){
        const start=pos+10
        if(signature(start+4,'jumb')&&signature(start+12,'jumd')&&signature(start+16,'c2pa')){
          kind('JPEG','jpg','jpeg','jfif','jpe','jif','jfi')
          c2pa(start,Math.min(end,total),end<=total)
          return
        }
      }
      pos=end
    }
  }
  function png(){
    for(let p=8;p+8<=bytes.length;){
      step()
      const len=number(p,4),type=ascii(p+4,4)
      if(type==='caBX'){
        kind('PNG','png')
        c2pa(p+8,Math.min(p+8+len,total),p+12+len<=total)
        return
      }
      if(type==='IEND')break
      p+=12+len
    }
  }

  function tiff(base,end,embedded=false){
    const le=ascii(base,2,end)==='II'
    assert(le||ascii(base,2,end)==='MM')
    const u=(at,n=4)=>number(at,n,end,le)
    if(u(base+2,2)===43){
      field('media.bigtiff','BigTIFF','Diretórios de 64 bits não examinados','read','unsupported')
      limit('O leitor aceita apenas diretórios TIFF clássicos.')
      assert(!embedded)
      return
    }
    assert(u(base+2,2)===42)
    const ranges=[]
    function directory(offset){
      const pos=base+offset
      assert(offset>=8)
      const count=u(pos,2),last=pos+2+count*12
      assert(count<=2048&&last+4<=end&&ranges.every(([a,b])=>last+4<=a||pos>=b))
      ranges.push([pos,last+4])
      const tags=new Map()
      for(let p=pos+2;p<last;p+=12){
        step()
        const key=u(p,2),type=u(p+2,2),n=u(p+4)
        assert(!tags.has(key))
        tags.set(key,{type,n,slot:p+8})
      }
      return {tags,next:u(last)}
    }
    function data(tag,type,n,width=1){
      if(tag?.type!==type||tag.n!==n||!n)return null
      const size=n*width,at=size<=4?tag.slot:base+u(tag.slot)
      if(at<base+8||at+size>end||size>4&&ranges.some(([a,b])=>at+size>a&&at<b))return null
      return at
    }
    function scalar(tag){
      assert(tag?.n===1&&[3,4].includes(tag.type))
      return u(tag.slot,tag.type===3?2:4)
    }
    function text(tag,n){
      const at=data(tag,2,n)
      if(at===null||n>48||u(at+n-1,1))return ''
      return ascii(at,n-1,end)
    }
    function identity(tag,code,label){
      if(!tag)return
      const at=data(tag,2,tag.n)
      presence(code,label,at!==null&&tag.n>1&&!u(at+tag.n-1,1)&&part(at,Math.min(64,tag.n),end).some(v=>v>32))
    }
    function gps(tags,key,allowed,max){
      const ref=text(tags.get(key),2),at=data(tags.get(key+1),5,3,8)
      if(at===null||!ref||!allowed.includes(ref))return false
      const ratio=p=>u(p)/u(p+4)
      const d=ratio(at),m=ratio(at+8),s=ratio(at+16)
      return m<60&&s<60&&d+m/60+s/3600<=max
    }
    const {tags,next}=directory(u(base+4))
    if(!embedded&&tags.has(256)&&tags.has(257))dimensions(scalar(tags.get(256)),scalar(tags.get(257)))
    if(tags.has(274)){
      const value=scalar(tags.get(274))
      assert(value>0&&value<=8)
      field('media.orientation','Orientação TIFF',String(value),'declared')
    }
    identity(tags.get(271),'maker','Fabricante')
    identity(tags.get(272),'model','Modelo de câmera')
    identity(tags.get(315),'author','Autor')
    identity(tags.get(305),'software','Software')
    if(tags.has(306))date('modified','Modificação',text(tags.get(306),20))
    if(tags.has(700))presence('xmp','Metadados XMP',false)
    if(tags.has(52545)){
      const t=tags.get(52545),at=data(t,7,t.n)
      if(at!==null)c2pa(at,at+t.n)
      else c2pa(end,end,false)
    }
    if(next||tags.has(330)){
      field('media.otherImages','Outros diretórios','Possíveis páginas, imagens ou miniaturas','inferred','incomplete')
      limit('Diretórios secundários e miniaturas não foram abertos.')
    }
    if(tags.has(34853)){
      let ok=false
      try{
        const loc=directory(scalar(tags.get(34853))).tags
        ok=gps(loc,1,'NS',90)&&gps(loc,3,'EW',180)
      }catch{}
      presence('gps','Localização GPS',ok)
    }
    if(tags.has(34665)){
      const sub=directory(scalar(tags.get(34665))).tags
      identity(sub.get(42032),'owner','Identificação do proprietário')
      identity(sub.get(42033),'serial','Número de série')
      if(sub.has(36867)){
        date('capture','Data de captura',text(sub.get(36867),20))
        const zone=text(sub.get(36881),7)
        if(/^[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00)$/.test(zone)){
          field('media.zone','Fuso da captura',zone,'declared','found',{private:true})
        }else limit('Não foi possível determinar o fuso da captura.')
      }
    }
    limit('Foram lidos campos selecionados do TIFF. Os pixels e as notas do fabricante não foram examinados.')
  }

  function* boxes(start,end){
    assert(start>=0&&start<=end&&end<=total)
    for(let pos=start;pos<end;){
      step()
      const small=number(pos,4,end),type=ascii(pos+4,4,end)
      const len=small===1?number(pos+8,8,end):small||end-pos
      const p=pos+(small===1?16:8),last=pos+len
      assert(last>=p&&last<=end)
      yield {p,end:last,type}
      pos=last
    }
  }
  function brand(){
    const f=boxes(0,total).next().value
    assert(f.type==='ftyp'&&f.end>=f.p+8&&(f.end-f.p)%4===0)
    const brands=[ascii(f.p,4,f.end)]
    for(let p=f.p+8;p<f.end&&brands.length<33;p+=4)brands.push(ascii(p,4,f.end))
    const any=list=>list.some(type=>brands.includes(type))
    if(any(['avif','avis']))kind('AVIF','avif','avifs')
    else if(any(['heic','heix','hevc','hevx','heim','heis','hevm','hevs']))kind('HEIC','heic','heif','heics','heifs','hif')
    else if(any(['mif1','msf1','miaf']))kind('HEIF','heic','heif','heics','heifs','hif')
    else if(any(['qt  ']))kind('MOV','mov','qt')
    else if(any(['M4A ','M4B ','M4P ']))kind('M4A','m4a','m4b','m4p','mp4')
    else if(any(['isom','iso2','iso4','iso5','iso6','mp41','mp42','avc1','M4V ','dash']))kind('MP4','mp4','m4a','m4v','m4b','m4p','3gp','3g2')
    else return false
    return true
  }
  function photoMeta(start,end){
    const items=new Map(),locations=new Map(),props=[null],links=new Map()
    let main,idat,aux=false,complete=true
    function locate(p,end){
      const version=number(p,1,end),sizes=number(p+4,1,end),other=number(p+5,1,end)
      const offset=sizes>>4,length=sizes&15,base=other>>4,index=version?other&15:0
      assert(version<=2&&[offset,length,base,index].every(v=>[0,4,8].includes(v)))
      p+=6
      function take(n){const v=number(p,n,end);p+=n;return v}
      const width=version===2?4:2,count=take(width)
      assert(count<=2048)
      for(let i=0;i<count;i++){
        step()
        const key=take(width),method=version?take(2):0,ref=take(2),origin=take(base),runs=take(2)
        assert(!locations.has(key)&&runs<=64)
        let record=null
        for(let j=0;j<runs;j++){
          step()
          take(index)
          const pos=origin+take(offset),len=take(length)
          if(runs===1&&method<=1&&!ref&&len)record={method,pos,len}
        }
        locations.set(key,record)
      }
    }
    function associate(p,end){
      const version=number(p,1,end),wide=!!(number(p+3,1,end)&1),count=number(p+4,4,end)
      assert(version<=1&&count<=2048)
      p+=8
      for(let i=0;i<count;i++){
        step()
        const key=number(p,version?4:2,end)
        p+=version?4:2
        const n=number(p++,1,end)
        const indexes=[]
        for(let j=0;j<n;j++){
          step()
          indexes.push(number(p,wide?2:1,end)&(wide?32767:127))
          p+=wide?2:1
        }
        assert(!links.has(key))
        links.set(key,indexes)
      }
    }
    for(const b of boxes(start,end)){
      const {p,type}=b
      if(type==='pitm'){
        assert(main===undefined)
        main=number(p+4,number(p,1,b.end)?4:2,b.end)
      }else if(type==='idat')idat=b
      else if(type==='iloc')locate(p,b.end)
      else if(type==='iinf'){
        const n=number(p,1,b.end)?4:2,count=number(p+4,n,b.end)
        assert(count<=2048)
        let read=0
        for(const item of boxes(p+4+n,b.end)){
          if(item.type!=='infe')continue
          const v=number(item.p,1,item.end),w=v===3?4:2
          if(v!==2&&v!==3){complete=false;limit('Há uma versão de item HEIF sem suporte.');continue}
          const key=number(item.p+4,w,item.end)
          assert(!items.has(key))
          const encrypted=number(item.p+4+w,2,item.end)
          if(encrypted){complete=false;limit('Há itens protegidos. Nenhuma senha foi tentada.')}
          items.set(key,encrypted?'':ascii(item.p+6+w,4,item.end))
          read++
        }
        if(read!==count){complete=false;limit('A contagem de itens de imagem não confere com o diretório lido.')}
      }else if(type==='iprp'){
        for(const sub of boxes(p,b.end)){
          if(sub.type==='ipco'){
            for(const prop of boxes(sub.p,sub.end)){
              props.push(prop)
              if(prop.type==='auxC')aux=true
            }
          }else if(sub.type==='ipma')associate(sub.p,sub.end)
        }
      }else if(type==='iref'){
        for(const ref of boxes(p+4,b.end))if(['auxl','thmb','dimg'].includes(ref.type))aux=true
      }
    }
    const data=[...items.values()]
    const images=data.filter(s=>['grid','hvc1','av01','jpeg','iovl','iden'].includes(s)).length
    if(items.size)field('media.items','Itens no contêiner',String(items.size),'declared')
    if(aux||images>1){
      field('media.otherImages','Itens de imagem','Possíveis imagens auxiliares, miniaturas ou partes de uma grade','inferred','incomplete')
      limit('Outras imagens e relações entre itens não foram decodificadas.')
    }
    const shared=props.filter(p=>p?.type==='ispe')
    const primary=links.get(main)
    const relevant=primary?primary.map(i=>props[i]).filter(Boolean):shared.length===1?shared:[]
    for(const {p,end,type} of relevant){
      if(type==='ispe')dimensions(number(p+4,4,end),number(p+8,4,end),primary?'declared':'inferred')
      if(type==='irot')field('media.rotation','Rotação declarada',90*(number(p,1,end)&3)+'° anti-horário','declared')
      if(type==='imir')field('media.mirror','Espelhamento','Declarado','declared')
    }
    if(!primary&&shared.length)limit('Sem associação confirmada entre dimensões e imagem principal.')
    if(!relevant.some(p=>p.type==='ispe'))limit('Dimensões da imagem principal não localizadas nas propriedades lidas.')
    if(data.includes('mime'))presence('mime','Itens de metadados ou outros conteúdos',false)
    let exifCount=0
    for(const [key,type] of items){
      if(type!=='Exif')continue
      if(exifCount++){limit('Mais de um item EXIF. Apenas o primeiro foi examinado.');continue}
      const loc=locations.get(key)
      let valid=false
      try{
        assert(loc&&(!loc.method||idat))
        const base=loc.pos+(loc.method?idat.p:0),last=base+loc.len
        assert(last<=(loc.method?idat.end:total))
        const pos=base+4+number(base,4,last)
        tiff(pos,last,true)
        valid=true
      }catch{limit('O item EXIF está fragmentado, inacessível ou incompleto.')}
      field('media.exif','Metadados EXIF',valid?'Diretório lido':'Item declarado','declared',valid?'found':'incomplete')
    }
    if(!exifCount&&items.size&&complete)field('media.exif','Metadados EXIF','Não encontrados nos tipos de item reconhecidos','read','absent')
  }

  function movieDate(seconds){
    if(!seconds||seconds>255485232000)return
    const value=new Date((seconds-2082844800)*1000).toISOString().slice(0,19).replace('T',' ')
    field('media.created','Criação do contêiner',value+' UTC (convenção do formato)','declared','found',{private:true})
    limit('O relógio da câmera pode usar outro fuso. A criação do contêiner pode diferir da captura.')
  }
  function tag(name,p,end){
    if(p>=end)return
    const labels={author:'Autor ou artista',software:'Software de criação',model:'Modelo de câmera',maker:'Fabricante'}
    if(Object.hasOwn(labels,name)){
      presence(name,labels[name],part(p,Math.min(64,end-p),end).some(v=>v>32))
    }else if(name==='date'){
      const raw=ascii(p,Math.min(end-p,44),end).replace(/\0+$/,'')
      date('recorded','Data informada',raw)
    }else if(name==='gps'){
      const match=/^([+-]\d{2}(?:\.\d+)?)([+-]\d{3}(?:\.\d+)?)(?:[+-]\d+(?:\.\d+)?)?\/?\0*$/.exec(ascii(p,Math.min(end-p,128),end))
      presence('gps','Localização GPS',!!match&&Math.abs(+match[1])<=90&&Math.abs(+match[2])<=180)
    }
  }
  function movieTags(p,end,level=0){
    assert(level<=3)
    const names={'©ART':'author','aART':'author','©aut':'author','©too':'software','©swr':'software','©day':'date','©xyz':'gps',
      'com.apple.quicktime.location.ISO6709':'gps','com.apple.quicktime.author':'author','com.apple.quicktime.artist':'author',
      'com.apple.quicktime.creationdate':'date','com.apple.quicktime.software':'software','com.apple.quicktime.model':'model',
      'com.apple.quicktime.make':'maker'}
    const keys=[null],list=[]
    for(const b of boxes(p,end)){
      if(b.type==='meta'){
        // No QuickTime antigo o bloco pode começar diretamente com hdlr.
        const skip=b.end-b.p>=8&&ascii(b.p+4,4,b.end)==='hdlr'?0:4
        movieTags(b.p+skip,b.end,level+1)
      }else if(b.type==='keys'){
        const count=number(b.p+4,4,b.end)
        assert(count<=512)
        for(const key of boxes(b.p+8,b.end)){
          assert(keys.length<=count)
          keys.push(key.type==='mdta'&&key.end-key.p<=80?ascii(key.p,key.end-key.p,key.end):'')
        }
      }else if(b.type==='ilst')list.push(b)
      else if(Object.hasOwn(names,b.type)){
        const len=number(b.p,2,b.end)
        assert(b.p+4+len<=b.end)
        tag(names[b.type],b.p+4,b.p+4+len)
      }else if(b.type==='loci')presence('gps','Dados de localização',false)
    }
    for(const item of list){
      for(const box of boxes(item.p,item.end)){
        const key=keys[number(box.p-4,4,box.end)]||box.type
        if(!Object.hasOwn(names,key))continue
        for(const atom of boxes(box.p,box.end)){
          if(atom.type==='data'&&atom.p+8<atom.end)tag(names[key],atom.p+8,atom.end)
        }
      }
    }
  }
  function movie(start,end){
    let tracks=0
    for(const b of boxes(start,end)){
      const {p,type}=b
      if(type==='mvhd'){
        const v=number(p,1,b.end)
        assert(v<=1)
        const n=v?8:4,offset=p+4+2*n
        const scale=number(offset,4,b.end)
        assert(scale>0)
        if(!part(p+4,n,b.end).every(x=>x===255))movieDate(number(p+4,n,b.end))
        if(!part(offset+4,n,b.end).every(x=>x===255))duration(number(offset+4,n,b.end)/scale)
      }else if(type==='trak'){
        tracks++
        for(const box of boxes(p,b.end)){
          if(box.type!=='tkhd')continue
          const version=number(box.p,1,box.end)
          assert(version<=1)
          const at=box.p+(version?88:76)
          const width=number(at,4,box.end)>>>16,height=number(at+4,4,box.end)>>>16
          if(width&&height)dimensions(width,height)
        }
      }else if(type==='udta')movieTags(p,b.end)
      else if(type==='meta')movieTags(ascii(p+4,4,b.end)==='hdlr'?p:p+4,b.end)
    }
    if(tracks)field('media.tracks','Faixas de mídia',String(tracks),'read')
  }
  function iso(){
    if(!brand())return
    const image=['AVIF','HEIF','HEIC'].includes(format)
    let header=false
    for(const {p,end,type} of boxes(0,total)){
      if(type==='meta'&&image){photoMeta(p+4,end);header=true}
      else if(type==='moov'){movie(p,end);if(!image)header=true}
      else if(type==='uuid'&&id(p,end)==='d8fec3d61b0e483c92975828877ec481'){
        if(p+29<=end&&ascii(p+20,9,end)==='manifest\0')c2pa(p+37,end)
        else c2pa(end,end,false)
      }
    }
    if(!header)limit('O diretório principal do contêiner não foi localizado.')
    limit(image?'Metadados do contêiner. Não houve edição, exibição ou decodificação das imagens.':
      'Faixas e quadros sem reprodução. Apenas cabeçalhos e etiquetas reconhecidas foram examinados.')
  }

  function audio(rate,channels){
    assert(rate>0&&channels>0)
    field('media.rate','Amostragem',rate+' Hz','declared')
    field('media.channels','Canais de áudio',String(channels),'declared')
  }
  function riff(){
    const wave=signature(8,'WAVE')
    if(wave)kind('WAV','wav','wave')
    else if(!signature(8,'WEBP'))return
    const declared=8+number(4,4,total,true),end=Math.min(declared,total)
    if(declared!==total)limit('O comprimento RIFF não coincide com o arquivo.')
    function* chunks(start,last){
      for(let pos=start;pos<last;){
        step()
        const type=ascii(pos,4,last),p=pos+8,n=number(pos+4,4,last,true)
        assert(p+n<=last)
        yield {p,end:p+n,type}
        pos=p+n+(n%2)
      }
    }
    let byteRate=0,length=0
    for(const b of chunks(12,end)){
      const {p,type}=b
      if(type==='C2PA'){
        if(!wave)kind('WebP','webp')
        c2pa(p,b.end)
      }
      if(!wave)continue
      if(type==='fmt '){
        const le=(off,n)=>number(p+off,n,b.end,true)
        const codec=le(0,2),channels=le(2,2),rate=le(4,4),align=le(12,2)
        audio(rate,channels)
        const label={1:'PCM',3:'Ponto flutuante',65534:'WAVE extensível'}[codec]||'Outro formato WAVE'
        field('media.codec','Codificação',label,'declared')
        if([1,3].includes(codec)){
          const bits=le(14,2)
          assert(align===channels*Math.ceil(bits/8)&&le(8,4)===rate*align&&align>0)
          byteRate=rate*align
        }
      }else if(type==='data')length+=b.end-p
      else if(type==='bext')presence('origin','Origem do áudio Broadcast Wave',false)
      else if(type==='LIST'&&ascii(p,4,b.end)==='INFO'){
        const codes={IART:'author',ISFT:'software',ICRD:'date'}
        for(const item of chunks(p+4,b.end))if(Object.hasOwn(codes,item.type))tag(codes[item.type],item.p,item.end)
      }
    }
    if(wave){
      if(length&&byteRate)duration(length/byteRate)
      else limit('Não foi possível calcular a duração pelas amostras PCM.')
    }
  }

  function flac(){
    kind('FLAC','flac')
    let pos=4,stop=false
    while(!stop){
      step()
      const head=number(pos,1),type=head&127
      const p=pos+4,end=p+number(pos+1,3)
      stop=!!(head&128)
      assert(end<=total&&(type===0)===(pos===4))
      if(type===0){
        assert(end-p===34)
        const word=number(p+10,4,end),rate=word>>>12
        audio(rate,((word>>>9)&7)+1)
        duration(((word&15)*4294967296+number(p+14,4,end))/rate)
      }else if(type===6){
        field('media.cover','Capa de áudio','Bloco de imagem não aberto','declared','unsupported',sensitive)
      }else if(type===4){
        const keys={ARTIST:'author',AUTHOR:'author',ENCODER:'software',DATE:'date',LOCATION:'gps'}
        let at=p+4+number(p,4,end,true)
        const count=number(at,4,end,true)
        at+=4
        assert(count<=512)
        for(let i=0;i<count;i++){
          step()
          const n=number(at,4,end,true)
          at+=4
          assert(at+n<=end)
          const prefix=ascii(at,Math.min(n,24),end),sep=prefix.indexOf('=')
          const key=prefix.slice(0,sep).toUpperCase()
          if(sep>0&&Object.hasOwn(keys,key))tag(keys[key],at+sep+1,at+n)
          at+=n
        }
      }
      pos=end
    }
  }

  function mpegHeader(p){
    const v=number(p,4),version=(v>>>19)&3,rate=(v>>>10)&3,bitrate=(v>>>12)&15
    if((v>>>21)!==2047||version===1||((v>>>17)&3)!==1||rate===3||bitrate===0||bitrate===15)return null
    const kbps=(version===3?[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320]:[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160])[bitrate]
    const hz=[44100,48000,32000][rate]/(version===3?1:version===2?2:4)
    const size=Math.floor((version===3?144000:72000)*kbps/hz)+((v>>>9)&1)
    return {size,hz,kbps,channels:((v>>>6)&3)===3?1:2}
  }
  function id3(){
    kind('ID3','mp3','aac','flac','wav','aiff')
    const version=number(3,1),flags=number(5,1)
    function size(pos,end){
      const values=part(pos,4,end)
      assert(values.every(v=>v<128))
      return values.reduce((n,v)=>n*128+v,0)
    }
    const end=10+size(6,total)
    assert(end<=total)
    field('media.id3','Metadados ID3','Versão 2.'+version,'read')
    if(![3,4].includes(version)||flags&0xc0){
      limit('Versão ou sinalizadores ID3 sem leitura de etiquetas.')
    }else{
      const codes={TPE1:'author',TPE2:'author',TENC:'software',TSSE:'software',TYER:'date',TDRC:'date'}
      let pos=10
      while(pos<end&&number(pos,1,end)){
        step()
        const key=ascii(pos,4,end)
        assert(/^[A-Z0-9]{4}$/.test(key))
        const n=version===4?size(pos+4,end):number(pos+4,4,end)
        const p=pos+10
        assert(n>0&&p+n<=end)
        if(number(pos+9,1,end))limit('Há etiquetas ID3 especiais sem leitura.')
        else if(key==='APIC')field('media.cover','Capa de áudio','Referência à imagem não aberta','declared','unsupported',sensitive)
        else if(Object.hasOwn(codes,key)){
          const encoding=number(p,1,p+n)
          if(encoding===0||encoding===3||codes[key]!=='date')tag(codes[key],p+1,p+n)
          else presence('recorded','Data informada',false)
        }
        pos=p+n
      }
    }
    return end+(version===4&&flags&16?10:0)
  }
  function mp3(){
    const start=signature(0,'ID3')?id3():0
    const frame=total-start>=4&&mpegHeader(start)
    const next=frame&&total-start>=frame.size+4&&mpegHeader(start+frame.size)
    if(!next||frame.hz!==next.hz||start+frame.size+next.size>total){
      if(format)limit('As etiquetas ID3 não confirmam o formato do áudio.')
      return
    }
    kind('MP3','mp3')
    audio(frame.hz,frame.channels)
    if(frame.kbps===next.kbps){
      duration((total-start)*8/(1000*frame.kbps),true)
      limit('Duração estimada pelos dois primeiros quadros. Taxa variável e etiquetas podem distorcer o resultado.')
    }else limit('A taxa varia entre os primeiros quadros. Duração não calculada.')
  }

  const bmff=signature(4,'ftyp')
  try{
    if(signature(0,'II*\0')||signature(0,'MM\0*')||signature(0,'II+\0')||signature(0,'MM\0+')){
      kind('TIFF','tif','tiff','dng','nef','arw','cr2','rw2')
      tiff(0,total)
    }else if(bmff)iso()
    else if(signature(0,'RIFF'))riff()
    else if(signature(0,'fLaC'))flac()
    else if(signature(0,'ID3')||bytes[0]===255&&bytes[1]>=224)mp3()
    else if(signature(0,'\xff\xd8\xff'))jpeg()
    else if(signature(0,'\x89PNG\r\n\x1a\n'))png()
    else return null
  }catch{
    if(!format&&bmff)kind('ISO BMFF','heic','heif','avif','mp4','m4a','mov')
    if(!format)return null
    field('media.structure','Leitura da estrutura','Uma parte não pôde ser examinada','read','incomplete')
    limit('Bloco inválido, incompleto, fora da amostra ou acima do limite de leitura.')
  }
  if(!format)return null
  if(['WAV','FLAC','ID3','MP3'].includes(format))limit('Áudio sem reprodução. Somente cabeçalhos e etiquetas selecionadas foram lidos.')
  if(bytes.length<total)limit('Leitura por amostras. Partes fora dos blocos disponíveis podem conter outros metadados.')
  return {format,extensions,fields:[...fields.values()],limits:[...gaps]}
}
