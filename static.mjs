// Gere os arquivos de um site estático. Este comando não inicia um servidor,
// não publica e não copia o auxiliar de desktop, o motor nativo ou as bases.
import {createHash} from 'node:crypto'
import {existsSync,lstatSync,mkdirSync,mkdtempSync,readdirSync,readFileSync,realpathSync,writeFileSync} from 'node:fs'
import {basename,dirname,extname,join} from 'node:path'
import {createServer} from 'node:http'
import {fileURLToPath} from 'node:url'
import {assets,channelFiles,staticFiles,linkWorker,linkOrigins} from './resources.mjs'
import {initialPack,pinnedKey} from './public/assets/rules/initial.js'
import {openCatalog,verifyHeader} from './public/core/catalog.js'
import {sameRelease,checkProgress,manifestLimit,packageLimit} from './public/core/channel.js'
import {compatible} from './public/core/updates.js'
import {testPack} from './regras/testar-pacote.mjs'

const root=realpathSync(fileURLToPath(new URL('./',import.meta.url)))
const publicDir=join(root,'public')
const local=join(root,'.local')
const policy="default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; connect-src 'none'; worker-src 'self' blob:; manifest-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'"

function readLocal(path,limit=Infinity){
  const item=lstatSync(path)
  if(realpathSync(path)!==path||!item.isFile()||item.nlink!==1)throw Error('O recurso precisa ser um arquivo local e sem atalhos.')
  if(item.size>limit)throw Error('Recurso acima do limite.')
  const bytes=readFileSync(path)
  if(bytes.length>limit)throw Error('Recurso acima do limite.')
  return bytes
}

// Único ponto de entrada dos dois JSON. A saída usa os mesmos bytes
// validados, sem nova leitura do disco. A montagem sempre fixa a chave do app.
async function validateStaticChannel(manifest,data,license){
  const seed=initialPack,key=pinnedKey
  if(manifest.length>manifestLimit||data.length>packageLimit)throw Error('Canal acima do limite.')
  const decode=bytes=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
  const header=decode(manifest)
  await verifyHeader(header,key)
  if(Object.hasOwn(header,'payload')||header.count<4984)throw Error('Manifesto inesperado.')
  checkProgress(seed,header)
  const pack=decode(data)
  if(!pack?.payload||!sameRelease(header,pack))throw Error('O pacote diverge do manifesto.')
  const active=await openCatalog(pack,key)
  const before=await openCatalog(seed,key)
  if(!compatible(before,active)||license.toString('utf8').replaceAll('\r\n','\n')!==active.license.replaceAll('\r\n','\n'))
    throw Error('Origens ou licenças divergentes.')
  return active
}

function content(file){
  if(!/^[a-zA-Z0-9_.@/-]+$/.test(file)||file.split('/').some(p=>!p||p==='..'||p==='.'))throw Error('Nome de recurso inválido.')
  const bytes=readLocal(join(publicDir,file))
  if(file!=='index.html')return bytes
  const source=bytes.toString('utf8')
  const charset='<meta charset="utf-8">'
  if(!source.includes(charset))throw Error('Cabeçalho do editor não reconhecido.')
  return Buffer.from(source.replace('<title>Redact &amp; Check · DevnHack</title>','<title>Redact &amp; Check · DevnHack · Prévia web</title>').replace(charset,[charset,
    '<meta name="redact-static" content="true">',
    '<meta name="referrer" content="no-referrer">',
    '<meta http-equiv="Content-Security-Policy" content="'+policy+'">'
  ].join('\n  ')))
}

function directory(path){
  if(!existsSync(path))mkdirSync(path,{mode:0o700})
  if(!lstatSync(path).isDirectory()||realpathSync(path)!==path)throw Error('A pasta de saída precisa ser local e sem atalhos.')
}

// Nunca sobrescreva links nem apague arquivos estranhos à distribuição.
function checkOutput(path,names,prefix=''){
  for(const name of readdirSync(path)){
    const absolute=join(path,name),key=prefix+name
    const entry=lstatSync(absolute)
    if(entry.isDirectory()&&names.some(file=>file.startsWith(key+'/'))){
      checkOutput(absolute,names,key+'/')
    }else if(!entry.isFile()||entry.nlink!==1||!names.includes(key)){
      throw Error('Há itens inesperados na pasta de saída. Preserve-os em outra pasta antes de gerar a versão estática.')
    }
  }
}

export async function buildStatic(folder='web'){
  if(!/^(?:web|pages|teste-estatico-[a-zA-Z0-9]+)$/.test(folder))throw Error('Destino fora da área de geração.')
  const files=new Map(assets.map(name=>[name,content(name)]))
  const worker=Buffer.concat([Buffer.from(linkWorker()),content('sw.js')])
  const paths=assets.filter(name=>name!=='index.html').map(name=>'/'+name).concat('/')
  const hash=createHash('sha256')
  for(const path of paths)hash.update(path).update(files.get(path==='/'?'index.html':path.slice(1)))
  hash.update('/sw.js').update(worker)
  const version=hash.digest('hex').slice(0,20)
  const config='const VERSION='+JSON.stringify(version)+', FILES='+JSON.stringify(paths)+';\n'
  files.set('sw.js',Buffer.concat([Buffer.from(config),worker]))
  files.set('LICENSE.txt',readLocal(join(root,'LICENSE')))
  const manifest='assets/rules/feed.json',pack='assets/rules/regras.json'
  for(const [name,src] of Object.entries(channelFiles)){
    files.set(name,readLocal(join(root,src),name===manifest?manifestLimit:packageLimit))
  }
  const active=await validateStaticChannel(files.get(manifest),files.get(pack),files.get('assets/rules/LICENSE.txt'))
  const clean=folder==='pages'
  if(clean)await testPack(active.pack,pinnedKey)
  if(files.size!==staticFiles.length||staticFiles.some(name=>!files.has(name)))throw Error('Distribuição incompleta.')

  directory(local)
  const output=clean?mkdtempSync(join(local,'pages-')):join(local,folder)
  directory(output)
  checkOutput(output,staticFiles)
  for(const [name,bytes] of files){
    const target=join(output,name)
    mkdirSync(dirname(target),{recursive:true})
    writeFileSync(target,bytes,{flag:clean?'wx':'w'})
  }
  checkOutput(output,staticFiles)
  for(const [name,bytes] of files){
    if(!readLocal(join(output,name)).equals(bytes))throw Error('A saída diverge das entradas conferidas.')
  }
  return output
}

// Servidor de prévia só de leitura. Nenhuma rota de ClamAV neste modo.
// O snapshot em memória permanece consistente até encerrar o processo.
export function preview(folder,port,pages=false,demo=null){
  const base=pages?'/devnhack-redact/':'/'
  const mime={'.json':'application/json','.js':'text/javascript','.txt':'text/plain','.html':'text/html','.woff2':'font/woff2','.svg':'image/svg+xml','.css':'text/css'}
  const files=new Map(staticFiles.map(name=>['/'+name,readLocal(join(folder,name))]))
  if(demo){
    if(!pages||!demo.publicKey||!demo.files['manifest.json'])throw Error('Prévia local inválida.')
    const pin='export const linkPublicKey='+JSON.stringify(demo.publicKey)+'\nexport const linkPreview=true\n'
    const worker=files.get('/sw.js').toString().replace(linkWorker(),()=>linkWorker(true))
    const version=createHash('sha256').update(worker).update(pin).digest('hex').slice(0,20)
    files.set('/sw.js',Buffer.from(worker.replace(/^const VERSION="[^"]+"/,'const VERSION="'+version+'"')))
    files.set('/core/link-trust.js',Buffer.from(pin))
    for(const name of ['manifest.json','live.json','content.json','phishunt.json','bcb.json']){
      if(demo.files[name])files.set('/canal-links/'+name,Buffer.from(demo.files[name]))
    }
  }
  const server=createServer((req,res)=>{
    if(req.headers.host!=='127.0.0.1:'+server.address().port||!['GET','HEAD'].includes(req.method)){
      res.writeHead(403).end()
      return
    }
    if(!req.url.startsWith(base)){res.writeHead(404).end();return}
    const path='/'+(req.url.slice(base.length)||'index.html')
    if(!files.has(path)){res.writeHead(404).end();return}
    // A simulação do Pages depende somente da CSP no HTML e dos tipos MIME.
    res.writeHead(200,pages?{'Content-Type':mime[extname(path)]}:{
      'Content-Type':mime[extname(path)],
      // O worker de cache precisa buscar os recursos públicos da sua origem.
      // A página e o worker YARA-X continuam com connect-src 'none'.
      'Content-Security-Policy':path==='/sw.js'?"default-src 'none'; connect-src 'self' "+linkOrigins:policy+"; frame-ancestors 'none'",
      'Referrer-Policy':'no-referrer',
      'Cache-Control':'no-store',
      'X-Content-Type-Options':'nosniff',
      'Cross-Origin-Resource-Policy':'same-origin'
    })
    res.end(files.get(path))
  })
  return server.listen(port,'127.0.0.1')
}

if(import.meta.main){
  const flags=process.argv.slice(2)
  if(new Set(flags).size!==flags.length||flags.some(f=>!['--pages','--preview'].includes(f)))
    throw Error('Uso: node static.mjs [--pages] [--preview]')
  const pages=flags.includes('--pages')
  const folder=await buildStatic(pages?'pages':'web')
  console.log('Prévia estática gerada em .local/'+basename(folder)+'/ com '+staticFiles.length+' arquivos.')
  if(flags.includes('--preview')){
    const server=preview(folder,Number(process.env.REDACT_PORT||(pages?4196:4193)),pages)
    server.on('listening',()=>console.log('Prévia web  http://127.0.0.1:'+server.address().port+(pages?'/devnhack-redact':'')+'/#downloads'))
  }
}
