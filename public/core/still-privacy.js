// Perfil estrito e autônomo de edição sem renderização para o Worker.
// GIF conserva todos os blocos de exibição. TIFF mantém os offsets dos pixels.
export function stillPrivacy(bytes,extension,remove=null){
  if(!(bytes instanceof Uint8Array))return null
  const signature=String.fromCharCode(...bytes.subarray(0,6))
  const gif=signature==='GIF89a'||signature==='GIF87a'
  if(!gif&&!/^(?:II[*+]\0|MM\0[*+])/.test(signature))return null
  const format=gif?'GIF':'TIFF',mime=gif?'image/gif':'image/tiff',extensions=gif?['gif']:['tif','tiff']
  const ext=typeof extension==='string'?extension.toLowerCase():''
  const failure=()=>Error('Não foi possível confirmar a estrutura e os campos da cópia. O original foi preservado.')
  const check=value=>{if(!value)throw failure()}
  const selection=remove===null?null:new Set(Array.isArray(remove)?remove:[])
  if(selection)check(extensions.includes(ext)&&selection.size>0&&selection.size===remove.length&&selection.size<=32)
  const equal=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i])
  const ceiling=32*1024*1024

  function inspect(b,write){
    const d=new DataView(b.buffer,b.byteOffset,b.length)
    const fields=[],limits=[],kept=[]
    let build=null
    const report={format,extensions,fields,limits}
    const field=(code,label,value,action,extra={})=>{
      fields.push({code,label,value,action,origin:'read',state:'found',...extra})
    }
    function metadata(code,label,value,action){
      field(code,label,value,action,{origin:'declared',private:true,risk:'privacy',removable:true})
      return write&&selection.has(code)
    }
    const part=(p,n)=>{
      check(p>=0&&n>=0&&Number.isSafeInteger(p+n)&&p+n<=b.length)
      return b.subarray(p,p+n)
    }
    function block(reason){
      limits.push(reason)
      field('still.structure','Integridade para a cópia','Sem confirmação',reason,{state:'incomplete',risk:'warning'})
      build=null
    }
    try{
      check(b.length<=ceiling)
      if(gif)readGIF()
      else readTIFF()
    }catch{
      block(b.length>ceiling?'O tamanho excede 32 MiB. A cópia foi bloqueada.':gif?
        'GIF incompleto, fora dos limites ou com extensões sem suporte. A cópia foi bloqueada.':
        'A cópia requer TIFF clássico de uma página sem compressão, com etiquetas e faixas verificáveis. Não foi possível confirmar esse perfil.')
    }
    if(!extensions.includes(ext)){
      limits.push('A extensão difere do formato identificado. A gravação foi bloqueada.')
      build=null
    }
    if(!build)for(const f of fields)delete f.removable
    if(write)check(build&&[...selection].every(id=>fields.some(f=>f.removable&&f.code===id)))
    return {report,kept,output:write?build():null}

    function readGIF(){
      // As razões de expansão são verificadas pelo comprimento das cadeias
      // LZW. Não se alocam quadros nem se exibem imagens originais.
      const u=p=>d.getUint16(p,true),width=u(6),height=u(8)
      check(width&&height&&width*height<=16777216)
      let p=13
      const palette=packed=>packed&128?2<<(packed&7):0
      const global=palette(b[10])
      if(global)check(b[11]<global)
      p+=global*3
      kept.push(part(0,p))
      let frame=0,pixels=0,steps=262144,work=16777216,loop=false,control=null,done=false
      const comments=[],xmp=[],drop=[]
      const lengths=new Uint16Array(4096)
      function subblocks(){
        const start=p
        let size=0
        for(;;){
          check(--steps>=0&&p<b.length)
          const n=b[p++]
          if(!n)break
          size+=n
          p+=n
        }
        return {start,size,end:p}
      }
      function contents({start,size}){
        const out=new Uint8Array(size)
        let i=start,q=0
        while(q<size){
          const n=b[i++]
          out.set(part(i,n),q)
          q+=n;i+=n
        }
        return out
      }
      function validateLZW(data,k,count,colors){
        check(k>=2&&k<=8)
        const clear=1<<k,end=clear+1
        let bits=k+1,next=end+1,last=0,total=0,started=false,position=0
        // Descrições anteriores ao último clear ficam fora de [end+1, next).
        for(;;){
          check(--work>=0&&position+bits<=data.length*8)
          const offset=position>>>3
          const code=((data[offset]|(data[offset+1]<<8)|(data[offset+2]<<16))>>>(position&7))&((1<<bits)-1)
          position+=bits
          if(code===clear){started=true;bits=k+1;next=end+1;last=0;continue}
          check(started)
          if(code===end){
            check(total===count&&Math.ceil(position/8)===data.length)
            if(position&7)check(!(data.at(-1)>>>(position&7)))
            break
          }
          check(code<clear?code<colors:code<=next&&last>0)
          const size=code<clear?1:code===next?last+1:lengths[code]
          check(size>0&&(total+=size)<=count)
          if(last&&next<4096){
            lengths[next++]=last+1
            if(next===1<<bits&&bits<12)bits++
          }
          last=size
        }
      }
      while(p<b.length){
        check(--steps>=0)
        const start=p,id=b[p++]
        if(id===59){
          check(!control&&frame&&p===b.length)
          done=true
        }else if(id===44){
          const left=u(p),top=u(p+2),w=u(p+4),h=u(p+6),flags=b[p+8]
          p+=9
          check(w&&h&&left+w<=width&&top+h<=height&&!(flags&24))
          check(++frame<=512&&(pixels+=w*h)<=33554432)
          const local=palette(flags),colors=local||global
          check(colors&&(!control||control.alpha<colors))
          p+=3*local
          const k=b[p++]
          validateLZW(contents(subblocks()),k,w*h,colors)
          control=null
        }else{
          check(id===33&&signature==='GIF89a')
          const kind=b[p++]
          if(kind===249){
            check(!control&&b[p]===4&&b[p+5]===0)
            const flags=b[p+1]
            check(!(flags&224)&&((flags>>>2)&7)<=3)
            control={alpha:flags&1?b[p+4]:-1}
            p+=6
          }else if(kind===254){
            const record=subblocks()
            check(comments.length<128)
            comments.push(record)
            if(write&&selection.has('still.gif.comment')){drop.push([start,p]);continue}
          }else if(kind===255){
            check(b[p++]===11)
            const app=String.fromCharCode(...part(p,11))
            p+=11
            const data=subblocks()
            if(app==='NETSCAPE2.0'||app==='ANIMEXTS1.0'){
              check(!loop&&!frame&&data.size===3&&b[data.start]===3&&b[data.start+1]===1)
              loop=true
            }else if(app==='XMP DataXMP'){
              check(xmp.length<8&&data.size>0)
              xmp.push(data)
              if(write&&selection.has('still.gif.xmp')){drop.push([start,p]);continue}
            }else throw failure()
          }else throw failure()
        }
        kept.push(part(start,p-start))
      }
      check(done)
      field('still.gif.frames','Quadros GIF',String(frame),'Confira cada quadro. A quantidade de quadros não descreve o que aparece neles.')
      if(comments.length){
        let value=comments.length===1?'1 bloco de comentário':comments.length+' blocos de comentário'
        if(comments.length===1&&comments[0].size>0&&comments[0].size<=512){
          const data=contents(comments[0])
          if(data.every(c=>c>=32&&c<127))value=String.fromCharCode(...data)
        }
        metadata('still.gif.comment','Comentários GIF',value,'Podem conter autoria ou notas pessoais. A seleção remove todos os blocos de comentário.')
      }
      if(xmp.length)metadata('still.gif.xmp','Pacote XMP do GIF',String(xmp.length),
        'Pode conter autoria, localização ou histórico. A seleção remove os pacotes XMP inteiros sem interpretar o XML.')
      limits.push('O GIF foi verificado sem exibir a animação. A remoção conserva as paletas, os quadros e a temporização. Revise o que permanece visível.')
      build=()=>{
        const out=new Uint8Array(b.length-drop.reduce((sum,[a,z])=>sum+z-a,0))
        let at=0
        for(const segment of kept){out.set(segment,at);at+=segment.length}
        check(at===out.length)
        return out
      }
    }

    function readTIFF(){
      const le=b[0]===73,u16=i=>d.getUint16(i,le),u32=i=>d.getUint32(i,le)
      check(u16(2)===42)
      const start=u32(4),count=u16(start),end=start+6+12*count
      check(start>=8&&!(start&1)&&count>0&&count<=128&&end<=b.length&&u32(end-4)===0)
      const ranges=[[0,8],[start,end]],tags=new Map(),records=[]
      const labels=new Map([
        [269,['name','Nome do documento']],[270,['description','Descrição']],[271,['make','Fabricante']],
        [272,['model','Modelo do equipamento']],[285,['page','Nome da página']],[305,['software','Programa']],
        [306,['date','Data de modificação']],[315,['author','Autoria']],[316,['host','Computador de origem']],
        [33432,['copyright','Direitos autorais']]
      ])
      const accepted=new Map([
        [254,[4]],[256,[3,4]],[257,[3,4]],[258,[3]],[259,[3]],[262,[3]],[266,[3]],
        [273,[3,4]],[274,[3]],[277,[3]],[278,[3,4]],[279,[3,4]],[282,[5]],[283,[5]],
        [284,[3]],[296,[3]],[339,[3]]
      ])
      kept.push(part(0,8))
      let previous=0
      for(let p=start+2;p<end-4;p+=12){
        const tag=u16(p),type=u16(p+2),n=u32(p+4),isText=labels.has(tag)
        check(tag>previous&&(isText?type===2:accepted.get(tag)?.includes(type))&&n>0&&n<=4096)
        previous=tag
        const size=n*[0,1,1,2,4,8][type]
        const at=size<=4?p+8:u32(p+8)
        const data=part(at,size)
        if(size>4){
          check(!(at&1))
          ranges.push([at,at+size])
        }else check(part(at+size,4-size).every(x=>!x))
        if(isText){
          check(data.at(-1)===0)
          const [suffix,label]=labels.get(tag)
          const text=data.subarray(0,-1)
          const value=text.length&&text.length<=512&&text.every(c=>c>=32&&c<127)?
            String.fromCharCode(...text):n+' bytes de texto declarado'
          const reason=tag===33432?'Confira a licença e preserve os créditos exigidos.':
            tag===306?'Pode revelar horários e hábitos. A data depende do relógio do equipamento.':
            [271,272,305,316].includes(tag)?'Pode identificar o equipamento ou o ambiente de produção.':
            'Pode identificar autoria, nomes ou detalhes internos. Revise o que deseja divulgar.'
          if(metadata('still.tiff.'+suffix,'TIFF · '+label,value,reason))continue
        }else{
          if(type===5)check(n===1&&u32(at)>0&&u32(at+4)>0)
          else tags.set(tag,Array.from({length:n},(_,i)=>type===3?u16(at+i*2):u32(at+i*4)))
        }
        const record=part(p,12)
        records.push(record)
        kept.push(record)
        if(size>4)kept.push(data)
      }
      function single(id,fallback=null){
        const values=tags.get(id)
        if(!values&&fallback!==null)return fallback
        check(values?.length===1)
        return values[0]
      }
      const w=single(256),h=single(257),channels=single(277,1),photo=single(262)
      check(w>0&&h>0&&w*h<=16777216&&(channels===1&&(photo===0||photo===1)||channels===3&&photo===2))
      check(single(259,1)===1&&single(284,1)===1&&single(266,1)===1&&single(254,0)===0)
      check([1,2,3].includes(single(296,2))&&single(274,1)>=1&&single(274,1)<=8)
      check(tags.get(258)?.length===channels&&tags.get(258).every(x=>x===8))
      if(tags.has(339))check(tags.get(339).length===channels&&tags.get(339).every(x=>x===1))
      const rows=single(278,h),n=Math.ceil(h/rows),offsets=tags.get(273),sizes=tags.get(279)
      check(rows>0&&n<=4096&&offsets?.length===n&&sizes?.length===n)
      for(let i=0;i<n;i++){
        const p=offsets[i],size=sizes[i]
        check(size===Math.min(rows,h-i*rows)*channels*w)
        kept.push(part(p,size))
        ranges.push([p,p+size])
      }
      // Só permitimos lacunas nulas. Uma região compartilhada, um objeto
      // fora do diretório ou bytes residuais bloqueiam a cópia.
      let cursor=0
      for(const [a,z] of ranges.sort((a,b)=>a[0]-b[0])){
        check(a>=cursor&&part(cursor,a-cursor).every(x=>!x))
        cursor=z
      }
      check(part(cursor,b.length-cursor).every(x=>!x))
      field('still.tiff.dimensions','Dimensões TIFF',w+' × '+h,'As faixas de pixels foram delimitadas. Confira o conteúdo visual da imagem.')
      limits.push('Apenas TIFF simples de uma página com 8 bits por canal, RGB ou cinza, sem compressão. A cópia mantém os pixels originais.')
      build=()=>{
        // A cópia zerada recebe somente o cabeçalho, o diretório encurtado,
        // os dados permitidos e as faixas de pixels no endereço original.
        const out=new Uint8Array(b.length)
        const dest=new DataView(out.buffer)
        dest.setUint16(start,records.length,le)
        for(const bytes of kept)out.set(bytes,bytes.byteOffset-b.byteOffset)
        out.fill(0,start+2,end)
        records.forEach((r,i)=>out.set(r,start+2+i*12))
        return out
      }
    }
  }

  try{
    const first=inspect(bytes,!!selection)
    if(!selection)return first.report
    const {output}=first
    check(output&&output.length>0&&!equal(bytes,output))
    const last=inspect(output,false),expected=first.report.fields.filter(f=>!selection.has(f.code))
    check(last.report.fields.length===expected.length&&last.report.fields.every((f,i)=>
      f.code===expected[i].code&&f.state==='found'&&f.value===expected[i].value))
    check(first.kept.length===last.kept.length&&first.kept.every((entry,i)=>equal(entry,last.kept[i])))
    return {...first.report,ext,mime,output}
  }catch{throw failure()}
}
