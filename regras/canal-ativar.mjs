// Apenas para o titular em terminal interativo. Este arquivo não é importado
// pela aplicação, pelas compilações, pelos testes ou pelo fluxo do Actions.
// A operação cria um segredo remoto. Consulte docs/AUTOMACAO.md antes de usar.
import {createPrivateKey,createPublicKey} from 'node:crypto'
import {lstatSync,readFileSync,realpathSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {isAbsolute,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createInterface} from 'node:readline/promises'
import {pinnedKey} from '../public/assets/rules/initial.js'

const repo='Otaviosgit/devnhack-redact'
const remote='github.com/'+repo
const name='REDACT_RULES_KEY'

function check(ok){if(!ok)throw Error()}
async function activate(){
  const cli=process.argv[2]
  check(process.argv.length===3&&isAbsolute(cli)&&process.stdin.isTTY&&process.stdout.isTTY&&!process.env.CI)
  check(lstatSync(cli).isFile())
  const ui=createInterface({input:process.stdin,output:process.stdout})
  try{
    console.log('Esta operação enviará uma cópia da chave privada de assinatura ao GitHub Actions.')
    console.log('Destino exclusivo · '+remote+' · segredo '+name+'.')
    const reply=await ui.question('Para autorizar, digite exatamente “ATIVAR '+repo+'” ou pressione Enter para cancelar. ')
    if(reply!=='ATIVAR '+repo){console.log('Cancelado.');return}
  }finally{ui.close()}

  function github(args,input){
    const result=spawnSync(cli,args,{input,stdio:['pipe','pipe','ignore'],shell:false,
      windowsHide:true,timeout:60000,env:{...process.env,GH_HOST:'github.com',GH_PROMPT_DISABLED:'1',GH_DEBUG:''}})
    check(result.status===0)
    if(!input)return JSON.parse(result.stdout)
  }
  const metadata=github(['repo','view',remote,'--json','nameWithOwner,visibility,defaultBranchRef,viewerPermission,isArchived'])
  check(metadata.nameWithOwner===repo&&metadata.visibility==='PUBLIC'&&metadata.defaultBranchRef?.name==='main'&&
    metadata.viewerPermission==='ADMIN'&&!metadata.isArchived)
  const existing=github(['secret','list','--repo',remote,'--app','actions','--json','name'])
  check(Array.isArray(existing)&&!existing.some(s=>s.name===name))

  const root=realpathSync(fileURLToPath(new URL('../',import.meta.url)))
  const path=join(root,'.local','assinatura-regras','assinante.p8')
  const file=lstatSync(path)
  check(file.isFile()&&file.nlink===1&&file.size<=384&&realpathSync(path)===path)
  const original=readFileSync(path)
  let encoded
  try{
    const key=createPrivateKey({key:original,format:'der',type:'pkcs8'})
    check(createPublicKey(key).export({type:'spki',format:'der'}).toString('base64')===pinnedKey)
    encoded=Buffer.from(original.toString('base64'),'ascii')
    github(['secret','set',name,'--repo',remote,'--app','actions'],encoded)
  }finally{
    original.fill(0)
    encoded?.fill(0)
  }
  console.log('Segredo de assinatura configurado. Nenhum fluxo foi iniciado pelo utilitário.')
}

if(import.meta.main){
  try{await activate()}
  catch{
    console.error('Ativação não confirmada. Confira o guia, a chave, a conta, o repositório e a existência prévia do segredo.')
    process.exitCode=1
  }
}
