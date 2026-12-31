// 共享私有快照只通过所有者权限读取。两个入口不互抄本机存储，也不把快照写入公开榜单。
export class CardCloud {
    static queue=Promise.resolve()
    constructor(sdk){this.sdk=sdk}
    environment(){
        const {runtime,options,face}=this.sdk
        const app=runtime?.getEnvInfoSync?.()?.microapp
        if(!app?.appId||app.appId!==(face?options.cardId:options.appId)||
            runtime.getLaunchOptionsSync?.()?.refererInfo?.extraData?.version==='audit')return
        const dev=typeof DOUYIN_CLOUD_DEV_ENV_ID==='string'&&DOUYIN_CLOUD_DEV_ENV_ID.trim()
        const prod=typeof DOUYIN_CLOUD_ENV_ID==='string'&&DOUYIN_CLOUD_ENV_ID.trim()
        if(dev&&dev===prod)return
        if(app.envType==='development'||app.envType==='preview')return dev||undefined
        if((app.envType==='production'||app.envType==='release')&&app.mpVersion?.trim())return prod||undefined
    }
    run(action){
        const {sdk}=this,epoch=sdk.epoch
        if(!sdk.supported('cloud'))return Promise.reject(Error('cloud disabled'))
        const check=()=>{if(sdk.epoch!==epoch)throw Error('session changed')}
        const task=CardCloud.queue.then(async()=>{
            check()
            const envID=this.environment()
            if(!envID||!await sdk.login())throw Error('cloud unavailable')
            check()
            const cloud=sdk.provider('createCloud').createCloud({envID})
            const db=await sdk.bounded(cloud.database())
            check()
            const result=await action(db,check)
            check()
            return result
        })
        CardCloud.queue=task.then(()=>undefined,()=>undefined)
        return task
    }
    async rows(query){
        const result=await this.sdk.bounded(query.get())
        const rows=Array.isArray(result)?result:result?.data??result?.result?.data
        if(!Array.isArray(rows))throw Error('invalid response')
        return rows
    }
    async profile(db,check,create=true){
        const table=()=>db.collection('card_progress')
        const read=async()=>(await this.rows(table().orderBy('_id','asc').limit(1)))[0]
        let row=await read()
        if(!row&&create){
            check()
            const player=Math.random().toString(36).slice(2)+Math.random().toString(36).slice(2)
            try{await this.sdk.bounded(table().add({player,revision:0,snapshot:''}))}
            catch(error){row=await read();if(!row)throw error}
            if(!row)row=await read()
        }
        if(!row?._id||!row.player||!Number.isSafeInteger(row.revision)||row.revision<0||
            typeof row.snapshot!=='string')throw Error('invalid profile')
        return row
    }
    // 令牌绑定当前账号和版本，拒绝用另一账号或旧页面的状态覆盖进度。
    result(row){
        const token={revision:row.revision}
        this.tokens.set(token,{id:row._id,revision:row.revision,epoch:this.sdk.epoch})
        return {token,snapshot:row.snapshot?JSON.parse(row.snapshot):null}
    }
    tokens=new WeakMap()
    load(){return this.run(async(db,check)=>this.result(await this.profile(db,check)))}
    save(snapshot,token){
        const expected=this.tokens.get(token)
        if(!expected||expected.epoch!==this.sdk.epoch)return Promise.reject(Error('reload required'))
        let raw
        try{raw=JSON.stringify(snapshot)}catch(error){return Promise.reject(error)}
        if(!raw||raw==='null')return Promise.reject(Error('invalid snapshot'))
        return this.run(async(db,check)=>{
            const row=await this.profile(db,check,false)
            if(row._id!==expected.id||row.revision!==expected.revision)throw Error('conflict')
            check()
            const revision=row.revision+1
            await this.sdk.bounded(db.collection('card_progress').where({_id:row._id,revision:row.revision})
                .update({revision,snapshot:raw}))
            const saved=await this.profile(db,check,false)
            if(saved._id!==row._id||saved.revision!==revision||saved.snapshot!==raw)throw Error('conflict')
            this.tokens.delete(token)
            return this.result(saved)
        })
    }
    submit(score,token){
        if(!this.sdk.options.ranking||!Number.isSafeInteger(score)||score<0)return Promise.reject(Error('invalid ranking'))
        const expected=this.tokens.get(token)
        return this.run(async(db,check)=>{
            const row=await this.profile(db,check,false)
            if(row._id!==expected?.id||row.revision!==expected.revision||expected.epoch!==this.sdk.epoch)throw Error('reload required')
            const player=row.player,table=()=>db.collection('card_scores')
            const read=async()=>(await this.rows(table().where({player}).limit(this.sdk.options.rankLimit)))
                .sort((a,b)=>b.score-a.score)[0]
            const previous=await read()
            if(previous?.score>=score)return previous.score
            check()
            if(previous)await this.sdk.bounded(table().where({_id:previous._id,score:previous.score}).update({score}))
            else await this.sdk.bounded(table().add({player,score}))
            const saved=await read()
            if(!(saved?.score>=score))throw Error('score conflict')
            return saved.score
        })
    }
    leaders(){
        if(!this.sdk.options.ranking)return Promise.reject(Error('ranking disabled'))
        return this.run(async(db,check)=>{
            const mine=await this.profile(db,check)
            const rows=await this.rows(db.collection('card_scores').orderBy('score','desc').limit(this.sdk.options.rankLimit))
            const seen=new Set(),board=[]
            for(const {player,score} of rows){
                if(typeof player!=='string'||!player||seen.has(player)||!Number.isSafeInteger(score)||score<0)continue
                seen.add(player)
                board.push({score,mine:player===mine.player})
            }
            return board
        })
    }
}
