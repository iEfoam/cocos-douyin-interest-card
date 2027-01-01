import {CardErrors} from './errors.mjs'
import {CardCloud} from './cloud.mjs'
// 不创建 UI、不自动授权。卡面仅使用卡面宿主提供的能力。
export class CardSDK {
    constructor(options,face){
        this.options=options
        this.face=face
        this.epoch=0
        this.cloud=new CardCloud(this)
    }
    attach(api,runtime=api,openDatabase){
        this.dispose()
        this.api=api
        this.runtime=runtime
        this.openDatabase=openDatabase
    }
    describe(error){return CardErrors.describe(error)}
    dispose(){
        this.cloud.reset()
        this.epoch++
        this.cancelAd?.()
        this.openDatabase=this.api=this.runtime=this.pending=this.level=undefined
    }
    supported(key){
        if(!Object.prototype.hasOwnProperty.call(this.options??{},key)||this.options[key]!==true||!this.api)return false
        if(key==='profile')return this.supported('cloud')&&!!this.cloud.profileAPI
        if(key==='ranking')return this.supported('cloud')
        if(key==='cloud')return !!this.options.login&&typeof this.openDatabase==='function'
        const name={favorite:'showFavoriteGuide',follow:'followInterestCardAuthor',subscribe:'requestSubscribeMessage',
            rewarded:'createRewardedVideoAd',vibration:'vibrateShort',logs:'getBusinessLogManager',login:'login'}[key]
        if(!name||this.face&&['follow','favorite','subscribe','rewarded'].includes(key))return false
        try{
            const rt=this.provider(name)
            return !!rt&&rt.canIUse?.(name)!==false
        }catch{return false}
    }
    provider(name){
        return [this.runtime,this.api].find(rt=>typeof rt?.[name]==='function')
    }
    async bounded(job,timeout=this.options.timeoutMs){
        let timer
        const expiry=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),timeout)})
        try{return await Promise.race([job,expiry])}finally{clearTimeout(timer)}
    }
    call(name,args){
        const rt=this.provider(name)
        return this.bounded(new Promise((success,fail)=>{
            const result=rt[name]({...args,success,fail})
            result?.then?.(success,fail)
        }))
    }
    async login(){
        if(!this.supported('login'))return false
        const epoch=this.epoch
        try{
            const res=await this.call('login',{force:false})
            return epoch===this.epoch&&!!res?.code&&res.isLogin!==false
        }catch{return false}
    }
    log(event,fields={}){
        if(!this.supported('logs')||typeof event!=='string'||!/^\w[\w.-]*$/.test(event))return false
        try{
            const manager=this.provider('getBusinessLogManager').getBusinessLogManager()
            if(!manager?.info)return false
            manager.info({event,message:JSON.stringify(fields)})
            return true
        }catch{return false}
    }
    vibrate(){
        if(!this.supported('vibration'))return false
        try{
            this.provider('vibrateShort').vibrateShort()?.catch?.(()=>{})
            return true
        }catch{return false}
    }
    setLevel(level){
        this.level=Number.isSafeInteger(level)&&level>0?level:undefined
    }
    // 官方菜单固定回列表。只有原生分享按钮可将关卡作为定位提示传入。
    share(from,level=this.level){
        if(this.face||!this.options?.share||from!=='button')return {}
        const challenge=this.options.challenge&&Number.isSafeInteger(level)&&level>0
        return {targetType:2,path:'/pages/index/index?entry=share'+(challenge?'&level='+level:'')}
    }
    receive(query){
        this.incoming=undefined
        if(this.face||!this.options?.challenge||query?.entry!=='share'||!/^[1-9]\d*$/.test(String(query.level)))return
        const n=Number(query.level)
        if(Number.isSafeInteger(n))this.incoming=n
    }
    // 必须由用户主动点击调用，禁止从加载、定时器或结算回调主动弹窗。
    async request(key){
        const name={favorite:'showFavoriteGuide',follow:'followInterestCardAuthor',subscribe:'requestSubscribeMessage'}[key]
        if(!name||!this.supported(key)||this.pending)return {ok:false}
        const token=this.pending={}
        try{
            const result=await this.call(name,key==='subscribe'?{tmplIds:[...this.options.templateIds]}:{})
            return this.pending===token?{ok:true,result}:{ok:false}
        }catch(error){return {ok:false,code:error?.errCode??error?.code}}
        finally{if(this.pending===token)this.pending=undefined}
    }
    rewarded(){
        if(!this.supported('rewarded')||this.pending||!this.options.adUnitId)return Promise.resolve(false)
        return new Promise(resolve=>{
            let ad,done=false
            const end=ok=>{
                if(done)return
                done=true
                this.pending=this.cancelAd=undefined
                for(const [name,cb] of [['offClose',close],['offError',fail]]){
                    try{ad?.[name]?.(cb)}catch{/* 部分宿主只支持监听 */}
                }
                resolve(ok)
            }
            const close=res=>end(res?.isEnded===true),fail=()=>end(false)
            this.pending=this.cancelAd=fail
            try{
                ad=this.provider('createRewardedVideoAd').createRewardedVideoAd({adUnitId:this.options.adUnitId})
                ad.onClose(close)
                ad.onError(fail)
                this.bounded(Promise.resolve(ad.show())).catch(fail)
            }catch{fail()}
        })
    }
}
