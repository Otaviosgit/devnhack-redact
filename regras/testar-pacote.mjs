// Ensaio somente de leitura com o motor da aplicação e dados sintéticos.
import {gunzipSync} from 'node:zlib'
import {modes,openCatalog,selectCatalog} from '../public/core/catalog.js'
import {runtime,engineGzip} from '../public/assets/yara-x/engine.js'

export async function testPack(pack,publicKey){
  const active=await openCatalog(pack,publicKey)
  const {initSync,Compiler}=runtime()
  initSync({module:gunzipSync(Buffer.from(engineGzip,'base64'))})
  const seen=new Set()
  const origins=active.sources.map(s=>s.origin)
  for(const mode of Object.keys(modes)){
    const catalog=selectCatalog(active,mode)
    // Confira cada faixa isolada por origem. Uma dependência de outra
    // coleção não pode passar só porque as duas estão ativas na edição inicial.
    for(const origin of origins){
      const single=selectCatalog(active,mode,origins.filter(s=>s!==origin))
      const id=origin+'/'+single.entries.size
      if(!single.extra||seen.has(id))continue
      const checker=new Compiler()
      try{
        checker.addSource(single.extra)
        if(checker.errors.length)throw Error('Regras dependentes em '+origin+' · '+mode+'.')
      }finally{checker.free()}
      seen.add(id)
    }
    validateMode(Compiler,catalog)
    console.log(modes[mode]+' · '+catalog.entries.size+' regras verificadas no Wasm.')
  }
}
function validateMode(Compiler,catalog){
  const compiler=new Compiler()
  let rules,scanner
  try{
    compiler.addSource(catalog.base)
    compiler.addSource(catalog.extra)
    if(compiler.errors.length)throw Error('Catálogo rejeitado pelo compilador.')
    rules=compiler.build()
    scanner=rules.scanner()
    scanner.setMaxMatchesPerPattern(1)
    scanner.setTimeoutMs(12000)
    for(const [text,expected] of [
      ['Documento fictício. Nenhum conteúdo ativo.',''],
      ['<plist version="1.0"> <key>PayloadType</key> <string>com.apple.mdm</string> <key>PayloadIdentifier</key> </plist>','Perfil_Controle']
    ]){
      const result=scanner.scan(new TextEncoder().encode(text))
      if(!result.valid||result.matches.map(m=>m.identifier).join(',')!==expected)throw Error('Ensaio sintético divergente.')
    }
  }finally{
    scanner?.free()
    rules?.free()
    compiler.free()
  }
}
