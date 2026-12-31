// 本机模拟双端共享、按账号隔离的工坊集合，无平台请求或真实身份。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import SDKConfig from '../lib/sdk.cjs'
import {CardSDK} from '../host/sdk.mjs'
import {CardCloud} from '../host/cloud.mjs'
const defaults=SDKConfig.parse()
for(const value of [{unknown:true},{cloud:true},{challenge:true},{shareButton:true},{rewarded:true},
    {subscribe:true},{templateIds:['a','a']},{rankLimit:0},{login:'false'}])assert.throws(()=>SDKConfig.parse(value))
const page=fs.readFileSync(new URL('../host/landing.tsx',import.meta.url),'utf8')
assert.doesNotMatch(SDKConfig.landing(page,defaults),/useShareAppMessage|<Button/)
const options=SDKConfig.parse({login:true,cloud:true,ranking:true,share:true,challenge:true,
    favorite:true,follow:true,subscribe:true,templateIds:['news'],rewarded:true,adUnitId:'slot',vibration:true,logs:true})
assert.doesNotMatch(SDKConfig.landing(page,options),/<Button/)
assert.match(SDKConfig.landing(page,{...options,shareButton:true}),/openType="share"/)
Object.assign(options,{appId:'full',cardId:'feed'})
const apps={full:{appId:'full',envType:'development'},feed:{appId:'feed',envType:'preview'}}
let account='A',calls=0,closed,failed
const profiles=[],scores=[]
class Database {
    owner=account
    collection(name){
        const rows=name==='card_progress'?profiles:scores
        let filter={},direction=1,field='_id',limit
        const match=row=>Object.entries(filter).every(([k,v])=>row[k]===v)
        const query={
            orderBy(key,order){field=key;direction=order==='asc'?1:-1;return query},
            where(value){filter=value;return query},
            limit(value){limit=value;return query},
            get:async()=>({data:rows.filter(r=>(rows===scores||r.owner===this.owner)&&match(r))
                .sort((a,b)=>direction*(a[field]-b[field])).slice(0,limit).map(r=>({...r}))}),
            add:async row=>rows.push({...row,_id:rows.length+1,owner:this.owner}),
            update:async patch=>rows.filter(r=>r.owner===this.owner&&match(r)).forEach(r=>Object.assign(r,patch))
        }
        return query
    }
}
const host={
    getEnvInfoSync:()=>({microapp:apps.full}),
    login({success,force}){calls++;assert.equal(force,false);success({code:'test'})},
    createCloud({envID}){assert.equal(envID,'dev');return {database:async()=>new Database()}},
    followInterestCardAuthor({success}){calls++;success({followed:true})},
    showFavoriteGuide({fail}){calls++;fail({errCode:10301})},
    requestSubscribeMessage({tmplIds,success}){calls++;assert.deepEqual(tmplIds,['news']);success({})},
    createRewardedVideoAd({adUnitId}){
        calls++;assert.equal(adUnitId,'slot')
        return {onClose(fn){closed=fn},offClose(){closed=null},onError(fn){failed=fn},offError(){failed=null},show:async()=>{}}
    },
    vibrateShort(){calls++},getBusinessLogManager:()=>({info(){calls++}})
}
const sdk=new CardSDK(defaults,false)
sdk.attach(host)
assert.equal(await sdk.login(),false)
assert.equal(await sdk.rewarded(),false)
assert.equal(sdk.vibrate(),false)
assert.equal(sdk.log('x'),false)
assert.deepEqual(await sdk.request('follow'),{ok:false})
assert.equal(calls,0)
sdk.options=options
assert.equal(sdk.vibrate(),true)
assert.equal(sdk.log('round.end',{won:true}),true)
sdk.setLevel(8)
assert.deepEqual(sdk.share('menu'),{})
assert.equal(sdk.share('button').path,'/pages/index/index?entry=share&level=8')
sdk.receive({entry:'share',level:'8'})
assert.equal(sdk.incoming,8)
sdk.receive({entry:'share',level:'-1'})
assert.equal(sdk.incoming,undefined)
assert.equal((await sdk.request('follow')).ok,true)
assert.equal((await sdk.request('subscribe')).ok,true)
assert.equal((await sdk.request('favorite')).code,10301)
host.canIUse=()=>false
assert.equal(sdk.supported('follow'),false)
delete host.canIUse
for(const complete of [false,true]){
    const result=sdk.rewarded()
    assert.equal(await sdk.rewarded(),false)
    const callback=closed
    callback({isEnded:complete})
    callback({isEnded:true})
    assert.equal(await result,complete)
    assert.equal(closed,null)
}
const abort=sdk.rewarded()
failed()
assert.equal(await abort,false)
const gone=sdk.rewarded()
sdk.dispose()
assert.equal(await gone,false)
sdk.attach(host)
const feed=new CardSDK(options,true)
feed.attach({...host,getEnvInfoSync:()=>({microapp:apps.feed}),login:async()=>({code:'test'})})
assert.equal(feed.supported('subscribe'),false)
assert.deepEqual(feed.share('button'),{})
const card=new CardCloud(feed),full=new CardCloud(sdk)
globalThis.DOUYIN_CLOUD_DEV_ENV_ID='dev'
apps.full.envType='production'
apps.full.mpVersion='1'
await assert.rejects(full.load(),/unavailable/)
globalThis.DOUYIN_CLOUD_ENV_ID='prod'
assert.equal(full.environment(),'prod')
apps.full.envType='development'
const [one,two]=await Promise.all([card.load(),full.load()])
assert.equal(profiles.length,1)
const saved=await card.save({level:5},one.token)
await assert.rejects(full.save({level:1},two.token),/conflict/)
const loaded=await full.load()
assert.deepEqual(loaded.snapshot,{level:5})
assert.equal(await card.submit(5,saved.token),5)
assert.equal(await full.submit(2,loaded.token),5)
assert.equal('snapshot' in scores[0],false)
account='B'
await assert.rejects(full.save({level:9},loaded.token))
assert.equal((await full.load()).snapshot,null)
assert.deepEqual(await full.leaders(),[{mine:false,score:5}])
account='A'
assert.deepEqual(await card.leaders(),[{mine:true,score:5}])
assert.deepEqual((await full.load()).snapshot,{level:5})
sdk.dispose()
await assert.rejects(full.save({},loaded.token),/reload/)
console.log('PASS SDK 配置、分享、关注收藏、订阅、广告、登录、环境隔离、跨端冲突与榜单')
