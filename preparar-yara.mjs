// Uso pelos mantenedores. A publicação npm só é acessada ao executar este
// comando explícito de preparação. Não instala pacotes nem executa scripts npm.
import {createHash} from 'node:crypto'
import {gzipSync} from 'node:zlib'
import {mkdirSync,readFileSync,writeFileSync,mkdtempDisposableSync,existsSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'

const root=fileURLToPath(new URL('.',import.meta.url))
const archive='https://registry.npmjs.org/@virustotal/yara-x/-/yara-x-1.25.0.tgz'
const license='https://raw.githubusercontent.com/VirusTotal/yara-x/ae2d36586f36726d268d634437ec23c701d941f2/LICENSE'
const integrity='EGTlU1zsvXbpgn5o5iXxIq8p8CwTrb2R6BI6MwWGCIzeECPvKqUGpr3sREqghpzt/pn75yz3bJStlgMdGZv9Fg=='
const vendor=join(root,'public/assets/yara-x')
const local=join(root,'.local/yara-1.25')
mkdirSync(local,{recursive:true})
async function dependency(file,url){
  const path=join(local,file)
  if(!existsSync(path)){
    const response=await fetch(url,{redirect:'error',credentials:'omit'})
    if(!response.ok)throw Error('Dependência oficial indisponível')
    writeFileSync(path,new Uint8Array(await response.arrayBuffer()),{flag:'wx'})
  }
  return readFileSync(path)
}
function verify(data,expected){
  if(createHash('sha256').update(data).digest('hex')!==expected)throw Error('Integridade divergente')
}
const tgz=await dependency('yara.tgz',archive)
if(createHash('sha512').update(tgz).digest('base64')!==integrity)throw Error('Integridade do pacote divergente')
const notice=await dependency('LICENSE',license)
verify(notice,'fdf05444c9178e662fa28810d94a1fa6ec32d7be798241c98094213317265880')
const temp=mkdtempDisposableSync(join(local,'extrair-'))
try{
  const js='package/pkg/yara_x_js.js',wasm='package/pkg/yara_x_js_bg.wasm'
  execFileSync('tar',['-xzf',join(local,'yara.tgz'),'-C',temp.path,js,wasm],{windowsHide:true})
  const src=readFileSync(join(temp.path,js)),binary=readFileSync(join(temp.path,wasm))
  verify(src,'c8f1cf9d7112facf3269ef01dc94e373252bd0c8611cde3a0b1adfbb43730673')
  verify(binary,'70ae51aa75699b46241156b60f785f0677405ecf99861cca835bb1ac1499028b')
  // Preserva os bindings síncronos. Retira o carregador por URL. O worker
  // sempre recebe o módulo local em memória, inclusive no HTML portátil.
  const core=src.toString().split('let __wbg_init_promise;')[0]
    .replace(/async function __wbg_load\([\s\S]+?(?=function initSync\()/,'')
    .replace(/^export class /gm,'class ')
  if(!core.includes('function initSync(')||/fetch\(|import\.meta|^export /m.test(core))throw Error('Bindings inesperados')
  const packed=gzipSync(binary,{level:9}).toString('base64')
  const wrapped='/* @virustotal/yara-x 1.25.0 · BSD-3-Clause · LICENSE.txt · Adaptado por preparar-yara.mjs */\n'+
    'export function runtime(){\n'+core+'return {initSync,Compiler}\n}\n'+
    "export const engineGzip='"+packed+"'\n"
  mkdirSync(vendor,{recursive:true})
  writeFileSync(join(vendor,'engine.js'),wrapped)
  writeFileSync(join(vendor,'LICENSE.txt'),notice)
  console.log('YARA-X 1.25.0 conferido e preparado. '+Buffer.byteLength(wrapped)+' bytes com bindings.')
}finally{temp.remove()}
