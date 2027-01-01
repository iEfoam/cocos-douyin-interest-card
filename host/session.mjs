// React 生命周期与 Taro 画布之间的桥接。迟到的查询结果不能重启隐藏页面。
import {SpriteLayer} from '../runtime/webgl.mjs'
import {FrameDamage} from '../runtime/damage.mjs'
import {FrameClock,CardBinding,FrameMeter} from './clock.mjs'
import {SafeViewport} from '../runtime/nodes.mjs'
import {CardViewport} from './viewport.mjs'
import {CardSDK} from './sdk.mjs'
import {CardCloud} from './cloud.mjs'
import {Player} from '../runtime/player.mjs'
import {CardStorage,CardAtlas,CardEffects} from './resources.mjs'
export class CardSession {
    generation=0
    binding=new CardBinding()
    constructor(face,data,scripts,policy,notify,report){
        this.sdk=new CardSDK(policy.sdk,face)
        this.sdk.cloud=new CardCloud(this.sdk)
        if(report)this.meter=new FrameMeter(report,policy.sampleIntervalMs,policy.fpsDisplay)
        Object.assign(this,{face,data,scripts,policy,notify})
    }
    safeArea(area){
        if(!this.face)return null
        const next=CardViewport.measure(area,this.policy.immersive)
        if(!next)return this.region?.button??null
        const old=this.region
        if(old&&Object.keys(next.button).every(key=>next.button[key]===old.button[key]))next.button=old.button
        this.region=next
        if(this.player&&(!old||old.side!==next.side||old.top!==next.top||old.bottom!==next.bottom)){
            const {host}=this.player
            this.cancel()
            host.insets=CardViewport.insets(next,host.width,host.height)
            this.player.resize(host.width,host.height)
            this.wake('安全区')
        }
        return next.button
    }
    // 只改变读数，不唤醒画布。
    setFPS(visible,options){this.meter?.setFPS(visible,options)}
    attach(api,runtime=api){
        if(this.binding.defer(api,()=>{this.dispose();this.api=undefined})||api===this.api)return
        this.dispose()
        this.sdk.attach(api,runtime)
        this.api=api
        this.start()
    }
    ready(){this.mounted=true;this.start()}
    show(){this.active=true;this.start()}
    hide(){this.active=false;this.pause();this.sdk.epoch++}
    start(){
        if(!this.api||!this.active||!this.mounted||this.running)return
        this.running=true
        this.query(++this.generation,0)
    }
    query(token,attempt){
        if(token!==this.generation||this.playing)return
        if(attempt>=this.policy.queryTries)return this.fail(Error('画布未就绪'))
        this.timer=setTimeout(()=>this.query(token,attempt+1),this.policy.queryDelay)
        try{
            const q=this.api.createSelectorQuery()
            q.select('#cardgame').fields({node:true,rect:true,size:true})
            if(this.face&&this.policy.cardBackground&&attempt===0)q.select('#cardbase').fields({node:true,size:true})
            if(!attempt)q.select('#cardgameGL').fields({node:true,size:true})
            // 测量模板实际占位，兼容不同版本的自定义导航。画布本身始终铺满视口。
            if(!this.face)q.select('#cardnav').fields({rect:true,size:true})
            q.exec(rows=>{
                const rect=rows?.[0]
                if(token!==this.generation||this.playing||!rect?.node||!(rect.width>0&&rect.height>0))return
                clearTimeout(this.timer)
                this.playing=true
                try{
                    const hasBase=this.face&&this.policy.cardBackground
                    if(!this.face)this.measureNav(rect,rows[attempt?1:2])
                    this.mount(rect,hasBase?rows[1]:undefined)
                    const host=this.player.host
                    host.gpu=SpriteLayer.mount(host.gpu,rect,attempt?undefined:rows[hasBase?2:1],hasBase?rows[1]:undefined,host.wake)
                    const names=hasBase?['#cardgame','#cardbase','#cardgameGL']:['#cardgame','#cardgameGL']
                    if(!this.face)names.push('#cardnav')
                    this.unwatch=SpriteLayer.observe(this.api,this.policy,names,!host.gpu||hasBase&&!host.backdrop||!this.face&&!this.navHeight,latest=>{
                        const [main]=latest,base=hasBase?latest[1]:undefined,gl=latest[hasBase?2:1]
                        if(token!==this.generation||!this.playing||main.node!==this.canvas)return false
                        const navChanged=!this.face&&this.measureNav(main,latest[2])
                        if(navChanged||main.width!==this.rect.width||main.height!==this.rect.height||hasBase&&!host.backdrop&&base?.node&&base.width===main.width&&base.height===main.height){
                            this.cancel()
                            this.mount(main,base,true)
                            this.wake()
                        }
                        if(!gl?.node||gl.width!==main.width||gl.height!==main.height)return false
                        const old=host.gpu
                        host.gpu=SpriteLayer.mount(old,main,gl,base,host.wake)
                        if(old!==host.gpu)this.wake()
                        return !!host.gpu&&(!hasBase||!!host.backdrop)&&(this.face||this.navHeight>0)
                    })
                    this.frame(token)
                }catch(error){this.fail(error)}
            })
        }catch(error){this.fail(error)}
    }
    measureNav(rect,nav){
        if(!nav||!Number.isFinite(nav.height)||nav.height<0)return false
        const height=Math.max(0,(nav.top??0)+nav.height-(rect.top??0))
        if(height>=rect.height||height===this.navHeight)return false
        this.navHeight=height
        return true
    }
    mount(rect,base,remeasure=false){
        this.rect=rect
        this.nativeFrame=!!(rect.node.requestAnimationFrame&&rect.node.cancelAnimationFrame)
        this.globalFrame=typeof requestAnimationFrame==='function'&&typeof cancelAnimationFrame==='function'
        this.clock=new FrameClock(this.policy.refresh??{standard:this.policy.fps,preferred:this.policy.fps},this.nativeFrame||this.globalFrame)
        const {node,width,height}=rect,{api,policy}=this
        const info=api.getSystemInfoSync?.()??{}
        const ratios=[info.pixelRatio,info.devicePixelRatio].map(Number).filter(n=>Number.isFinite(n)&&n>=1)
        const density=Math.max(1,...ratios)
        const fallback=density===1&&/android|ios/i.test(info.platform)
        const pixelRatio=Math.min(fallback?policy.pixelRatioLimit:density,
            policy.pixelRatioLimit,policy.canvasEdge/Math.max(width,height),Math.sqrt(policy.canvasPixels/(width*height)))
        node.width=Math.round(width*pixelRatio)
        node.height=Math.round(height*pixelRatio)
        const insets=this.face?CardViewport.insets(this.region,width,height):SafeViewport.measure(rect,info,this.navHeight).insets
        const size={width,height,pixelRatio,insets,ctx:node.getContext('2d')}
        size.cover=policy.immersive?.cover
        size.background=this.face&&policy.cardBackground
        size.backdrop=size.background?FrameDamage.pair(rect,base,node.width,node.height,size.ctx):undefined
        this.meter?.mount(!this.player||this.canvas!==node)
        if(this.player&&this.canvas===node){
            Object.assign(this.player.host,size)
            this.player.paint.ctx=size.ctx
            this.player.resize(width,height)
        }else{
            this.release()
            this.canvas=node
            this.atlas=new CardAtlas(node,this.data.media,policy,()=>this.wake())
            this.audio=new CardEffects(api,this.data.media,policy)
            const storage=new CardStorage(api,this.face?policy.cardNamespace:policy.namespace)
            this.player=new Player({...size,sdk:this.sdk,atlas:this.atlas,wake:()=>this.wake(),storage,audio:this.audio,font:policy.font,
                image:key=>this.atlas.lookup(key)},this.data,this.scripts)
        }
        if(remeasure)return
        this.audio.visible(true)
        this.player.events.emit('show')
    }
    // 静态页无待执行帧。输入、属性变动和资源完成合并到同一个回调。
    wake(reason='变更'){
        if(!this.playing||!this.player||this.cancelFrame)return
        if(this.drawing){this.changed=true;return}
        clearTimeout(this.timer)
        this.meter?.wake(reason)
        this.clock.reset(Date.now())
        this.clock.scheduleFrame(this.canvas,this.generation,this)
    }
    frame(token){
        if(token!==this.generation)return
        try{
            const now=Date.now()
            this.drawing=true
            this.changed=false
            this.atlas.begin()
            const elapsed=Math.max(0,now-(this.last??now))/1000
            this.player.host.now=now
            this.meter?.beginFrame(this.player.paint)
            const passes=this.player.paint.passes
            this.player.frame(Math.min(this.policy.maxDelta,elapsed),this.sleeping?elapsed:Math.min(this.policy.maxDelta,elapsed))
            this.last=now
            this.atlas.end(now)
            if(this.atlas.failed)throw Error('媒体加载失败')
            if(!this.painted&&!this.atlas.waiting){this.painted=true;this.notify('')}
            const wait=this.changed?0:this.player.delay()
            this.sleeping=wait>0
            this.meter?.tick(now,this.clock.fps,this.sleeping?'休眠':'运行',passes!==this.player.paint.passes,
                this.sleeping,!!this.player.bottom)
            if(!this.sleeping){
                this.clock.advance(now)
                this.clock.scheduleFrame(this.canvas,token,this)
            }else if(Number.isFinite(wait)){
                this.timer=setTimeout(()=>{if(token===this.generation)this.wake('定时')},wait*1000)
            }
        }catch(error){this.fail(error)}
        finally{this.drawing=false}
    }
    // 卡面使用宿主确认的点击。落地页按单指跟踪，二指和切后台均取消原触点。
    click(event){
        if(!this.face)return
        this.input('start',event)
        this.input('end',event)
    }
    touch(type,event){if(!this.face)this.input(type,event)}
    input(type,event){
        if(!this.playing||!this.painted)return
        try{
            if(type==='cancel'||event.touches?.length>1)return this.cancel()
            const t=event.changedTouches?.[0]??event.touches?.[0]
            const x=t?.x??((t?.clientX??t?.pageX??event.detail?.x)-(this.rect.left||0))
            const y=t?.y??((t?.clientY??t?.pageY??event.detail?.y)-(this.rect.top||0))
            if(!Number.isFinite(x)||!Number.isFinite(y))return this.cancel()
            const id=t?.identifier??0
            if(type==='start'){this.cancel();this.audio.unlocked=true}
            else if(this.press?.id!==id)return this.cancel()
            this.press=type==='end'?undefined:{x,y,id}
            this.wake('触摸')
            this.player.touch(type,x,y,id)
        }catch(error){this.fail(error)}
    }
    cancel(){
        const p=this.press
        this.press=undefined
        if(p)this.player.touch('cancel',p.x,p.y,p.id)
    }
    pause(){
        this.unwatch?.()
        this.unwatch=undefined
        this.generation++
        clearTimeout(this.timer)
        this.cancelFrame?.()
        this.cancelFrame=this.last=undefined
        this.sleeping=false
        this.running=false
        if(this.playing){
            this.playing=false
            this.audio?.visible(false)
            this.cancel()
            this.player?.events.emit('hide')
        }
    }
    fail(error){
        this.pause()
        console.warn('[Card]',error.message)
        this.notify(this.policy.copy.retry)
    }
    retry(){
        if(this.running)return
        this.painted=false
        this.atlas?.retry()
        this.notify(this.policy.copy.preparing)
        this.start()
    }
    release(){
        this.player?.host.gpu?.destroy()
        this.player?.destroy()
        this.audio?.destroy()
        this.atlas?.destroy()
        this.player=this.canvas=this.audio=this.atlas=undefined
        this.painted=false
    }
    dispose(){this.sdk.dispose();this.pause();this.release()}
    destroy(){this.binding.pending=undefined;this.active=this.mounted=false;this.dispose();this.api=undefined}
}
