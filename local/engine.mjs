// Pacote portátil oficial para Windows x64. O navegador nunca indica o
// executável, a pasta de trabalho, a configuração ou o servidor de atualização.
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads'
import {spawn,spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {readdirSync,lstatSync,readFileSync,realpathSync,openSync,readSync,closeSync,mkdirSync,mkdtempDisposableSync,writeFileSync} from 'node:fs'
import {scanStream} from '../proximas/cli/antivirus.mjs'

const version='1.5.5'
const root=fileURLToPath(new URL('../.local',import.meta.url))
const motor=join(root,'motor','clamav-'+version+'.win.x64')
const database=join(root,'db')
const temporary=join(root,'temporarios')
const fingerprint='92794ab6fb7628e8bdb7091ecdba466b6b3937519415ece88c776b61c1cd01ae'
const day=86400000
let nextUpdate=0

function seal(motor){
  const hash=createHash('sha256')
  const names=readdirSync(motor).filter(n=>/\.dll$/i.test(n)).concat('clamscan.exe','freshclam.exe','certs/clamav.crt').sort()
  for(const name of names){
    const file=join(motor,name)
    if(!lstatSync(file).isFile())throw Error()
    hash.update(name+'\0').update(createHash('sha256').update(readFileSync(file)).digest())
  }
  return hash.digest('hex')
}

function checkFolder(path){
  if(!lstatSync(path).isDirectory()||realpathSync.native(path).toLowerCase()!==path.toLowerCase()||!(/^[a-z]:\\/i.test(path)))throw Error()
}

// O cabeçalho informa a idade publicada. A validação das bases e a leitura
// das assinaturas continuam sob responsabilidade do próprio ClamAV.
function readHeader(name){
  const paths=['.cld','.cvd'].map(ext=>join(database,name+ext)).filter(path=>{
    try{return lstatSync(path).isFile()}catch{return false}
  })
  if(paths.length!==1)throw Error()
  const fd=openSync(paths[0],'r')
  try{
    const bytes=Buffer.alloc(512)
    if(readSync(fd,bytes,0,512,0)!==512)throw Error()
    const fields=bytes.toString('ascii').trim().split(':')
    if(fields[0]!=='ClamAV-VDB'||!(/^\d{1,9}$/).test(fields[2])||!(/^\d{10}$/).test(fields[8]))throw Error()
    return {serial:Number(fields[2]),time:Number(fields[8])*1000}
  }finally{closeSync(fd)}
}
export function status(){
  if(process.platform!=='win32'||process.arch!=='x64')return {state:'missing'}
  try{
    checkFolder(root)
    checkFolder(motor)
    if(!lstatSync(join(motor,'clamscan.exe')).isFile()||!lstatSync(join(motor,'freshclam.exe')).isFile())throw Error()
  }catch{return {state:'missing'}}
  try{
    checkFolder(database)
    readHeader('main')
    readHeader('bytecode')
    const {serial,time}=readHeader('daily')
    const age=Date.now()-time
    return {state:age>3*day||age< -3600000?'stale':'ready',version,database:new Date(time).toISOString(),serial}
  }catch{return {state:'empty',version}}
}

function folder(dir){
  mkdirSync(dir,{recursive:true,mode:0o700})
  checkFolder(dir)
}
function refresh(){
  folder(database)
  const temp=mkdtempDisposableSync(join(temporary,'redact-db-'))
  try{
    const cfg=join(temp.path,'freshclam.conf')
    writeFileSync(cfg,'DatabaseMirror database.clamav.net\nTestDatabases yes\nMaxAttempts 2\nConnectTimeout 20\nReceiveTimeout 90\n',{flag:'wx'})
    const child=spawnSync(join(motor,'freshclam.exe'),['--config-file='+cfg,'--datadir='+database,'--quiet'],{
      windowsHide:true,stdio:'ignore',shell:false,cwd:motor,timeout:300000,killSignal:'SIGKILL',
      env:{SystemRoot:process.env.SystemRoot,TEMP:temp.path,TMP:temp.path,LC_ALL:'C'}
    })
    if(child.error?.code==='ETIMEDOUT')return {result:'timeout'}
    if(child.status!==0||child.error)return {result:'unavailable'}
    const info=status()
    return {result:info.state==='ready'?'updated':info.state}
  }finally{temp.remove()}
}
function execute(scanOnly){
  const {state}=status()
  if(state==='missing'||(scanOnly&&state!=='ready'))return {result:state}
  folder(temporary)
  checkFolder(join(motor,'certs'))
  if(seal(motor)!==fingerprint)return {result:'incomplete'}
  return scanOnly?{result:'ready'}:refresh()
}

// O worker recebe só a operação, nunca os bytes do usuário. A versão do
// motor é conferida fora do laço de eventos do servidor de loopback.
if(!isMainThread&&workerData?.redact){
  let outcome
  try{outcome=execute(workerData.scanOnly)}
  catch{outcome={result:'incomplete'}}
  parentPort.postMessage(outcome)
}
function run(scanOnly=false){
  return new Promise((resolve,reject)=>{
    const job=new Worker(new URL(import.meta.url),{
      workerData:{redact:true,scanOnly},execArgv:[]
    })
    job.once('message',resolve)
    job.once('error',reject)
    job.once('exit',()=>reject(Error()))
  })
}

export async function scan(chunks,options){
  const check=await run(true)
  if(check.result!=='ready')return check
  const outcome=await scanStream(chunks,options,join(motor,'clamscan.exe'),temporary,(exe,args,opts)=>
    spawn(exe,['--database='+database,...args],opts))
  if(outcome.result==='none'&&status().state!=='ready')outcome.result='incomplete'
  return outcome
}
export function update(){
  if(Date.now()<nextUpdate)return {result:'limited'}
  nextUpdate=Date.now()+15*60000
  return run()
}
