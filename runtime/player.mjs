import {FrameDamage} from './damage.mjs'
// 每个页面拥有独立的模块缓存和组件实例，先恢复跨节点引用，再触发生命周期。
import * as nodes from './nodes.mjs'
import * as display from './display.mjs'
const {Node,Vec,CardComponent,Button,Color,Widget,BlockInputEvents}=nodes
export class Player {
    refs=new Map()
    pending=[]
    clicks=[]
    modules=new Map()
    events=new nodes.Events()
    viewport=new nodes.Events()
    loaded=new Set()
    running=new Set()
    spare=new Set()
    damage=new FrameDamage()
    observed=new WeakSet()
    topologyDirty=true
    changed=()=>{
        this.topologyDirty=true
        this.host.wake()
    }
    started=new Set()
    constructor(host,data,scripts){
        this.host=host
        this.scripts=scripts
        this.paint=new display.CanvasRenderer(host.ctx,host.image,host.font)
        const size=data.tree.components.UITransform
        this.design=new nodes.Size(size.width,size.height)
        this.modules.set('cc',this.api())
        this.root=this.create(data.tree)
        if(host.cover)this.backgroundSprite=this.root.children[0]
        this.root.setPosition(size.width*size.anchorX,size.height*size.anchorY)
        for(const [c,props] of this.pending)
            for(const [name,v] of Object.entries(props))c[name]=this.value(v)
        for(const {n,target,method,custom} of this.clicks){
            const c=this.value(target)
            if(typeof c[method]!=='function')throw Error('按钮回调不存在 '+method)
            n.on('click',event=>c[method](event,custom))
        }
        this.resize(host.width,host.height)
        this.sync()
    }
    // 对没有 update 的脚本，异步属性变化也要能从停帧状态唤醒。仅观察渲染字段，
    // 不替换节点身份、不改原型，也不接管业务脚本字段。
    observe(obj,keys){
        if(!obj||typeof obj!=='object'||this.observed.has(obj)||!Object.isExtensible(obj))return
        this.observed.add(obj)
        for(const key of keys){
            let value=obj[key]
            const nested=this.nested(key)
            if(nested)this.observe(value,nested)
            if(Object.getOwnPropertyDescriptor(obj,key)?.configurable===false)continue
            Object.defineProperty(obj,key,{enumerable:true,configurable:true,get:()=>value,set:next=>{
                if(next===value)return
                value=next
                if(nested)this.observe(next,nested)
                if(key==='active'||key==='enabled')this.topologyDirty=true
                this.host.wake()
            }})
        }
    }
    nested(key){
        if(key==='position'||key==='scale')return ['x','y']
        if(key==='color'||key==='outlineColor'||key==='strokeColor'||key==='fillColor')return ['r','g','b','a']
    }
    watch(n){
        if(n.wake)return
        n.wake=this.changed
        this.observe(n,['angle','position','scale','active'])
        for(const child of n.children)this.watch(child)
    }
    watchComponent(c){
        if(this.observed.has(c))return
        const keys=['enabled','cardUpdatesPaused']
        if(c instanceof nodes.UITransform)keys.push('width','height','anchorX','anchorY')
        if(c instanceof nodes.UIOpacity)keys.push('opacity')
        if(c instanceof nodes.Label)keys.push('string','rankName','fontSize','lineHeight','color','outlineColor','outlineWidth','horizontalAlign','enableOutline')
        if(c instanceof display.Sprite)keys.push('spriteFrame','color','type','rankAvatar')
        if(c instanceof display.Graphics)keys.push('fillColor','strokeColor','lineWidth')
        this.observe(c,keys)
    }
    api(){
        const {storage,audio}=this.host
        return {...nodes,...display,Component:CardComponent,Vec2:Vec,Vec3:Vec,Vec4:Vec,
            _decorator:{ccclass:()=>type=>type,property:(...args)=>args.length>=2?undefined:()=>{}},
            instantiate:nodes.Clone.node,isValid:o=>!!o&&o.isValid!==false,
            view:Object.assign(this.viewport,{getDesignResolutionSize:()=>this.design,getVisibleSize:()=>this.visibleSize??this.design}),
            sys:{localStorage:storage,interestCard:this.host.sdk},game:this.events,Game:{EVENT_SHOW:'show',EVENT_HIDE:'hide'},
            JsonAsset:class {},AudioClip:class {},AudioSource:class extends CardComponent{
                volume=1
                // 宿主接管循环配乐。不能将循环请求降级为一次完整的单曲播放。
                loop=false
                play(){if(!this.loop&&this.clip)this.playOneShot(this.clip)}
                playOneShot(clip,scale=1){audio.play(clip.key,this.volume*scale,false)}
                stop(){if(this.clip&&!this.loop)audio.stop(this.clip.key)}
            }}
    }
    load(id){
        if(!this.modules.has(id)){
            const exports={}
            this.modules.set(id,exports)
            this.scripts[id](exports,key=>this.load(key))
        }
        return this.modules.get(id)
    }
    value(v){
        if(v==null||typeof v!=='object')return v
        if(Array.isArray(v))return v.map(x=>this.value(x))
        if(v.ref)return this.refs.get(v.ref)
        if(v.sprite)return new display.SpriteFrame(v.sprite)
        if(v.audio)return v.audio
        if(v.value){
            const p=v.value
            if(p.__type__==='cc.Color')return new Color(p.r,p.g,p.b,p.a)
            if(p.__type__==='cc.Size')return new nodes.Size(p.width,p.height)
            return new Vec(p)
        }
        return v
    }
    create(spec){
        const n=new Node(spec.name)
        this.refs.set(spec.id,n)
        n.setPosition(spec.x,spec.y)
        n.setScale(spec.sx,spec.sy,1)
        n.angle=spec.angle
        n.active=spec.active
        for(const row of spec.children)this.create(row).parent=n
        for(const [name,props] of Object.entries(spec.components)){
            const c=n.addComponent(nodes[name]??display[name])
            this.refs.set(spec.ids[name],c)
            Object.assign(c,props)
            for(const k of ['color','outlineColor'])if(props[k])c[k]=new Color(...props[k])
            if(props.frame)c.spriteFrame=new display.SpriteFrame(props.frame)
            if(props.barName){
                c.barSprite=n.getChildByName(props.barName)?.getComponent(display.Sprite)
                if(!c.barSprite)throw Error('进度条缺少直接子节点 '+spec.name)
                c.progress=props.progress
            }
        }
        for(const click of spec.clicks??[])this.clicks.push({n,...click})
        for(const {key,file,props,enabled} of spec.scripts){
            const classes=Object.values(this.load(file)).filter(k=>k?.prototype instanceof CardComponent)
            if(classes.length!==1)throw Error('挂载脚本需导出唯一 Component '+file)
            const c=n.addComponent(classes[0])
            c.enabled=enabled
            this.refs.set(key,c)
            this.pending.push([c,props])
        }
        return n
    }
    resize(w,h){
        this.damage.reset()
        this.baseDamage?.reset()
        const {width,height}=this.design
        // 双端共用原设计适配。长屏多出的空间交给原游戏布局，保留设计坐标原点。
        this.scale=Math.min(w/width,h/height)
        this.x=(w-width*this.scale)/2
        this.y=(h+height*this.scale)/2
        this.visibleSize=new nodes.Size(w/this.scale,h/this.scale)
        for(const widget of this.root.getComponentsInChildren(Widget))widget.updateAlignment()
        this.viewport.emit('canvas-resize')
        // 仅静态背景按可见区域等比覆盖。
        const bg=this.backgroundSprite,cover=this.host.cover
        if(cover&&bg?.isValid&&bg.parent===this.root){
            const factor=Math.max(w/cover.width,h/cover.height)/this.scale
            bg.setScale(cover.sx*factor,cover.sy*factor,1)
            bg.setPosition((w/2-this.x)/this.scale-width/2,(this.y-h/2)/this.scale-height/2,0)
        }
    }
    sync(){
        if(!this.topologyDirty)return
        this.topologyDirty=false
        const active=this.spare
        active.clear()
        const walk=n=>{
            this.watch(n)
            if(!n.active||!n.isValid)return
            for(const c of n.components.values()){
                this.watchComponent(c)
                if(!this.loaded.has(c)){
                    this.loaded.add(c)
                    c.onLoad?.()
                }
                if(c.enabled)active.add(c)
            }
            for(const child of n.children)walk(child)
        }
        walk(this.root)
        for(const c of this.running)if(!active.has(c))c.onDisable?.()
        for(const c of active)if(!this.running.has(c))c.onEnable?.()
        this.spare=this.running
        this.running=active
        for(const c of this.loaded)if(!c.node.isValid)this.release(c)
    }
    release(c){
        c.isValid=false
        c.unscheduleAllCallbacks()
        c.onDestroy?.()
        this.loaded.delete(c)
        this.started.delete(c)
    }
    frame(dt,timerDelta=dt){
        this.sync()
        for(const c of this.running){
            if(!this.started.has(c)){this.started.add(c);c.start?.()}
            c.step(timerDelta,this.host.now)
            if(!c.cardUpdatesPaused)c.update?.(dt)
        }
        for(const c of this.running)if(!c.cardUpdatesPaused)c.lateUpdate?.(dt)
        const {pixelRatio,width,height,atlas}=this.host
        const {paint,root,host}=this,w=Math.round(width*pixelRatio),h=Math.round(height*pixelRatio)
        const k=pixelRatio*this.scale,x=pixelRatio*this.x,y=pixelRatio*this.y
        const first=root.children[0]
        // 仅把原绘制顺序的第一棵子树放到底层，根本身含绘制或遮罩时不能跨层。
        if(host.backdrop&&first?.name===host.background&&!root.getComponent(display.Sprite)&&
            !root.getComponent(nodes.Label)&&!root.getComponent(display.Graphics)&&!root.getComponent(display.Mask)){
            if(this.bottom!==first){
                this.bottom=first
                this.baseDamage=new FrameDamage()
                this.basePath=new Map([[root,[first]]])
                this.baseNodes=new Set([first])
                this.damage.reset()
            }
            try{
                paint.ctx=host.backdrop
                paint.branches=this.basePath
                paint.present(this.baseDamage,root,w,h,k,k,x,y,atlas.revision)
                paint.exclude=this.baseNodes
            }catch{
                host.backdrop=undefined
                this.damage.reset()
            }finally{paint.ctx=host.ctx;paint.branches=undefined}
        }
        if(this.bottom&&!paint.exclude){
            this.bottom=this.basePath=this.baseNodes=this.baseDamage=undefined
            this.damage.reset()
            host.backdrop?.clearRect(0,0,w,h)
        }
        // GPU 层仅接管最下方连续精灵子树。文字、路径或遮罩留给原渲染器。
        const gpu=host.gpu
        if(gpu){
            const prefix=this.spritePrefix??=[]
            prefix.length=0
            if(!gpu.failed&&!root.getComponent(display.Sprite)&&!root.getComponent(nodes.Label)&&
                !root.getComponent(display.Graphics)&&!root.getComponent(display.Mask)){
                for(const n of root.children){
                    if(!n.active||!n.isValid||paint.exclude?.has(n))continue
                    if(n.getComponent(nodes.Label)?.enabled||n.getComponent(display.Mask)?.enabled||
                        n.getComponent(display.Graphics)?.enabled||n.getComponent(display.Sprite)?.rankAvatar||n.getComponent(display.Sprite)?.spriteFrame?.panel)break
                    prefix.push(n)
                    // 一个容器内可能带有文字。留在下一层的节点不跨过容器合批。
                    if(n.children.length)break
                }
            }
            const target=prefix[0]
            const active=gpu.present(paint,root,target?[target]:null,w,h,k,k,x,y,atlas.revision,prefix)
            if(active){
                paint.exclude=new Set(paint.exclude)
                for(const n of prefix)paint.exclude.add(n)
            }
            if(this.gpuTarget!==(active?target:null)){
                this.damage.reset()
                this.gpuTarget=active?target:null
            }
        }
        try{paint.present(this.damage,root,w,h,k,k,x,y,atlas.revision)}
        finally{paint.exclude=undefined}
    }
    // 未知脚本不能跳过逻辑更新。只有定时任务时，直接睡到下一个期限。
    delay(){
        let left=Infinity
        for(const c of this.running){
            if(!c.cardUpdatesPaused&&(c.update||c.lateUpdate))return 0
            for(const task of c.tasks)left=Math.min(left,task.left)
        }
        return Math.max(0,left)
    }
    // 命中测试按绘制顺序反向遍历，拖动过程中保留最初触点目标。
    hit(n,p){
        if(!n.active||!n.isValid)return
        const inside=n.box?.contains(p)
        if(n.getComponent(display.Mask)?.enabled&&!inside)return
        for(let i=n.children.length-1;i>=0;i--){
            const found=this.hit(n.children[i],p)
            if(found)return found
        }
        if(inside&&(n.listeners.some(l=>['start','move','end','cancel','click'].includes(l.key))||
            n.getComponent(Button)?.enabled||n.getComponent(BlockInputEvents)?.enabled))return n
    }
    touch(type,x,y,id){
        const p=new Vec((x-this.x)/this.scale,(this.y-y)/this.scale)
        if(type==='start')this.target=this.hit(this.root,p)
        const target=this.target
        if(!target)return
        const chain=[]
        for(let n=target;n;n=n.parent)chain.push(n)
        const e={type,target,getID:()=>id,getUILocation:()=>p.clone(),getLocation:()=>p.clone(),
            getUIDelta:()=>p.clone().subtract(this.prev??p),stopPropagation(){this.propagationStopped=true}}
        for(const capture of [true,false]){
            for(const n of capture?[...chain].reverse():chain){
                if(e.propagationStopped)break
                e.currentTarget=n
                n.emit(type,e,capture)
            }
        }
        this.prev=p
        if(type==='end'||type==='cancel'){
            this.target=this.prev=undefined
            if(type==='end'&&target.activeInHierarchy&&target.isValid&&target.box.contains(p)){
                const button=target.getComponent(Button)
                if(!button||button.enabled&&button.interactable)target.emit('click',button??e)
            }
        }
    }
    destroy(){
        for(const c of this.running)c.onDisable?.()
        for(const c of this.loaded)this.release(c)
        this.root.destroy()
        this.refs.clear()
        this.modules.clear()
    }
}
