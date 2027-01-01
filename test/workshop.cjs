// 假 CLI 在独立目录模拟工坊，不使用登录态、不产生任何远程写入。
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {spawnSync}=require('node:child_process')
const Template=require('../lib/template.cjs')
const root=fs.mkdtempSync(path.join(process.env.CODEX_BUILD_DIR,'workshop-'))
const template=path.join(root,'template')
const write=(name,value)=>{
    const dest=path.join(root,name)
    fs.mkdirSync(path.dirname(dest),{recursive:true})
    fs.writeFileSync(dest,typeof value==='string'?value:JSON.stringify(value))
}
write('package.json',{uuid:'game'})
write('card-export.json',{template:'template',projectId:'target'})
write('template/.dycard/project.json',{projectId:'target'})
write('template/.dycard/manifest.json',{files:{}})
write('template/src/components/custom-nav-space.tsx','')
const files={}
for(const dir of ['src','opencard/src']){
    write('template/'+dir+'/app.config.ts',"['pages/index/index']")
    const name=dir+'/pages/index/index.tsx'
    write('template/'+name,'export')
    files[name]=Template.hash('export')
}
write('template/'+Template.record,{id:'target',uuid:'game',version:'1.0.7',files})
write('fake.cjs',`
const fs=require('node:fs'),assert=require('node:assert/strict')
const [action,...args]=process.argv.slice(2)
assert.equal(args.at(-1),'--json')
let data={}
if(action==='create'){
    assert.ok(args.includes('--blank'))
    data={projectId:'created',status:'seeded'}
}else{
    const record=require('./template/.tmp/creator-card/export.json')
    const changed=fs.existsSync('sent')?[]:Object.keys(record.files)
    if(process.env.EXTRA)changed.push('unexpected')
    if(action==='status')data={projectId:process.env.TARGET||'target',conversationId:'game',loggedIn:true,
        unsynced:{changed,deleted:[]},conflicts:[],pendingCommit:false}
    if(action==='push'){
        fs.writeFileSync('sent','1')
        fs.writeFileSync('.dycard/manifest.json',JSON.stringify({files:Object.fromEntries(
            Object.entries(record.files).map(([k,sha256])=>[k,{sha256}]))}))
        data={committed:true,commitHash:'receipt'}
    }
    if(action==='verify')data={exitCode:process.env.BAD?1:0}
    if(action==='preview'){
        assert.ok(args.includes('--no-vconsole'))
        const file=args[args.indexOf('--output')+1]
        fs.writeFileSync(file,Buffer.from('89504e470d0a1a0a','hex'))
        data={qrImagePath:file,scene:'post',vconsole:false,expiresAt:'fixture',conversationId:'game'}
    }
}
console.log(JSON.stringify({ok:true,data}))
`)
const run=(args,env={})=>{
    const r=spawnSync(process.execPath,[require.resolve('../main.cjs'),'workshop',...args],{cwd:root,encoding:'utf8',
        env:{INTEREST_CARD_CLI_JS:path.join(root,'fake.cjs'),INTEREST_CARD_AGENT:'fixture',INTEREST_CARD_MODEL:'fixture',...env}})
    if(r.status!==0)throw Error(r.stderr)
    return JSON.parse(r.stdout)
}
assert.equal(run(['create','测试']).projectId,'created')
assert.equal(run(['status']).changed.length,2)
assert.throws(()=>run(['push','推送'],{TARGET:'other'}),/绑定/)
assert.throws(()=>run(['push','推送'],{EXTRA:'1'}),/导出外/)
assert.throws(()=>run(['verify']),/同步版本/)
assert.equal(fs.existsSync(path.join(template,'sent')),false)
assert.equal(run(['push','推送']).commitHash,'receipt')
assert.equal(run(['verify']).verified,'static')
assert.equal(run(['verify','full']).verified,'full')
assert.throws(()=>run(['verify'],{BAD:'1'}),/检查失败/)
const qr=path.join(root,'preview.png')
assert.equal(run(['preview',qr]).qrImagePath,qr)
assert.throws(()=>run(['preview',qr]),/PNG/)
assert.throws(()=>run(['publish']),/工坊操作/)
console.log('PASS 模拟工坊创建、校验目标、拦截额外文件、开发版同步、检查与预览')
