// Servidor exclusivo de loopback. O diretório local do motor nunca é servido.
import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {assets,channelFiles,linkWorker,linkOrigins} from './resources.mjs'
import {join, extname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {createAntivirusAPI} from './local/api.mjs'
import {status,scan,update} from './local/engine.mjs'

const port = Number(process.env.REDACT_PORT || 4187)
const root = fileURLToPath(new URL('./public/', import.meta.url))
const types = {
  '.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.woff2':'font/woff2',
  '.json':'application/json','.txt':'text/plain; charset=utf-8','.webmanifest':'application/manifest+json',
  '.wasm':'application/wasm','.png':'image/png','.gz':'application/gzip'
}
const channel=new Map(Object.entries(channelFiles).map(([name,path])=>['/'+name,join(root,'..',path)]))
const resources=[...assets,'sw.js'].map(f=>'/'+f)
function worker() {
  const files = resources.filter(name=>name!='/sw.js'&&name!='/index.html').concat('/')
  const hash = createHash('sha256')
  for(const name of [...files,'/sw.js']) {
    const file=join(root,name=='/'?'index.html':name)
    hash.update(name).update(readFileSync(file))
  }
  const helper=linkWorker()
  hash.update(helper)
  return 'const VERSION='+JSON.stringify(hash.digest('hex').slice(0,20))+', FILES='+JSON.stringify(files)+';\n'+helper+readFileSync(join(root,'sw.js'),'utf8')
}
const antivirus=createAntivirusAPI({origin:'http://127.0.0.1:'+port,status,scan,update})
const server=createServer((req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('Cross-Origin-Resource-Policy','same-origin')
  res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()')
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; connect-src 'self'; worker-src 'self' blob:; manifest-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; object-src 'none'")
  if(req.url.startsWith('/local/'))return antivirus(req,res)
  if(req.headers.host!==('127.0.0.1:'+port) || !['GET','HEAD'].includes(req.method)) {
    res.writeHead(403).end(); return
  }
  try {
    const url=req.url==='/'?'/index.html':req.url
    if (url==='/test.html') {
      res.setHeader('Content-Type',types['.html'])
      res.end('<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/fonts.css"><title>Teste local</title>');return
    }
    if(!channel.has(url)&&!resources.includes(url)) throw Error()
    if(url==='/sw.js')res.setHeader('Content-Security-Policy',"default-src 'none'; connect-src 'self' "+linkOrigins)
    const data=url==='/sw.js'?worker():readFileSync(channel.get(url)??join(root,url))
    res.setHeader('Content-Type',types[extname(url)])
    res.end(data)
  } catch { res.writeHead(404).end() }
})
server.listen(port,'127.0.0.1',()=>console.log('DevnHack Redact  http://127.0.0.1:'+port+'/'))
if(process.env.REDACT_LAUNCHER==='1'){
  process.stdin.once('end',()=>server.close())
  process.stdin.resume()
}
