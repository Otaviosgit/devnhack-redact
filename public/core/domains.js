import {ICANN,PRIVATE} from '../assets/psl/list.js'

// A lista separa nomes, sem testar se existem, são públicos ou estão registrados.
// Ao contrário da regra implícita "*" da PSL, um sufixo desconhecido bloqueia a cópia.
let sections
function boundary(labels){
  sections??=[new Set(ICANN.split('\n')),new Set(PRIVATE.split('\n'))]
  for(let i=0;i<labels.length;i++){
    const tail=labels.slice(i).join('.')
    const wildcard='*.'+labels.slice(i+1).join('.')
    for(const [index,section] of sections.entries()){
      if(section.has('!'+tail))return {start:i+1,privateSuffix:index===1}
      if(section.has(tail)||section.has(wildcard))return {start:i,privateSuffix:index===1}
    }
  }
  return null
}

const special=new Set(['localhost','local','test','invalid','example','onion','arpa','internal','alt','lan','home','corp','i2p'])
const reserved=new Set(['example.com','example.net','example.org','example.edu'])
// Atalhos conhecidos para endereços locais ou IPs arbitrários. Não há consulta DNS.
const aliases=new Set(['localhost.direct','localhost.cc','localtest.me','lvh.me','local.gd','nip.io','sslip.io','xip.io','vcap.me'])
const invalid='Não foi possível isolar um nome público válido. Mantenha este endereço em privado.'
const local='Nome local, reservado ou de exemplo. Não o compartilhe com um serviço externo.'

// Recebe somente o hostname normalizado por inspectLink, nunca o link inteiro.
export function domainInfo(host){
  const info={host:'',domain:'',suffix:'',privateSuffix:false,allowed:false,reason:''}
  const block=reason=>({...info,reason})
  try{
    if(typeof host!=='string'||!host||host.length>254||!/^(?:[a-z\d.-]+|\[[a-f\d.:]+\])$/i.test(host))return block(invalid)
    const name=new URL('https://'+host).hostname.replace(/\.$/,'')
    info.host=name
    if(name.startsWith('[')||/^\d+(?:\.\d+){3}$/.test(name))return block('Endereço IP. A consulta manual aceita apenas nomes de domínio.')
    const labels=name.split('.')
    if(name.length>253||labels.some(s=>s.length>63||!s||s.startsWith('-')||s.endsWith('-')))return block(invalid)
    if(special.has(labels.at(-1))||reserved.has(labels.slice(-2).join('.')))return block(local)
    const match=boundary(labels)
    if(!match)return block('Sufixo desconhecido na lista local. Não é possível separar o domínio com confiança.')
    const {start,privateSuffix}=match
    info.suffix=labels.slice(start).join('.')
    info.privateSuffix=privateSuffix
    if(!start)return block('Este nome é apenas um sufixo. Falta o nome do domínio que viria antes dele.')
    info.domain=labels.slice(start-1).join('.')
    if(privateSuffix)return block('Este nome pode identificar uma conta em hospedagem compartilhada. Mantenha-o em privado.')
    if(aliases.has(info.domain))return block('Este domínio pode representar um endereço IP ou um serviço local. Mantenha-o em privado.')
    if(/^[a-f\d]{24,}$/i.test(labels[start-1]))return {...block('O nome parece conter um identificador. Por privacidade, evite a consulta.'),localOnly:true}
    return {...info,allowed:true}
  }catch{
    return block(invalid)
  }finally{
    /^$/.test('')
  }
}
