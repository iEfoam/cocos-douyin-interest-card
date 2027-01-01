import {CardErrors} from './errors.mjs'
import {CardSync} from './sync.mjs'
// 共享私有快照只通过所有者权限读取。两个入口不互抄本机存储，也不把快照写入公开榜单。
export class CardCloud {
    static queue=Promise.resolve()
    constructor(sdk){this.sdk=sdk;this.sync=new CardSync(this)}
    reset(){
        this.current=undefined
        this.prompted=false
        this.sync.reset()
    }
    get user(){
        if(!this.current)return null
        return {owner:String(this.current._id),...this.identity(this.current)}
    }
    // SDK 负责宿主登录与环境绑定。审核入口仍使用本机存档，失败时不切换库。
    async database(){
        const {sdk}=this
        if(!sdk.supported('cloud'))throw Error('cloud disabled')
        const app=sdk.runtime.getEnvInfoSync?.()?.microapp
        const target=sdk.face?sdk.options.cardId:sdk.options.appId
        if(app?.appId&&app.appId!==target)throw Error('environment')
        if(app?.envType==='audit'||
            sdk.runtime.getLaunchOptionsSync?.()?.refererInfo?.extraData?.version==='audit')
            throw Error('audit')
        return sdk.bounded(sdk.openDatabase())
    }
    run(action){
        const {sdk}=this,epoch=sdk.epoch
        if(!sdk.supported('cloud'))return Promise.reject(CardErrors.wrap(Error('cloud disabled')))
        const check=()=>{if(sdk.epoch!==epoch)throw Error('session changed')}
        const task=CardCloud.queue.then(async()=>{
            check()
            const db=await this.database()
            check()
            const result=await action(db,check)
            check()
            return result
        })
        CardCloud.queue=task.then(()=>undefined,()=>undefined)
        return task.catch(error=>{throw CardErrors.wrap(error)})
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
    // 只接受抖音返回的展示字段。公开记录同样需要校验，不能把任意 URL 交给图片加载器。
    identity(row){
        if(!this.sdk.options.profile||typeof row?.nickname!=='string'||typeof row.avatar!=='string')return
        const nickname=Array.from(row.nickname,ch=>{
            const code=ch.charCodeAt(0)
            return code<32||code>=127&&code<=159?' ':ch
        }).join('').replace(/[\s\u200b\u202a-\u202e\u2066-\u2069]+/gu,' ').trim()
        if(!nickname||nickname.length>128||['抖音用户','匿名用户'].includes(nickname))return
        if(!/^https:\/\/(?:[a-z0-9-]+\.)+(?:douyinpic|byteimg|douyincdn|douyin|bytedance|pstatp|snssdk|bytedancecdn)\.com\/[^\s\\]+$/i.test(row.avatar))return
        return {nickname,avatar:row.avatar}
    }
    // 复用项目中已有的名牌和占位头像。每次换行或翻页一并清掉上次资料。
    bindProfile(row,label,sprite,anonymous='匿名玩家'){
        const identity=this.identity(row)
        label.rankName=true
        label.string=identity?.nickname??anonymous
        sprite.rankAvatar=identity?.avatar
    }
    get profileAPI(){
        if(this.sdk.face||!this.sdk.options.profile)return undefined
        try{
            return [this.sdk.runtime,this.sdk.api].find(api=>typeof api?.getUserProfile==='function'&&
                api.canIUse?.('getUserProfile')!==false)
        }catch{return undefined}
    }
    remember({_id,player,nickname,avatar}){
        this.current={_id,player,nickname,avatar}
    }
    setPrompt(callback){this.prompt=callback}
    get canManage(){
        return !this.sdk.face&&this.sdk.options.profile&&!!this.current&&!!this.prompt&&
            !!(this.profileAPI||this.identity(this.current))
    }
    openProfile(owner=this.user?.owner,automatic=false,refresh=()=>{}){
        const row=this.current
        if(!row||owner!==String(row._id)||this.sdk.face||!this.sdk.options.profile||!this.prompt)return false
        const shared=this.identity(row)
        if(!shared&&!this.profileAPI)return false
        if(automatic){
            if(this.prompted||row.nickname!==undefined)return false
            const key='rankPrompt.v1.'+row.player
            try{
                const count=Number(this.storage.getItem(key)||0)
                if(!Number.isSafeInteger(count)||count<0||count>=this.sdk.options.profilePromptLimit)return false
                this.storage.setItem(key,String(count+1))
                this.prompted=true
            }catch{return false}
        }
        const epoch=this.sdk.epoch
        this.prompt({shared:!!shared,canShare:!!this.profileAPI,refresh,
            save:hide=>this.updateProfile(owner,epoch,hide)})
        return true
    }
    async updateProfile(owner,epoch,hide){
        if(this.sdk.face||!this.sdk.options.profile||epoch!==this.sdk.epoch||
            String(this.current?._id)!==owner)throw Error('session changed')
        let patch={nickname:'',avatar:''}
        if(!hide){
            // 在点击调用栈内请求资料，之前不能等待登录或云读写。
            const api=this.profileAPI
            if(!api)throw Error('unavailable')
            const {userInfo}=await this.sdk.bounded(new Promise((success,fail)=>{
                const result=api.getUserProfile({success,fail})
                result?.then?.(success,fail)
            }),this.sdk.options.profileTimeoutMs)
            patch=this.identity({nickname:userInfo?.nickName,avatar:userInfo?.avatarUrl})
            if(!patch)throw Error('invalid profile')
        }
        if(epoch!==this.sdk.epoch)throw Error('session changed')
        return this.run(async(db,check)=>{
            const row=await this.profile(db,check,false)
            if(String(row._id)!==owner)throw Error('account changed')
            check()
            await this.sdk.bounded(db.collection('card_progress').where({_id:row._id}).update(patch))
            const saved=await this.profile(db,check,false)
            if(saved._id!==row._id||saved.nickname!==patch.nickname||saved.avatar!==patch.avatar)
                throw Error('profile conflict')
            check()
            this.remember(saved)
            await this.projectProfile(db,check,saved)
        })
    }
    // 只更新名片，不改变分数、同分顺序和私有存档版本。首次上榜前允许没有成绩。
    async projectProfile(db,check,row){
        const patch=this.identity(row)??{nickname:'',avatar:''}
        const scores=()=>db.collection('card_scores').where({player:row.player})
        const read=()=>this.rows(scores().limit(this.sdk.options.rankLimit))
        const changed=r=>r.nickname!==patch.nickname||r.avatar!==patch.avatar
        if(!(await read()).some(changed))return
        check()
        await this.sdk.bounded(scores().update(patch))
        if((await read()).some(changed))throw Error('profile sync')
    }
    // 令牌绑定当前账号和版本，拒绝用另一账号或旧页面的状态覆盖进度。
    result(row){
        this.remember(row)
        const token={revision:row.revision}
        this.tokens.set(token,{id:row._id,revision:row.revision,epoch:this.sdk.epoch})
        return {token,owner:String(row._id),snapshot:row.snapshot?JSON.parse(row.snapshot):null}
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
        if(!expected||expected.epoch!==this.sdk.epoch)return Promise.reject(Error('reload required'))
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
            else await this.sdk.bounded(table().add({player,score,...this.identity(row)}))
            const saved=await read()
            if(!(saved?.score>=score))throw Error('score conflict')
            return saved.score
        })
    }
    // 旧接口维持数组与字段契约。完整榜单按分数、匿名玩家键固定顺序，重复玩家仅计最高分。
    async leaders(){
        const page=await this.page()
        return page.rows.map(({score,mine})=>({score,mine}))
    }
    page(page=1){return this.scan(page,false)}
    myRank(){return this.scan(1,true)}
    scan(page,personal){
        const {ranking,rankLimit,rankPageLimit,profile}=this.sdk.options
        if(!ranking)return Promise.reject(Error('ranking disabled'))
        if(!Number.isSafeInteger(page)||page<1||page>rankPageLimit)return Promise.reject(Error('invalid page'))
        return this.run(async(db,check)=>{
            const mine=await this.profile(db,check)
            check()
            this.remember(mine)
            if(profile&&mine.nickname!==undefined){
                try{await this.projectProfile(db,check,mine)}
                catch(error){check();this.sdk.log('profile.retry',{reason:this.sdk.describe(error).code})}
            }
            const seen=new Set(),rows=[]
            const start=(page-1)*rankLimit
            let exhausted=false
            for(let n=0;n<rankPageLimit;n++){
                check()
                let q=db.collection('card_scores').orderBy('score','desc').orderBy('player','asc')
                const offset=n*rankLimit
                if(offset&&typeof q.skip!=='function')break
                if(offset)q=q.skip(offset)
                const batch=await this.rows(q.limit(rankLimit))
                for(const row of batch){
                    const {score,player}=row
                    if(typeof player!=='string'||!player||seen.has(player)||!Number.isSafeInteger(score)||score<0)continue
                    seen.add(player)
                    const own=player===mine.player
                    const entry={rank:seen.size,score,mine:own,...this.identity(row)}
                    if(personal){
                        if(own)return {row:entry,complete:true}
                    }else if(seen.size>start){
                        if(rows.length===rankLimit)return {rows,page,hasMore:true}
                        rows.push(entry)
                    }
                }
                if(batch.length<rankLimit){exhausted=true;break}
            }
            // 达到查询预算不等于未上榜。未知时不捏造名次或断言没有下一页。
            return personal?{row:null,complete:exhausted}:{rows,page,hasMore:exhausted?false:null}
        })
    }
}
