// Empacotamento offline para abrir a aplicação por duplo clique.
// Resolve somente imports nomeados estáticos dos módulos distribuídos.
import {posix} from 'node:path'
import {readFileSync,writeFileSync,lstatSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {assets,linkOrigins} from './resources.mjs'
import {manifestURL,packageURL,appVersion} from './public/core/channel.js'
if(JSON.parse(readFileSync(new URL('./package.json',import.meta.url),'utf8')).version!==appVersion)throw Error('Versão do aplicativo divergente.')

function bytes(file){
  if(!assets.includes(file))throw Error('Recurso ausente na lista de distribuição.')
  return readFileSync(new URL('./public/'+file,import.meta.url))
}
const read=file=>bytes(file).toString('utf8').replace(/\r\n/g,'\n')
// O Git pode normalizar as quebras de linha do SVG. As fontes WOFF2 são binárias.
const data=(file,mime)=>{
  const content=mime==='image/svg+xml'?Buffer.from(read(file)):bytes(file)
  return 'data:'+mime+';base64,'+content.toString('base64')
}
const built=new Map()
const visiting=new Set()
function bundle(file){
  const id=JSON.stringify(file)
  if(built.has(file))return 'modules['+id+']'
  if(visiting.has(file))throw Error('Dependência circular.')
  visiting.add(file)
  const names=new Set()
  const code=read(file)
    .replace(/^(import|export)\s*\{([\w, ]+)\}\s*from\s*'([\w./-]+)'\s*$/gm,(_,type,items,src)=>{
      if(type==='export')items.split(',').forEach(name=>names.add(name.trim()))
      const ref=bundle(posix.join(posix.dirname(file),src))
      return 'const {'+items+'}='+ref+';\n'
    })
    .replace(/^export ((?:async )?(?:const|function\*?) (\w+))/gm,(_,decl,name)=>{names.add(name);return decl})
  if(/^(?:export|import)\b/m.test(code)||/<\/script/i.test(code))throw Error('Módulo incompatível com a versão portátil.')
  visiting.delete(file)
  built.set(file,'modules['+id+']=(()=>{\n'+code+'\nreturn {'+[...names].join(',')+'}\n})();')
  return 'modules['+id+']'
}
bundle('app.js')
const js='const modules=Object.create(null);\n'+[...built.values()].join('\n')
const hash=createHash('sha256').update(js).digest('base64')
const renewable=process.argv.includes('--links')
const allowed=renewable?' '+linkOrigins:''
const csp="default-src 'none'; script-src 'sha256-"+hash+"' 'wasm-unsafe-eval'; worker-src blob:; connect-src "+manifestURL+" "+packageURL+allowed+"; style-src 'unsafe-inline'; font-src data:; img-src blob: data:; base-uri 'none'; form-action 'none'"
const css=read('fonts.css').replace(/url\(([^)]+)\)/g,(_,file)=>'url('+data(file,'font/woff2')+')')+'\n'+assets.filter(n=>n.endsWith('.css')&&n!=='fonts.css').map(read).join('\n')
const license=readFileSync(new URL('./LICENSE',import.meta.url),'utf8').replace(/\r\n/g,'\n')
const licenses=[license,...assets.filter(n=>n.endsWith('.txt')).map(read)].join('\n\n').replaceAll('&','&amp;').replaceAll('<','&lt;')
  // Entidades preservam exatamente os espaços finais das licenças originais.
  .replace(/ +$/gm,spaces=>'&#32;'.repeat(spaces.length))
const html=read('index.html')
  .replace('<meta charset="utf-8">','<meta charset="utf-8">\n'+(renewable?'<meta name="redact-link-updates" content="true">\n':'')+'  <meta http-equiv="x-dns-prefetch-control" content="off">\n  <meta http-equiv="Content-Security-Policy" content="'+csp+'">')
  .replaceAll('marca.svg',data('marca.svg','image/svg+xml'))
  .replace(/^ *<link rel="stylesheet" href="fonts.css">\n/m,'')
  .replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+css+'</style>')
  .replace(/^ *<link rel="stylesheet" href="(?:protection|check|domain|photo|link-safety|workspace)\.css">\n/gm,'')
  .replace('<script type="module" src="app.js"></script>',()=>'<script type="module">'+js+'</script>')
  .replace('</body>',()=>'<template id="licencas">'+licenses+'</template>\n</body>')
const target=new URL(renewable?'./Redact-Atualizavel.html':'./Redact.html',import.meta.url)
const flags=process.argv.slice(2).filter(x=>x!=='--links')
if(!flags.length) {
  const old=lstatSync(target,{throwIfNoEntry:false})
  if(old&&(!old.isFile()||old.nlink!==1))throw Error('Destino de saída inesperado.')
  writeFileSync(target,html)
} else if(flags.length===1 && flags[0]==='--check') {
  if(!readFileSync(target).equals(Buffer.from(html))){
    console.error('O HTML diverge das fontes. Revise as mudanças e execute node portable.mjs'+(renewable?' --links':'')+'.')
    process.exitCode=1
  } else console.log((renewable?'Redact-Atualizavel.html':'Redact.html')+' corresponde às fontes e licenças locais.')
} else {
  console.error('Uso: node portable.mjs [--links] [--check]')
  process.exitCode=2
}
