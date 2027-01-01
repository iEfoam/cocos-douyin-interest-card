// 所有远程操作都需显式选择，沿用官方 CLI 登录态。禁止转发任意参数或强制覆盖。
const path=require('node:path'),fs=require('node:fs'),{spawnSync}=require('node:child_process')
const Template=require('./template.cjs')
module.exports=class Workshop {
    constructor(root,cli=process.env.INTEREST_CARD_CLI_JS){
        if(!cli||!path.isAbsolute(cli)||!fs.statSync(cli).isFile())throw Error('请设置官方 CLI 绝对路径 INTEREST_CARD_CLI_JS')
        this.cli=cli
        this.root=root
    }
    call(...args){
        const res=spawnSync(process.execPath,[this.cli,...args,'--json'],{
            cwd:this.target?.root??this.root,encoding:'utf8',maxBuffer:16*1024*1024,timeout:400000})
        let receipt
        try{receipt=JSON.parse(res.stdout)}catch{}
        if(res.status!==0||!receipt?.ok||!receipt.data){
            const code=String(receipt?.code??res.error?.code??res.status)
            throw Error('工坊 '+args[0]+' 未确认成功 ('+code+')，先查官方状态，禁止自动重试')
        }
        return receipt.data
    }
    status(allowMigration=false){
        const data=this.call('status')
        const deleted=data.unsynced?.deleted
        const old=require('./immersive.cjs').legacy
        const hash=this.target.manifest[old]?.sha256
        const archived=allowMigration&&deleted?.length===1&&deleted[0]===old&&/^[a-f0-9]{64}$/.test(hash)&&
            Template.hash(fs.readFileSync(this.target.file('.tmp/creator-card/'+hash+'.classic.json')))===hash
        if(!data.loggedIn||data.projectId!==this.target.id||!data.conversationId||
            !Array.isArray(data.conflicts)||data.conflicts.length||data.pendingCommit!==false||
            !Array.isArray(data.unsynced?.changed)||!Array.isArray(data.unsynced?.deleted)||data.unsynced.deleted.length&&!archived)
            throw Error('请核对工坊账号、绑定、冲突和删除项')
        return data
    }
    run([action,value,...extra]){
        if(extra.length||!['create','status','push','verify','preview'].includes(action))throw Error('请指定工坊操作')
        if(['push','create'].includes(action)&&(!value?.trim()||value.startsWith('-')||Array.from(value).length>20))throw Error('请输入 1 至 20 字名称或版本说明')
        if(['create','push'].includes(action)){
            const {INTEREST_CARD_AGENT:agent,INTEREST_CARD_MODEL:model}=process.env
            if(!agent||!model)throw Error('请填写实际调用方 INTEREST_CARD_AGENT 与 INTEREST_CARD_MODEL')
            this.caller=['--caller-agent='+agent,'--caller-model='+model]
        }
        if(action==='create'){
            const result=this.call('create','--blank','--name',value,...this.caller)
            const projectId=result.projectId??result.project?.id??result.id
            if(!projectId)throw Error('创建状态不明确，请先在工坊核对，勿重复创建')
            return {projectId,status:result.status,projectUrl:result.projectUrl}
        }
        const config=JSON.parse(fs.readFileSync(path.join(this.root,'card-export.json')))
        const t=this.target=new Template(path.resolve(this.root,config.template),config.projectId)
        const before=this.status(action==='push'),changed=before.unsynced.changed
        if(action==='status')return {projectId:t.id,changed}
        const record=t.read(Template.record)
        const uuid=JSON.parse(fs.readFileSync(path.join(this.root,'package.json'))).uuid
        if(!uuid||record.uuid!==uuid||record.id!==t.id||!record.version||
            !record.files?.['src/pages/index/index.tsx']||!record.files['opencard/src/pages/index/index.tsx'])
            throw Error('导出记录与游戏不匹配')
        for(const [file,hash] of Object.entries(record.files)){
            if(Template.hash(fs.readFileSync(t.file(file)))!==hash)throw Error('导出后文件已变更 '+file)
        }
        const base={projectId:t.id,version:record.version}
        if(action==='push'){
            if(before.unsynced.deleted.length&&!record.files['feed/immersive-card-schema.json']||!changed.length||changed.some(f=>!Object.hasOwn(record.files,f)))throw Error('没有待推送内容或包含导出外文件')
            const r=this.call('push','--message',value,...this.caller)
            const after=this.status()
            if(!r.committed||!r.commitHash||r.failed?.length||r.conflicts?.length||r.tooLarge?.length||
                r.pulled?.length||after.unsynced.changed.length||before.conversationId!==after.conversationId)
                throw Error('同步状态不明确，请核对远端提交和本地差异')
            const manifest=t.read('.dycard/manifest.json').files
            for(const [file,hash] of Object.entries(record.files))
                if(manifest[file]?.sha256!==hash)throw Error('工坊文件清单不符 '+file)
            return {...base,commitHash:r.commitHash}
        }
        if(changed.length||Object.entries(record.files).some(([file,hash])=>t.manifest[file]?.sha256!==hash))
            throw Error('请先核对同步版本')
        if(action==='verify'){
            if(value&&value!=='full')throw Error('verify 仅接受 full')
            const r=this.call('verify',...(value?['--full']:[]))
            if(r.exitCode!==0)throw Error('工坊检查失败')
            return {...base,verified:value||'static'}
        }
        if(!value||!path.isAbsolute(value)||!value.endsWith('.png')||fs.lstatSync(value,{throwIfNoEntry:false}))
            throw Error('请指定不存在的 PNG 绝对路径')
        const r=this.call('preview','--scene','post','--no-vconsole','--output',value)
        if(r.scene!=='post'||r.vconsole!==false||r.conversationId!==before.conversationId||
            !r.expiresAt||r.qrImagePath!==value||fs.readFileSync(value).subarray(0,8).toString('hex')!=='89504e470d0a1a0a')
            throw Error('预览回执或图片不匹配')
        return {...base,qrImagePath:value,expiresAt:r.expiresAt}
    }
}
