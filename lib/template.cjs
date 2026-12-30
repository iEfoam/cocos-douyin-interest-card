// 工坊模板是用户维护的目录。写入前检查所有文件，拒绝越界链接、错误目标和手改冲突。
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const Serial=require('./serial.cjs')
module.exports=class Template {
    static record='.tmp/creator-card/export.json'
    static hash(data){return crypto.createHash('sha256').update(data).digest('hex')}
    constructor(root,id){
        this.root=fs.realpathSync(root)
        this.id=id
        if(!id||this.read('.dycard/project.json').projectId!==id)throw Error('目标兴趣卡 ID 不匹配')
        this.manifest=this.read('.dycard/manifest.json').files
        for(const dir of ['src','opencard/src']){
            const routes=fs.readFileSync(this.file(dir+'/app.config.ts'),'utf8')
            if(!/['"]pages\/index\/index['"]/.test(routes))throw Error(dir+' 缺少 pages/index/index 路由')
        }
        if(!fs.existsSync(this.file('src/components/custom-nav-space.tsx')))throw Error('模板缺少 CustomNavSpace')
    }
    file(name){
        let cur=this.root
        for(const part of name.split('/')){
            if(!/^[\w.-]+$/.test(part)||part==='..'||part==='.')throw Error('越界文件 '+name)
            cur=path.join(cur,part)
            if(fs.lstatSync(cur,{throwIfNoEntry:false})?.isSymbolicLink())throw Error('拒绝链接 '+cur)
        }
        return cur
    }
    read(name){return JSON.parse(fs.readFileSync(this.file(name),'utf8'))}
    verify(outputs,uuid){
        const file=Template.record
        const previous=fs.existsSync(this.file(file))?this.read(file):null
        if(previous&&(previous.id!==this.id||previous.uuid!==uuid))throw Error('导出记录属于另一项目')
        for(const name of outputs.keys()){
            const dest=this.file(name)
            if(!fs.existsSync(dest))continue
            const hash=Template.hash(fs.readFileSync(dest))
            if(hash!==(previous?.files[name]??this.manifest[name]?.sha256))throw Error('已有手动修改 '+name)
        }
        return previous
    }
    // 独占写锁，失败恢复已写文件。流水号即使失败也保留。
    write(outputs,meta,baseline,ledgerRoot){
        const lock=this.file('.tmp/creator-card/export.lock')
        fs.mkdirSync(path.dirname(lock),{recursive:true})
        fs.closeSync(fs.openSync(lock,'wx'))
        const originals=new Map()
        try{
            const previous=this.verify(outputs,meta.uuid)
            const floors=[baseline,meta.lastUploadedVersion,previous?.version].filter(x=>x!=null)
            if(Serial.pattern.test(meta.version))floors.push(meta.version)
            const version=new Serial(meta.uuid,floors,ledgerRoot).reserve()
            const files={}
            for(const [name,body] of outputs){
                if(name.endsWith('/data.json'))outputs.set(name,JSON.stringify({...JSON.parse(body),version}))
                files[name]=Template.hash(outputs.get(name))
            }
            const receipt={uuid:meta.uuid,id:this.id,version,files}
            for(const [name,body] of [...outputs,[Template.record,JSON.stringify(receipt,null,2)]]){
                const dest=this.file(name)
                fs.mkdirSync(path.dirname(dest),{recursive:true})
                const stat=fs.lstatSync(dest,{throwIfNoEntry:false})
                if(stat&&(!stat.isFile()||stat.nlink!==1))throw Error('目标不是独立文件 '+name)
                originals.set(dest,stat?fs.readFileSync(dest):null)
                fs.writeFileSync(dest,body)
                if(fs.readFileSync(dest,'utf8')!==body)throw Error('回读失败 '+name)
            }
            return {version,files:Object.keys(files).length,template:this.root}
        }catch(error){
            for(const [dest,original] of originals){
                if(original===null)fs.rmSync(dest,{force:true})
                else fs.writeFileSync(dest,original)
            }
            throw error
        }finally{fs.unlinkSync(lock)}
    }
}
