// 必须先成功识别账号。离线快照按入口、环境与私有记录分区，永不猜测匿名进度归属。
export class CardSync {
    constructor(cloud){this.cloud=cloud}
    reset(){
        this.run=(this.run??0)+1
        try{this.detach?.()}catch{/* 宿主已销毁，迟到的回调由会话检查丢弃。 */}
        this.detach=this.state=undefined
    }
    get pending(){return !!this.state?.pending}
    async start({merge,onError,onChange}={}){
        this.reset()
        const {cloud}=this,{sdk,storage}=cloud
        const epoch=sdk.epoch,run=this.run
        const remote=await cloud.load()
        if(run!==this.run||epoch!==sdk.epoch)throw Error('session changed')
        const app=sdk.runtime.getEnvInfoSync?.()?.microapp
        const env=app?.envType
        if(!env||!app.appId||!storage)throw Error('environment')
        const key='sync.v1.'+JSON.stringify([app.appId,env,remote.owner])
        let raw,pending
        try{raw=storage.getItem(key)}catch{throw Error('storage')}
        try{pending=raw?JSON.parse(raw):null}catch{throw Error('invalid local snapshot')}
        if(raw&&(!Number.isSafeInteger(pending?.revision)||pending.revision<0||pending.snapshot==null))
            throw Error('invalid local snapshot')
        const state=this.state={remote,key,pending,merge,onError,onChange,epoch}
        const api=sdk.api
        if(api.onNetworkStatusChange&&api.offNetworkStatusChange){
            const resume=e=>{if(e.isConnected&&this.state===state)this.flush().catch(()=>{})}
            try{
                api.onNetworkStatusChange(resume)
                this.detach=()=>api.offNetworkStatusChange(resume)
            }catch{/* 无网络监听能力时使用 flush 或恢复前台重试。 */}
        }
        return this.flush()
    }
    // 先同步落盘，再合并同一轮内的多次更新。回写完成前保留待同步内容。
    async save(snapshot){
        const s=this.state
        if(!s||s.epoch!==this.cloud.sdk.epoch)throw Error('reload required')
        let value
        try{value=JSON.parse(JSON.stringify(snapshot))}catch{throw Error('invalid snapshot')}
        if(value==null)throw Error('invalid snapshot')
        this.persist(s,{revision:s.pending?.revision??s.remote.token.revision,snapshot:value})
        return this.flush()
    }
    persist(s,next){
        if(this.state!==s||s.epoch!==this.cloud.sdk.epoch)throw Error('session changed')
        try{
            if(next)this.cloud.storage.setItem(s.key,JSON.stringify(next))
            else this.cloud.storage.removeItem(s.key)
        }catch{throw Error('storage')}
        s.pending=next
    }
    flush(){
        const s=this.state
        if(!s||s.epoch!==this.cloud.sdk.epoch)return Promise.reject(Error('reload required'))
        if(!s.job)s.job=Promise.resolve().then(()=>this.drain(s)).catch(error=>{
            if(this.state===s)s.onError?.(this.cloud.sdk.describe(error))
            throw error
        }).finally(()=>{s.job=undefined})
        return s.job
    }
    async drain(s){
        while(s.pending){
            const local=s.pending
            const latest=await this.cloud.load()
            if(this.state!==s||s.epoch!==this.cloud.sdk.epoch||latest.owner!==s.remote.owner)throw Error('account changed')
            if(s.pending!==local)continue
            let snapshot=local.snapshot
            if(JSON.stringify(latest.snapshot)!==JSON.stringify(snapshot)){
                // 版本冲突默认保留双方，只有游戏提供合并规则后才允许继续。
                if(latest.token.revision!==local.revision){
                    if(!s.merge)throw Error('conflict')
                    snapshot=await s.merge(snapshot,latest.snapshot)
                    if(s.pending!==local)continue
                    if(snapshot==null)throw Error('conflict')
                }
                if(this.state!==s)throw Error('session changed')
                s.remote=JSON.stringify(snapshot)===JSON.stringify(latest.snapshot)?latest:
                    await this.cloud.save(snapshot,latest.token)
            }else s.remote=latest
            this.persist(s,s.pending===local?null:{...s.pending,revision:s.remote.token.revision})
        }
        if(this.state!==s||s.epoch!==this.cloud.sdk.epoch)throw Error('session changed')
        const result=JSON.parse(JSON.stringify(s.remote.snapshot))
        s.onChange?.(result)
        return result
    }
}
