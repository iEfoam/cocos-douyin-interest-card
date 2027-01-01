// Creator 菜单和命令行共用同一检查、媒体校验及写入流程。
const fs=require('node:fs'),path=require('node:path')
const Project=require('./project.cjs'),Template=require('./template.cjs'),Serial=require('./serial.cjs')
const Media=require('./media.cjs')
const CardPage=require('./card-page.cjs')
const SDKConfig=require('./sdk.cjs')
const Immersive=require('./immersive.cjs')
const defaults=require('../host/policy.json')
module.exports=class Exporter {
    constructor(root,ts,ledgerRoot){
        this.root=fs.realpathSync(root)
        this.ts=ts
        this.ledgerRoot=ledgerRoot
        this.meta=this.read('package.json')
        this.file=path.join(this.root,'card-export.json')
    }
    read(name){return JSON.parse(fs.readFileSync(path.join(this.root,name),'utf8'))}
    init(){
        const scenes=[]
        const walk=dir=>{
            for(const row of fs.readdirSync(path.join(this.root,dir),{withFileTypes:true})){
                const file=dir+'/'+row.name
                if(row.isDirectory())walk(file)
                else if(row.isFile()&&file.endsWith('.scene'))scenes.push(file)
            }
        }
        walk('assets')
        const config={scene:scenes.length===1?scenes[0]:'',canvas:'',title:this.meta.displayName||this.meta.name,
            cardMode:'immersive',projectId:'',template:'',baseline:'',transferIntervalMs:1250,media:{},sdk:require('../host/sdk.json'),policy:{}}
        fs.writeFileSync(this.file,JSON.stringify(config,null,2)+'\n',{flag:'wx'})
        return {config:this.file,scenes}
    }
    inspect(){
        const config=this.read('card-export.json')
        if(!/^3\.8\./.test(this.meta.creator?.version))throw Error('仅支持 Creator 3.8.x')
        if(!/^assets\/.+\.scene$/.test(config.scene)||path.posix.normalize(config.scene)!==config.scene||
            !fs.realpathSync(path.join(this.root,config.scene)).startsWith(this.root+path.sep+'assets'+path.sep))
            throw Error('请在 card-export.json 选择 assets 下的场景')
        const source=new Project(this.root,this.ts)
        const {tree,scripts,assets}=source.load(config)
        const prefix=this.meta.uuid
        const policy={...defaults,...config.policy,fpsDisplay:CardPage.display(config.policy?.fpsDisplay),copy:{...defaults.copy,...config.policy?.copy},
            namespace:prefix+'.landing.v1.',cardNamespace:prefix+'.card.v1.'}
        for(const [k,v] of Object.entries(defaults))if(typeof v==='number'&&
            (!Number.isFinite(policy[k])||policy[k]<=0))throw Error('无效策略 '+k)
        for(const k of ['canvasEdge','canvasPixels','queryTries','voiceLimit'])if(!Number.isSafeInteger(policy[k]))
            throw Error('配置必须为正整数 '+k)
        for(const v of [policy.font,policy.copy.preparing,policy.copy.retry])if(typeof v!=='string'||!v.trim())
            throw Error('请检查字体和提示文案')
        if(typeof policy.cardBackground!=='string'||policy.cardBackground&&tree.children[0]?.name!==policy.cardBackground)
            throw Error('cardBackground 须为空或 Canvas 的首个子节点名称')
        const refresh=policy.refresh
        if(refresh){
            const {standard,preferred,probeMs,enterHz,exitHz,middle}=refresh
            if(![standard,preferred,probeMs,enterHz,exitHz].every(Number.isFinite)||probeMs<=0||
                !(0<standard&&standard<exitHz&&exitHz<enterHz&&enterHz<=preferred)||
                middle&&(![middle.fps,middle.enterHz,middle.exitHz].every(Number.isFinite)||
                    !(standard<middle.exitHz&&middle.exitHz<middle.enterHz&&middle.enterHz<=middle.fps&&middle.fps<exitHz)))
                throw Error('刷新率档位或探测参数无效')
        }
        const template=config.template&&config.projectId?new Template(path.resolve(this.root,config.template),config.projectId):null
        policy.immersive=Immersive.settings(config)
        const feed=template&&Immersive.prepare(template,config,policy.immersive)
        policy.landingColor=feed?.PrimaryColor??'#FFFFFF'
        policy.hostMusicUrl=feed?.BgMusicUrl
        if(config.navigationBarTextStyle!==undefined&&!['black','white'].includes(config.navigationBarTextStyle))
            throw Error('navigationBarTextStyle 仅支持 black 或 white')
        policy.sdk=SDKConfig.parse(config.sdk)
        if(policy.sdk.cloud){
            if(!feed)throw Error('云存档需要核实沉浸式模板双端身份')
            Object.assign(policy.sdk,{appId:feed.AppID,cardId:feed.CardAppID})
        }
        if(feed){
            policy.immersive.color=feed.PrimaryColor
            if(policy.immersive.coverBackground)policy.immersive.cover=Immersive.background(tree)
        }
        const media=assets.map(file=>{
            if(fs.realpathSync(path.join(this.root,file))!==path.join(this.root,file))throw Error('拒绝链接媒体 '+file)
            const hash=Template.hash(fs.readFileSync(path.join(this.root,file)))
            const row=config.media?.[file]??Media.receipt(template,file,hash)
            const ready=Media.valid(row,config.projectId,hash)
            return {file,hash,ready,url:ready?row.url:undefined}
        })
        return {tree,scripts,media,config,policy,feed,summary:{cardMode:policy.immersive?'immersive':'classic',scene:config.scene,canvas:tree.name,
            landingBackground:policy.immersive?.cover?'cover':'color',bgmConfig:feed?.BgmConfig,
            scripts:[...source.code.modules.keys()],media:media.map(({file,hash,ready})=>({file,hash,ready}))}}
    }
    render({tree,scripts,media,config,policy,feed}){
        const output=new Map(),ts=this.ts
        const source=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8')
        Immersive.emit(output,feed)
        const data=JSON.stringify({tree,media:media.map(({file,url})=>({file,url}))})
        // 主题色仅用于估计对比度，图片顶部可由项目显式指定文字颜色。
        const [r,g,b]=policy.landingColor.slice(1).match(/../g).map(hex=>parseInt(hex,16))
        const nav=config.navigationBarTextStyle??(299*r+587*g+114*b<128000?'white':'black')
        for(const dir of ['src/','opencard/src/']){
            const card=dir.startsWith('opencard'),page=dir+'pages/index/index',base=dir+'cardgame/'
            const opts=card?{renderOptions:{lynx:{enableCanvas:true}}}:
                {navigationStyle:'custom',navigationBarTextStyle:nav,disableScroll:true}
            if(!card&&policy.sdk.share)opts.enableShareAppMessage=true
            const includeFPS=process.env.INTEREST_CARD_DIAGNOSTICS!=='0'
            const sourcePage=card?CardPage.render('tsx',includeFPS,undefined,!!feed):SDKConfig.landing(source('host/landing.tsx'),policy.sdk)
            output.set(page+'.tsx',policy.sdk.cloud?SDKConfig.connect(sourcePage,card):sourcePage)
            if(policy.sdk.cloud){
                const template=new Template(path.resolve(this.root,config.template),config.projectId)
                output.set(dir+'network.ts',SDKConfig.network(template,card))
            }
            if(card)output.set(page+'.css',CardPage.render('css',includeFPS,undefined,!!feed))
            output.set(page+'.config.ts','export default definePageConfig('+JSON.stringify({navigationBarTitleText:config.title,...opts})+')\n')
            output.set(base+'data.json',data)
            output.set(base+'scripts.js',scripts)
            output.set(base+'host/policy.json',JSON.stringify(policy))
            for(const name of ['host/clock','host/errors','host/sync','host/cloud','host/sdk','host/viewport','host/session','host/resources','runtime/nodes','runtime/damage','runtime/webgl','runtime/display','runtime/player']){
                const js=source(name+'.mjs').replace(/\.mjs'/g,".js'")
                output.set(base+name+'.js',ts.transpile(js,{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.ESNext}))
            }
        }
        return output
    }
    run(action){
        if(action==='init')return this.init()
        if(!['check','export'].includes(action))throw Error('命令须为 init、check 或 export')
        const result=this.inspect()
        if(action==='check')return result.summary
        const {config,media}=result
        if(!config.title||!config.template||!config.projectId)throw Error('请填写 title、template 和 projectId')
        Serial.parse(config.baseline)
        const missing=media.filter(x=>!x.ready)
        if(missing.length)throw Error('请先绑定本卡转存回执 '+missing.map(x=>x.file).join(', '))
        const target=new Template(path.resolve(this.root,config.template),config.projectId)
        const outputs=this.render(result)
        SDKConfig.database(outputs,target,result.policy.sdk)
        return target.write(outputs,this.meta,config.baseline,this.ledgerRoot)
    }
}
