// 生成独立的序列化测试数据和工坊契约替身。既不复制 Cocos 工程，也不访问真实账号。
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs')
const {spawnSync}=require('node:child_process')
const ts=require(process.env.CREATOR_TS)
class Smoke {
    root=fs.mkdtempSync(path.join(process.env.CODEX_BUILD_DIR,'card-'))
    app=path.join(this.root,'template')
    plugin=path.join(this.root,'extensions/douyin-interest-card')
    put(file,data){
        const dest=path.join(this.root,file)
        fs.mkdirSync(path.dirname(dest),{recursive:true})
        fs.writeFileSync(dest,typeof data==='string'?data:JSON.stringify(data))
    }
    fixture(){
        this.put('package.json',{creator:{version:'3.8.8'},uuid:'fixture',name:'Counter',version:'1.0.3'})
        this.put('assets/Counter.ts.meta',{uuid:'523d5c36-697c-4340-83f3-5956566c1224'})
        this.put('assets/helpers/index.ts','export const increment = (v:number) => v+1')
        this.put('assets/Counter.ts',`
import {Component,Label,Button,sys,_decorator} from 'cc'
import {increment} from './helpers'
const {ccclass,property}=_decorator
@ccclass('Counter')
export class Counter extends Component {
    @property(Label) caption:Label
    clicked(event,data){sys.localStorage.setItem('button',data)}
    onLoad(){
        this.caption.string=sys.localStorage.getItem('score')||'0'
        this.caption.node.on(Button.EventType.CLICK,()=>{
            this.caption.string=String(increment(Number(this.caption.string)))
            sys.localStorage.setItem('score',this.caption.string)
        })
    }
}`)
        const ref=__id__=>({__id__})
        const node=(_name,children,components)=>({__type__:'cc.Node',_name,_active:true,_lpos:{x:0,y:0},_lscale:{x:1,y:1},
            _euler:{z:0},_children:children.map(ref),_components:components.map(ref)})
        const box=(width,height)=>({__type__:'cc.UITransform',_contentSize:{width,height},_anchorPoint:{x:.5,y:.5}})
        this.scene=[node('Stage',[4,9,10],[1,2,3]),{__type__:'cc.Canvas',node:ref(0)},box(360,640),
            {__type__:'523d5w2aXxDQIPzWVZWbBIk',caption:ref(6)},node('Tap',[],[5,6,7]),box(160,90),
            {__type__:'cc.Label',_fontSize:48,_lineHeight:54,_horizontalAlign:1,_string:'0'},
            {__type__:'cc.Button',clickEvents:[ref(8)]},null,{_prefab:ref(11)},{_prefab:ref(12)},
            {asset:{__uuid__:'icon'},instance:ref(13)},{asset:{__uuid__:'icon'},instance:ref(14)},
            {propertyOverrides:[ref(15)]},{propertyOverrides:[ref(16)]},
            {propertyPath:['_lpos'],value:{x:-60,y:120}},{propertyPath:['_lpos'],value:{x:60,y:120}}]
        this.scene[8]={__type__:'cc.ClickEvent',target:ref(0),_componentId:this.scene[3].__type__,handler:'clicked',customEventData:'ok'}
        this.put('assets/Play.scene',this.scene)
        this.put('assets/Icon.prefab.meta',{uuid:'icon'})
        this.put('assets/Icon.prefab',[{},node('Icon',[],[2,3]),box(32,32),
            {__type__:'cc.Sprite',_spriteFrame:{__uuid__:'picture@frame'}}])
        this.put('assets/pixel.png.meta',{uuid:'picture',subMetas:{frame:{uuid:'picture@frame',importer:'sprite-frame',
            userData:{rawWidth:1,rawHeight:1,width:1,height:1,trimX:0,trimY:0,imageUuidOrDatabaseUri:'picture'}}}})
        this.put('assets/pixel.png','fixture')
        const install=()=>spawnSync(process.execPath,[path.resolve(__dirname,'../install.cjs'),this.root],{encoding:'utf8'})
        const installed=install()
        assert.equal(installed.status,0,installed.stderr)
        assert.match(install().stderr,/插件目录已存在/)
        assert.equal(fs.existsSync(this.plugin+'/test'),false)
        const init=spawnSync(process.execPath,[path.join(this.plugin,'main.cjs'),'init'],{cwd:this.root,encoding:'utf8'})
        assert.equal(init.status,0,init.stderr)
        this.config=require(path.join(this.root,'card-export.json'))
        assert.equal(this.config.scene,'assets/Play.scene')
        assert.equal(this.config.cardMode,'immersive')
        delete this.config.cardMode // 旧配置未显式选择模式时也应默认生成新卡。
        Object.assign(this.config,{policy:{cardBackground:'Tap'},projectId:'test-card',template:'template',baseline:'1.0.8'})
        this.put('card-export.json',this.config)
        this.put('template/.dycard/project.json',{projectId:'test-card'})
        this.put('template/config/card-routing.json',{cardType:'post',cardData:{serviceDomain:'open'}})
        this.feed={AppID:'full',CardAppID:'card',TemplateType:5,TemplateStyleType:6,DataFetchMode:'dynamic',
            CardRenderMode:0,CustomDetailEntryButton:true,BgMusicUrl:'https://fixture.invalid/music',
            ContentInfoList:[{PageIndex:'pages/index/index',PageURL:'https://fixture.invalid/level'}]}
        this.put('template/feed/feed-card.json',this.feed)
        this.put('template/feed/custom-card-schema.json','{}')
        this.put('template/src/network.ts',"export { request } from '@open-dy/vibecoding-sdk-taro/runtime'")
        this.put('template/opencard/src/network.ts',"export { request } from '@open-dy/vibecoding-sdk-opencard/interest-card/runtime/opencard'")
        const files={}
        for(const name of ['feed/feed-card.json','feed/custom-card-schema.json','src/network.ts','opencard/src/network.ts'])
            files[name]={sha256:require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(this.app,name))).digest('hex')}
        this.put('template/.dycard/manifest.json',{files})
        this.put('template/src/components/custom-nav-space.tsx','')
        for(const dir of ['src','opencard/src'])this.put('template/'+dir+'/app.config.ts',"export default defineAppConfig({pages:['pages/index/index']})")
    }
    check(){
        const page=require(this.plugin+'/lib/card-page.cjs')
        assert.equal(page.display({visible:false}).visible,false)
        assert.equal(page.display({opacity:0.5}).position,'bottom-right')
        assert.throws(()=>page.display({offsetX:-1}))
        assert.doesNotMatch(page.render('tsx',false),/reportFPS|cardgame-meter|FrameSample/)
        assert.doesNotMatch(page.render('css',false),/cardgame-meter/)
        const Exporter=require(this.plugin+'/lib/exporter.cjs')
        const run=action=>new Exporter(this.root,ts,this.root+'/ledger').run(action)
        const exporter=new Exporter(this.root,ts,this.root+'/ledger')
        this.put('card-export.json',{...this.config,cardMode:'classic'})
        const classic=exporter.render(exporter.inspect())
        assert.ok(!classic.has('feed/feed-card.json'))
        assert.doesNotMatch(classic.get('opencard/src/pages/index/index.tsx'),/useCardSafeArea|navigateToMiniProgram|entry.color/)
        assert.match(classic.get('opencard/src/pages/index/index.css'),/widget-border/)
        this.put('card-export.json',this.config)
        this.put('card-export.json',{...this.config,primaryColor:'#201633',bgmConfig:{auto_play:false}})
        this.put('template/feed/feed-card.json',{...this.feed,BgmConfig:{landing_behavior:'pause',bgm_ducking_volume:0}})
        const dark=exporter.render(exporter.inspect())
        assert.match(dark.get('src/pages/index/index.config.ts'),/"navigationBarTextStyle":"white"/)
        assert.deepEqual(JSON.parse(dark.get('feed/feed-card.json')).BgmConfig,
            {landing_behavior:'pause',auto_play:false,bgm_ducking_volume:0})
        for(const base of ['src/','opencard/src/'])
            assert.equal(JSON.parse(dark.get(base+'cardgame/host/policy.json')).hostMusicUrl,this.feed.BgMusicUrl)
        this.put('card-export.json',this.config)
        for(const override of [{AppID:'card'},{CardRenderMode:'1'},{ContentInfoList:[]},{BgMusicUrl:''}]){
            this.put('template/feed/feed-card.json',{...this.feed,...override})
            assert.throws(()=>run('check'),/AppID|沉浸式|PageIndex|背景音乐/)
        }
        this.put('template/feed/feed-card.json',this.feed)
        global.Editor={Project:{path:this.root}}
        const menu=require(this.plugin)
        const result=menu.methods.check()
        assert.equal(result.scripts.length,2)
        assert.throws(()=>run('init'),/EEXIST/)
        assert.throws(()=>run('export'),/回执/)
        this.put('fake.cjs',`
const assert=require('node:assert/strict')
assert.equal(process.argv[2],'transfer-file')
assert.equal(require('node:fs').readFileSync(process.argv[3],'utf8'),'fixture')
console.log(JSON.stringify({ok:true,data:{projectId:'test-card',url:'https://fixture.invalid/test-card/pixel.png'}}))`)
        for(const count of [1,0]){
            const r=spawnSync(process.execPath,[this.plugin+'/main.cjs','transfer',this.root+'/fake.cjs'],{cwd:this.root,encoding:'utf8'})
            assert.equal(r.status,0,r.stderr)
            assert.equal(r.stdout.includes('已转存'),!!count)
        }
        assert.equal(run('check').media[0].ready,true)
        const {file,hash}=result.media[0]
        this.config.media[file]={hash,id:'test-card',url:'https://fixture.invalid/test-card/pixel.png'}
        this.put('card-export.json',this.config)
        this.put('template/.dycard/project.json',{projectId:'wrong'})
        assert.throws(()=>run('export'),/不匹配/)
        this.put('template/.dycard/project.json',{projectId:'test-card'})
        this.scene[7].__type__='cc.RigidBody'
        this.put('assets/Play.scene',this.scene)
        assert.throws(()=>run('check'),/Tap.*RigidBody/)
        this.scene[7].__type__='cc.Button'
        this.put('assets/Play.scene',this.scene)
        this.put('assets/helpers/index.ts','import {director} from "cc"; director.loadScene("x")')
        assert.throws(()=>run('check'),/director/)
        this.put('assets/helpers/index.ts','export const increment = (v:number) => v+1')
        fs.symlinkSync(this.root,this.app+'/src/cardgame','dir')
        assert.throws(()=>run('export'),/拒绝链接/)
        fs.unlinkSync(this.app+'/src/cardgame')
        this.put('template/feed/custom-card-schema.json','manual')
        assert.throws(()=>run('export'),/旧协议已有手动修改/)
        this.put('template/feed/custom-card-schema.json','{}')
        process.env.INTEREST_CARD_DIAGNOSTICS='0'
        assert.equal(run('export').version,'1.0.9')
        assert.doesNotMatch(fs.readFileSync(this.app+'/opencard/src/pages/index/index.tsx','utf8'),/cardgame-meter|reportFPS/)
        const feed=JSON.parse(fs.readFileSync(this.app+'/feed/feed-card.json'))
        const landingPage=fs.readFileSync(this.app+'/src/pages/index/index.tsx','utf8')
        assert.match(landingPage,/<CustomNavSpace \/>\s*<View catchMove/)
        assert.doesNotMatch(landingPage,/cardnav|safe-area-inset/)
        assert.doesNotMatch(fs.readFileSync(this.app+'/src/cardgame/host/session.js','utf8'),/cardnav|measureNav|SafeViewport/)
        assert.match(landingPage,/catchMove className="absolute inset-0 h-full w-full overflow-hidden"/)
        const expected={...this.feed,BgmConfig:{landing_behavior:'continue'},PrimaryColor:'#FFFFFF',CardRenderMode:1,Button:'进入完整游戏'}
        delete expected.CustomDetailEntryButton
        assert.deepEqual(feed,expected)
        assert.ok(!fs.existsSync(this.app+'/feed/custom-card-schema.json'))
        assert.ok(fs.existsSync(this.app+'/feed/immersive-card-schema.json'))
        const css=fs.readFileSync(this.app+'/opencard/src/pages/index/index.css','utf8')
        assert.doesNotMatch(css,/widget-border/)
        assert.match(css,/@keyframes cardgame-seat/)
        assert.match(fs.readFileSync(this.app+'/opencard/src/pages/index/index.tsx','utf8'),/navigateToMiniProgram/)
        delete process.env.INTEREST_CARD_DIAGNOSTICS
        assert.equal(run('export').version,'1.0.10')
        for(const dir of ['src','opencard/src']){
            const name=dir+'/pages/index/index.tsx'
            const body=fs.readFileSync(path.join(this.app,name),'utf8')
            const card=dir==='opencard/src'
            assert.equal(body.includes('cardgame-meter'),card)
            assert.equal(body.split('openType="navigateToMiniProgram"').length,card?2:1)
            if(card){
                this.entry(body)
                assert.match(body,/useCardSafeArea/)
                assert.match(body,/data-app-id=\{APP_ID\}/)
                assert.match(body,/resolveNavigateMiniProgramEnvType\(taro\)/)
            }
            assert.match(body,/id="cardgameGL".*type="webgl"/)
            assert.ok(fs.existsSync(path.join(this.app,dir,'cardgame/runtime/webgl.js')))
            const view=JSON.parse(fs.readFileSync(path.join(this.app,dir,'cardgame/host/policy.json'))).fpsDisplay
            assert.equal(view.visible,true)
            assert.equal(view.position,'bottom-right')
            const parsed=ts.transpileModule(body,{fileName:name,compilerOptions:{jsx:ts.JsxEmit.React},reportDiagnostics:true})
            assert.deepEqual(parsed.diagnostics,[])
            const data=require(path.join(this.app,dir,'cardgame/data.json'))
            assert.equal(data.version,'1.0.10')
            assert.notEqual(data.tree.children[1].id,data.tree.children[2].id)
        }
        const landing=()=>fs.readFileSync(this.app+'/src/pages/index/index.tsx','utf8')
        assert.doesNotMatch(landing(),/useShareAppMessage|<Button|sdk.receive/)
        assert.equal(fs.existsSync(this.app+'/cloud-database/manifest.json'),false)
        this.config.sdk={login:true,cloud:true,ranking:true,profile:true,share:true,challenge:true}
        this.put('card-export.json',this.config)
        assert.equal(run('export').version,'1.0.11')
        assert.match(landing(),/useShareAppMessage/)
        assert.match(landing(),/setPrompt/)
        for(const dir of ['src','opencard/src']){
            const page=fs.readFileSync(this.app+'/'+dir+'/pages/index/index.tsx','utf8')
            assert.match(page,/getCloudDatabase/)
            assert.deepEqual(ts.transpileModule(page,{fileName:'index.tsx',reportDiagnostics:true,
                compilerOptions:{jsx:ts.JsxEmit.React}}).diagnostics.map(e=>e.messageText),[])
            if(dir!=='src')assert.doesNotMatch(page,/setPrompt/)
        }
        assert.doesNotMatch(landing(),/<Button/)
        assert.match(fs.readFileSync(this.app+'/src/pages/index/index.config.ts','utf8'),/enableShareAppMessage/)
        assert.doesNotMatch(fs.readFileSync(this.app+'/opencard/src/pages/index/index.tsx','utf8'),/useShareAppMessage|openType="share"/)
        assert.deepEqual(JSON.parse(fs.readFileSync(this.app+'/cloud-database/manifest.json')).collections,['card_progress','card_scores'])
        const indexes=JSON.parse(fs.readFileSync(this.app+'/cloud-database/indexes/card_scores.json'))
        assert.deepEqual(indexes.map(i=>i.keys),[{score:-1,player:1},{player:1}])
        const acl=this.app+'/cloud-database/collections/card_progress.json'
        const privateRule=fs.readFileSync(acl,'utf8')
        assert.match(privateRule,/only_creator_read_write/)
        fs.writeFileSync(acl,privateRule.replace('only_creator_read_write','all_read_creator_write'))
        assert.throws(()=>run('export'),/权限冲突/)
        fs.writeFileSync(acl,privateRule)
        // 独立导出含纯背景的场景，验证浏览器真实绘制覆盖导航区域。
        this.scene[0]._children.unshift({__id__:this.scene.length})
        this.scene.push({...this.scene[4],_name:'Sky',_components:[{__id__:18},{__id__:19}]},
            this.scene[2],{__type__:'cc.Sprite',_spriteFrame:{__uuid__:'picture@frame'}})
        this.put('assets/Play.scene',this.scene)
        this.put('card-export.json',{...this.config,policy:{}})
        const full=exporter.inspect()
        assert.equal(full.summary.landingBackground,'cover')
        const rendered=exporter.render(full)
        this.sky={data:JSON.parse(rendered.get('src/cardgame/data.json')),policy:JSON.parse(rendered.get('src/cardgame/host/policy.json'))}
        this.put('template/src/pages/index/index.tsx','manual')
        assert.throws(()=>run('export'),/手动修改/)
        assert.equal(fs.readFileSync(this.app+'/src/pages/index/index.tsx','utf8'),'manual')
        assert.equal(fs.readdirSync(this.root+'/ledger/fixture').length,3)
        console.log('PASS compiler, media, template, version, conflict')
    }
    // 用受控的 SDK、React 状态及 Taro 组件验证实际导出首页的按钮属性。
    entry(body){
        const states=[],events={},exports={}
        let index=0
        const react={useEffect(){},useState(initial){
            const key=index++
            if(!(key in states))states[key]=typeof initial==='function'?initial():initial
            return [states[key],value=>{states[key]=value}]
        },createElement:(type,props,...children)=>({type,props,children})}
        const sdk={useCardSafeArea:fn=>{events.area=fn},resolveNavigateMiniProgramEnvType:t=>t.channel}
        const taro={useCardTaro:fn=>{events.attach=fn},useReady(){},useDidShow(){},useDidHide(){},useUnload(){}}
        class MockSession {
            constructor(face,data,scripts,policy,notify){events.notify=notify}
            attach(){}
            safeArea(area){return area}
        }
        const policy=JSON.parse(fs.readFileSync(this.app+'/opencard/src/cardgame/host/policy.json'))
        const deps={'react':react,'@tarojs/taro':taro,'@tarojs/components':{Button:'native',View:'view',Text:'text'},
            '@open-dy/vibecoding-sdk-opencard/interest-card/runtime/opencard':sdk,
            '../../cardgame/host/session':{CardSession:MockSession},'../../cardgame/host/policy.json':{default:policy},
            '../../cardgame/scripts':{},'../../cardgame/data.json':{default:{}},'./index.css':{}}
        const js=ts.transpileModule(body,{fileName:'index.tsx',compilerOptions:{target:ts.ScriptTarget.ES2020,
            module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React}}).outputText
        require('node:vm').runInNewContext(js,{exports,require:name=>deps[name],React:react,APP_ID:this.feed.AppID})
        const render=()=>{
            index=0
            const buttons=[]
            const visit=node=>{
                if(node?.type==='native')buttons.push(node)
                node?.children?.forEach(visit)
            }
            visit(exports.default())
            return buttons
        }
        assert.equal(render().length,0)
        events.area({bottom:'68px'})
        events.notify('')
        assert.equal(render()[0].props.disabled,true)
        events.attach({channel:'develop'})
        const buttons=render()
        assert.equal(buttons.length,1)
        const {props,children}=buttons[0]
        assert.equal(props['data-app-id'],'full')
        assert.equal(props['data-path'],'pages/index/index?entry=card')
        assert.equal(props['data-env-version'],'develop')
        assert.equal(props.disabled,false)
        assert.equal(props.style.bottom,'68px')
        assert.equal(children[0].children[1].children[0],'进入完整游戏')
        assert.match(children[0].props.className,/cardgame-full-live/)
        events.notify('error')
        assert.equal(render().length,0)
    }
    async browser(){
        const {chromium}=require(process.env.PLAYWRIGHT_PATH)
        const browser=await chromium.launch({channel:'chrome',headless:true,args:process.argv.includes('--metal')?['--enable-gpu','--use-angle=metal']:[]})
        try{
            const page=await browser.newPage()
            await page.route('**/*',route=>{
                const rel=new URL(route.request().url()).pathname.slice(1)
                if(!rel)return route.fulfill({contentType:'text/html',body:'<canvas></canvas>'})
                if(!/^(opencard\/)?src\/cardgame\/[a-z/.]+$/.test(rel)||rel.includes('..'))return route.abort()
                return route.fulfill({path:path.join(this.app,rel),contentType:rel.endsWith('js')?'text/javascript':'application/json'})
            })
            await page.goto('http://localhost/')
            const checks=await page.evaluate(async sky=>{
                const store=new Map(),out=[]
                for(const mode of ['card','landing','sky']){
                    const face=mode==='card'
                    const base=face?'/opencard/src/cardgame/':'/src/cardgame/'
                    const {CardSession}=await import(base+'host/session.js')
                    const {scripts}=await import(base+'scripts.js')
                    const data=mode==='sky'?sky.data:await (await fetch(base+'data.json')).json()
                    const policy=mode==='sky'?sky.policy:await (await fetch(base+'host/policy.json')).json()
                    const node=document.querySelector('canvas'),back=node.cloneNode()
                    node.createImage=()=>new Image()
                    const pixel=document.createElement('canvas')
                    pixel.width=pixel.height=1
                    pixel.getContext('2d').fillRect(0,0,1,1)
                    data.media[0].url=pixel.toDataURL()
                    const height=mode==='sky'?800:640
                    const api={getSystemInfoSync:()=>({safeArea:{left:0,top:64,right:360,bottom:610}}),getStorageSync:k=>store.get(k),setStorageSync:(k,v)=>store.set(k,v),
                        createSelectorQuery:()=>({select(){return this},fields(){},exec(fn){fn([{node,width:360,height,left:12,top:20},{node:back,width:360,height}])}})}
                    let ready
                    const wait=new Promise(resolve=>ready=resolve)
                    const s=new CardSession(face,data,scripts,policy,msg=>ready(msg))
                    s.attach(api);s.ready();s.show()
                    if(await Promise.race([wait,new Promise(resolve=>setTimeout(()=>resolve('timeout'),2500))]))throw Error('首帧失败')
                    if(s.player.modules.get('cc').sys.interestCard!==s.sdk||!s.sdk.cloud)throw Error('SDK 未传给游戏')
                    // 同一设计视口下，卡面和完整页图标中心必须一致。
                    const ctx=node.getContext('2d')
                    const alpha=ctx.getImageData(120,200,1,1).data[3]
                    if(mode==='sky'){
                        const view=s.player.modules.get('cc').view
                        if(view.getVisibleSize().height!==height||view.getDesignResolutionSize().height!==640)
                            throw Error('长屏可见尺寸错误')
                        for(const x of [0,359])for(const y of [0,height-1])
                            if(!ctx.getImageData(x,y,1,1).data[3])throw Error('背景未覆盖 '+x+','+y)
                        const heights=[]
                        view.on('canvas-resize',()=>heights.push(view.getVisibleSize().height))
                        s.player.resize(360,640)
                        s.player.resize(360,height)
                        if(heights.join(',')!=='640,800')throw Error('窗口尺寸变化未同步到原游戏')
                        s.destroy()
                        continue
                    }
                    if(face){
                        if(s.player.bottom?.name!=='Tap'||!s.player.host.backdrop)throw Error('底层未启用')
                        if(!back.getContext('2d').getImageData(100,275,160,90).data.some(v=>v))throw Error('底层未呈现')
                    }
                    if(face){
                        const player=s.player
                        const button=s.safeArea({width:360,height:640,safeArea:{left:0,right:360,top:50,bottom:580},
                            avoidAreas:[{type:'actionBar',left:318,right:360,top:200,bottom:560}]})
                        if(!button||player!==s.player||Math.abs(player.x+180*player.scale-180)>.001||
                            player.y!==640||player.scale!==1||button.bottom!=='68px')throw Error('入口改变布局')
                        if(node.getContext('2d').imageSmoothingQuality!=='high')throw Error('2D 平滑未恢复')
                        s.click({detail:{x:192,y:20+player.y-320*player.scale}})
                    }
                    else {
                        if(s.player.y!==640||s.player.scale!==1)throw Error('导航挤压完整页')
                        for(const type of ['start','end'])s.touch(type,{changedTouches:[{x:180,y:320}]})
                    }
                    s.hide();s.show()
                    if(store.get((face?policy.cardNamespace:policy.namespace)+'button')!=='ok')throw Error('编辑器事件未触发')
                    out.push([alpha,store.get((face?policy.cardNamespace:policy.namespace)+'score'),store.size])
                    s.destroy()
                    if(s.running||s.player)throw Error('未释放')
                }
                return out
            },this.sky)
            assert.deepEqual(checks,[[255,'1',2],[255,'1',4]])
            console.log('PASS Chrome',checks)
            if(process.argv.includes('--metal')){
                const test=await page.evaluate(async()=>{
                    const {SpriteLayer}=await import('/src/cardgame/runtime/webgl.js')
                    const {CanvasRenderer,Sprite,SpriteFrame}=await import('/src/cardgame/runtime/display.js')
                    const {Node,Label}=await import('/src/cardgame/runtime/nodes.js')
                    const image=document.createElement('canvas')
                    image.width=image.height=16
                    image.getContext('2d').fillRect(0,0,16,16)
                    const node=image.cloneNode(),surface=image.cloneNode().getContext('2d')
                    const layer=new SpriteLayer(node,()=>{})
                    const root=new Node('root'),paint=new CanvasRenderer(surface,()=>image)
                    const first=new Node('first'),last=new Node('last')
                    for(const child of [first,last]){
                        child.parent=root
                        const sp=child.addComponent(Sprite)
                        sp.spriteFrame=new SpriteFrame({key:1,crop:[0,0,16,16],caps:[0,0,0,0]})
                        child.box.setContentSize(8,8)
                        sp.color.a=128
                    }
                    const draw=()=>layer.present(paint,root,[first],16,16,1,1,8,8,0,[first,last])
                    if(!draw())throw Error('WebGL 未启用')
                    const gl=layer.batch.gl,pixel=new Uint8Array(4)
                    gl.readPixels(8,8,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
                    const alpha=pixel[3],calls=layer.batch.calls
                    last.addComponent(Label).string='abc'
                    const fallback=!draw()
                    gl.readPixels(8,8,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
                    layer.destroy()
                    return {alpha,calls,fallback,cleared:pixel[3]===0}
                })
                assert.deepEqual(test,{alpha:192,calls:1,fallback:true,cleared:true})
                console.log('PASS WebGL',test)
            }
        }finally{await browser.close()}
    }
}
const smoke=new Smoke()
smoke.fixture()
smoke.check()
if(process.env.PLAYWRIGHT_PATH)smoke.browser().catch(e=>{console.error(e);process.exitCode=1})
