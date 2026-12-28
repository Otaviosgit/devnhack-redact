// Gere os arquivos de um site estático. Este comando não inicia um servidor,
// não publica e não copia o auxiliar de desktop, o motor nativo ou as bases.
import {createHash} from 'node:crypto'
import {existsSync,lstatSync,mkdirSync,readdirSync,readFileSync,realpathSync,writeFileSync} from 'node:fs'
import {dirname,extname,join} from 'node:path'
import {createServer} from 'node:http'
import {fileURLToPath} from 'node:url'
import {assets} from './resources.mjs'

const root=realpathSync(fileURLToPath(new URL('./',import.meta.url)))
const publicDir=join(root,'public')
const local=join(root,'.local')
const policy="default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; connect-src 'none'; worker-src 'self' blob:; manifest-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'"

function readLocal(path){
  if(realpathSync(path)!==path||!lstatSync(path).isFile())throw Error('O recurso precisa ser um arquivo local e sem atalhos.')
  return readFileSync(path)
}

function content(file){
  if(!/^[a-zA-Z0-9_.@/-]+$/.test(file)||file.split('/').some(p=>!p||p==='..'||p==='.'))throw Error('Nome de recurso inválido.')
  const bytes=readLocal(join(publicDir,file))
  if(file!=='index.html')return bytes
  const source=bytes.toString('utf8')
  const charset='<meta charset="utf-8">'
  if(!source.includes(charset))throw Error('Cabeçalho do editor não reconhecido.')
  return Buffer.from(source.replace(charset,[charset,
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

export function buildStatic(folder='web'){
  if(!/^(?:web|teste-estatico-[a-zA-Z0-9]+)$/.test(folder))throw Error('Destino fora da área de geração.')
  const files=new Map(assets.map(name=>[name,content(name)]))
  const worker=content('sw.js')
  const paths=assets.filter(name=>name!=='index.html').map(name=>'/'+name).concat('/')
  const hash=createHash('sha256')
  for(const path of paths)hash.update(path).update(files.get(path==='/'?'index.html':path.slice(1)))
  hash.update('/sw.js').update(worker)
  const version=hash.digest('hex').slice(0,20)
  const config='const VERSION='+JSON.stringify(version)+', FILES='+JSON.stringify(paths)+';\n'
  files.set('sw.js',Buffer.concat([Buffer.from(config),worker]))
  files.set('LICENSE.txt',readLocal(join(root,'LICENSE')))
  files.set('assets/rules/feed.json',content('assets/rules/feed.json'))

  const output=join(local,folder)
  directory(local)
  directory(output)
  checkOutput(output,[...files.keys()])
  for(const [name,bytes] of files){
    const target=join(output,name)
    mkdirSync(dirname(target),{recursive:true})
    writeFileSync(target,bytes)
  }
  return output
}

// Servidor de prévia só de leitura. Nenhuma rota de ClamAV neste modo.
// O snapshot em memória permanece consistente até encerrar o processo.
export function preview(folder,port){
  const mime={'.js':'text/javascript','.txt':'text/plain','.html':'text/html','.woff2':'font/woff2','.svg':'image/svg+xml','.css':'text/css'}
  const files=new Map([...assets,'sw.js','LICENSE.txt'].map(name=>['/'+name,readLocal(join(folder,name))]))
  const server=createServer((req,res)=>{
    if(req.headers.host!=='127.0.0.1:'+server.address().port||!['GET','HEAD'].includes(req.method)){
      res.writeHead(403).end()
      return
    }
    const path=req.url==='/'?'/index.html':req.url
    if(path==='/assets/rules/feed.json'){
      try{
        const data=readLocal(join(publicDir,'assets/rules/feed.json'))
        res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store','Cross-Origin-Resource-Policy':'same-origin','X-Content-Type-Options':'nosniff'})
        res.end(data)
      }catch{res.writeHead(503).end()}
      return
    }
    if(!files.has(path)){res.writeHead(404).end();return}
    res.writeHead(200,{
      'Content-Type':mime[extname(path)],
      // O worker de cache precisa buscar os recursos públicos da sua origem.
      // A página e o worker YARA-X continuam com connect-src 'none'.
      'Content-Security-Policy':path==='/sw.js'?"default-src 'none'; connect-src 'self'":policy+"; frame-ancestors 'none'",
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
  if(process.argv.length>3||process.argv[2]&&process.argv[2]!=='--preview')throw Error('Uso: node static.mjs [--preview]')
  const folder=buildStatic()
  console.log('Versão estática gerada em .local/web/ com '+(assets.length+3)+' arquivos.')
  if(process.argv[2]==='--preview'){
    const server=preview(folder,Number(process.env.REDACT_PORT||4193))
    server.on('listening',()=>console.log('Prévia web  http://127.0.0.1:'+server.address().port+'/#downloads'))
  }
}
