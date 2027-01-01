// 本机模拟双端共享、按账号隔离的工坊集合，无平台请求或真实身份。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import SDKConfig from '../lib/sdk.cjs'
import {CardSDK} from '../host/sdk.mjs'
import {CardStorage} from '../host/resources.mjs'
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
        let filter={},limit,offset=0
        const orderBy=[]
        const match=row=>Object.entries(filter).every(([k,v])=>row[k]===v)
        const query={
            orderBy(key,order){orderBy.push([key,order==='asc'?1:-1]);return query},
            where(value){filter=value;return query},
            skip(n){offset=n;return query},
            limit(value){limit=value;return query},
            get:async()=>({data:rows.filter(r=>(rows===scores||r.owner===this.owner)&&match(r))
                .sort((a,b)=>orderBy.reduce((v,[key,d])=>v||d*(a[key]>b[key]?1:a[key]<b[key]?-1:0),0)).slice(offset,offset+limit).map(r=>({...r}))}),
            add:async row=>rows.push({...row,_id:rows.length+1,owner:this.owner}),
            update:async patch=>rows.filter(r=>r.owner===this.owner&&match(r)).forEach(r=>Object.assign(r,patch))
        }
        return query
    }
}
const host={
    getEnvInfoSync:()=>({microapp:apps.full}),
    login({success,force}){calls++;assert.equal(force,false);success({code:'test'})},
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
const card=feed.cloud,full=sdk.cloud
await assert.rejects(full.load(),/disabled/)
let offline=false
const open=async()=>{
    if(offline)throw Error('network')
    return new Database()
}
sdk.attach(host,host,open)
feed.attach(feed.api,feed.runtime,open)
apps.full.envType='audit'
await assert.rejects(full.load(),/audit/)
apps.full.envType='development'
apps.full.appId='different'
await assert.rejects(full.load(),/environment/)
apps.full.appId='full'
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

// 真实资料只能在用户点击后获取，撤回时不改变榜单分数和私有快照。
for(const bad of [{profile:true},{rankPageLimit:0},{profileTimeoutMs:-1}])assert.throws(()=>SDKConfig.parse(bad))
for(const [error,expected] of [[{stage:'authentication'},'login'],[{cause:{data:{stage:'resource_binding'}}},'environment'],
    [{statusCode:403},'permission'],[Error('network'),'network'],[Error('timeout'),'timeout'],
    [Error('conflict'),'conflict'],[Error('session changed'),'session'],[{errMsg:'user deny'},'cancelled']])
    assert.equal(sdk.describe(error).code,expected)
let prompt,consent=0,reconnect
host.onNetworkStatusChange=fn=>{reconnect=fn}
host.offNetworkStatusChange=fn=>{if(reconnect===fn)reconnect=undefined}
host.getUserProfile=({success})=>{
    consent++
    success({userInfo:{nickName:' 小梨 ',avatarUrl:'https://p3.douyinpic.com/img/test'}})
}
sdk.attach(host,host,open)
full.storage=new CardStorage(null,'progress')
full.setPrompt(value=>{prompt=value})
const info=await full.load()
assert.equal(full.openProfile(),false)
options.profile=true
assert.equal(card.openProfile(),false)
assert.equal(full.openProfile(info.owner,true),false)
assert.equal(full.openProfile(),true)
assert.equal(consent,0)
const shared=prompt.save(false)
assert.equal(consent,1)
await shared
assert.equal(full.user.nickname,'小梨')
const badge={},avatar={}
full.bindProfile(full.user,badge,avatar)
assert.equal(badge.string,'小梨')
assert.equal(avatar.rankAvatar,'https://p3.douyinpic.com/img/test')
full.bindProfile({},badge,avatar)
assert.equal(badge.string,'匿名玩家')
assert.equal(avatar.rankAvatar,undefined)
assert.equal((await card.page()).rows[0].nickname,'小梨')
assert.equal(full.identity({nickname:'abc',avatar:'https://example.com/img'}),undefined)
assert.equal(full.openProfile(),true)
await prompt.save(true)
assert.equal((await card.page()).rows[0].nickname,undefined)
assert.equal(scores[0].score,5)
assert.equal((await full.load()).token.revision,info.token.revision)
options.rankLimit=2
for(const [player,score] of [['z',8],['z',10],['b',9],['f',9],['g',1]])scores.push({player,score})
assert.deepEqual((await full.page()).rows.map(r=>r.score),[10,9])
assert.deepEqual((await full.page(2)).rows.map(r=>r.rank),[3,4])
assert.equal((await full.myRank()).row.rank,4)
assert.equal((await full.page(3)).hasMore,false)
options.rankPageLimit=1
assert.deepEqual(await full.myRank(),{row:null,complete:false})
options.rankPageLimit=20
await assert.rejects(full.page(0),/invalid/)
assert.deepEqual(await full.sync.start(),{level:5})
await Promise.all([full.sync.save({level:6}),full.sync.save({level:7})])
assert.deepEqual((await full.load()).snapshot,{level:7})
offline=true
await assert.rejects(full.sync.save({level:8}),/network/)
assert.equal(full.sync.pending,true)
offline=false
reconnect({isConnected:true})
await full.sync.flush()
assert.equal(full.sync.pending,false)
assert.deepEqual((await full.load()).snapshot,{level:8})
offline=true
await assert.rejects(full.sync.save({level:9}),/network/)
sdk.dispose()
assert.equal(reconnect,undefined)
account='B'
offline=false
sdk.attach(host,host,open)
assert.equal(await full.sync.start(),null)
account='A'
const other=await card.load()
await card.save({level:10},other.token)
await assert.rejects(full.sync.start(),/conflict/)
assert.deepEqual((await full.load()).snapshot,{level:10})
assert.deepEqual(await full.sync.start({merge:(a,b)=>({level:Math.max(a.level,b.level)})}),{level:10})
assert.equal(full.sync.pending,false)
assert.equal(full.openProfile(),true)
sdk.dispose()
await assert.rejects(prompt.save(false),/session/)
console.log('PASS 名片授权与撤回、同分与跨页排名、离线恢复、切账号、合并冲突及错误分类')

{
  const {CanvasRenderer}=await import('../runtime/display.mjs')
  const log=[],images=[]
  const ctx={save(){},restore(){},beginPath(){},arc(){},clip(){},globalAlpha:1,
    measureText:t=>({width:Array.from(t).length*10}),fillText:t=>log.push(t),drawImage:img=>log.push(img)}
  const renderer=new CanvasRenderer(ctx,()=>({image:'pet'}),'sans-serif')
  renderer.rankImage=()=>{const image={width:80,height:100};images.push(image);return image}
  renderer.rankLimit=2
  renderer.refreshRank=()=>log.push('ready')
  const sp={rankAvatar:'a',spriteFrame:{texture:{key:1},rect:{x:0,y:0,width:64,height:64}},color:{a:255}}
  renderer.sprite(sp,0,0,64,64)
  images[0].onload()
  renderer.sprite(sp,0,0,64,64)
  sp.rankAvatar='b'
  renderer.sprite(sp,0,0,64,64)
  images[1].onerror()
  renderer.sprite(sp,0,0,64,64)
  renderer.label({rankName:true,string:'用户🐇很长',fontSize:10,horizontalAlign:1,color:{css:'#fff'}},0,0,40,18)
  assert.deepEqual(log,['pet','ready',images[0],'pet','pet','用户🐇…'])
  console.log('PASS 头像异步加载、失败占位与长昵称省略')
}
