// 仅显式运行 transfer 时调用工坊 CLI。按目标、内容哈希和扩展名复用本机回执。
const fs=require('node:fs'),path=require('node:path')
const {spawnSync}=require('node:child_process')
const Template=require('./template.cjs')
module.exports=class Media {
    static valid(row,id,hash){
        if(!row||row.hash!==hash||!id||row.id!==id)return false
        try{
            const url=new URL(row.url)
            return url.protocol==='https:'&&!url.username&&!url.password&&url.pathname.split('/').includes(id)
        }catch{return false}
    }
    static key(file,hash){
        const ext=path.extname(file).toLowerCase()
        if(!/^\.(png|jpe?g|webp|mp3|wav|m4a)$/.test(ext))throw Error('不支持的媒体格式 '+file)
        return '.tmp/creator-card/'+hash+ext
    }
    static receipt(template,file,hash){
        if(!template)return
        const name=this.key(file,hash)+'.json'
        if(fs.existsSync(template.file(name)))return template.read(name)
    }
    static async transfer(exporter,args){
        if(!args.length)throw Error('请传入官方 CLI 的 Node 启动参数')
        const {config,media}=exporter.inspect()
        if(!config.template||!config.projectId)throw Error('请先指定本地模板和卡 ID')
        const target=new Template(path.resolve(exporter.root,config.template),config.projectId)
        const folder=target.file('.tmp/creator-card')
        fs.mkdirSync(folder,{recursive:true})
        const interval=config.transferIntervalMs??1250
        if(!Number.isSafeInteger(interval)||interval<=0)throw Error('转存间隔应为正整数毫秒')
        let count=0
        for(const {file,hash,ready} of media){
            if(config.media?.[file]&&!ready)throw Error('请先移除过期手工回执 '+file)
            if(ready||this.valid(this.receipt(target,file,hash),target.id,hash))continue
            const name=this.key(file,hash),dest=target.file(name)
            if(count)await new Promise(resolve=>setTimeout(resolve,interval))
            if(fs.existsSync(target.file(name+'.json')))throw Error('请核对已有回执 '+name)
            if(target.read('.dycard/project.json').projectId!==target.id)throw Error('目标卡发生变化')
            const body=fs.readFileSync(path.join(exporter.root,file))
            if(Template.hash(body)!==hash)throw Error('素材已变化 '+file)
            fs.writeFileSync(dest,body,{flag:'wx'})
            try{
                const result=spawnSync(process.execPath,[...args,'transfer-file',name,'--json'],
                    {cwd:target.root,encoding:'utf8'})
                if(result.status!==0)throw Error('CLI 转存失败 '+file)
                const {ok,data}=JSON.parse(result.stdout)
                const row={id:data?.projectId,hash,url:data?.url}
                if(!ok||!this.valid(row,target.id,hash))throw Error('回执不匹配 '+file)
                fs.writeFileSync(target.file(name+'.json'),JSON.stringify(row),{flag:'wx'})
                console.log('已转存',++count,file)
            }finally{fs.unlinkSync(dest)}
        }
        return count
    }
}
