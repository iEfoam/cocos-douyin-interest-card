// Creator 使用的二维节点子集。坐标保持 Creator 的 Y 轴向上，只有绘制和输入翻转。
export class Vec {
    constructor(...args){this.set(...args)}
    set(x=0,y=0,z=0,w=0){
        if(typeof x==='object')return this.set(x.x,x.y,x.z,x.w)
        Object.assign(this,{x,y,z,w});return this
    }
    clone(){return new Vec(this)}
    subtract(p){this.x-=p.x;this.y-=p.y;return this}
    add(p){this.x+=p.x;this.y+=p.y;return this}
    length(){return Math.hypot(this.x,this.y)}
}
export class Rect {
    constructor(x,y,width,height){Object.assign(this,{x,y,width,height})}
    get xMin(){return this.x}
    get yMin(){return this.y}
    get xMax(){return this.x+this.width}
    get yMax(){return this.y+this.height}
    contains(v){return v.x>=this.x&&v.x<=this.xMax&&v.y>=this.y&&v.y<=this.yMax}
}
// 屏幕安全区先与实测画布相交。导航已占位时 rect.top 已经包含该高度，
// 只有全屏背景模式才传入画布内部的导航遮挡高度。
export class SafeViewport {
    static measure(rect,info,previous=0){
        const {width,height,left=0,top=0}=rect
        const measured=Number(rect.navHeight)
        const navHeight=measured>0&&measured<height?measured:previous>0&&previous<height?previous:0
        const safe=info.safeArea
        const inset=n=>Number.isFinite(n)?Math.max(0,n):0
        const insets={
            left:inset(safe?.left-left),right:inset(left+width-safe?.right),
            top:Math.max(navHeight,inset(safe?.top-top)),bottom:inset(top+height-safe?.bottom)
        }
        if(insets.left+insets.right>=width)insets.left=insets.right=0
        if(insets.top+insets.bottom>=height){insets.top=navHeight;insets.bottom=0}
        return {navHeight,insets}
    }
    // 返回以可见区域中心为原点的父节点局部坐标，间距使用宿主逻辑像素。
    static vertical(height,unit,insets={},gap=0){
        const {top=0,bottom=0}=insets
        return {top:(height/2-top-gap)/unit,center:(bottom-top)/(2*unit),
            half:Math.max(0,(height-top-bottom)/2-gap)/unit}
    }
}
export class Size { constructor(width,height){Object.assign(this,{width,height})} }
export class Color {
    constructor(...args){this.set(...args)}
    set(r=255,g=255,b=255,a=255){Object.assign(this,{r,g,b,a});return this}
    clone(){return new Color(this.r,this.g,this.b,this.a)}
    get css(){return 'rgba('+[this.r,this.g,this.b,this.a/255].join(',')+')'}
    static get WHITE(){return new Color()}
}
export class Events {
    listeners=[]
    on(key,fn,target,capture=false){this.listeners.push({key,fn,target,capture})}
    targetOff(target){this.listeners=this.listeners.filter(l=>l.target!==target)}
    off(key,fn,target){this.listeners=this.listeners.filter(l=>l.key!==key||l.fn!==fn||l.target!==target)}
    emit(key,value,capture=false){for(const l of this.listeners)if(l.key===key&&l.capture===capture)l.fn.call(l.target,value)}
}
export class CardComponent {
    // 只冻结本组件的更新回调，事件和独立定时任务仍可解除冻结。
    cardUpdatesPaused=false
    enabled=true
    isValid=true
    tasks=[]
    getComponent(k){return this.node.getComponent(k)}
    addComponent(k){return this.node.addComponent(k)}
    getComponentInChildren(k){return this.node.getComponentsInChildren(k)[0]??null}
    getComponentsInChildren(k){return this.node.getComponentsInChildren(k)}
    schedule(fn,interval=0){this.tasks.push({fn,interval,left:interval,since:this.node?.wake?Date.now():undefined});this.node?.wake?.()}
    scheduleOnce(fn,delay=0){this.tasks.push({fn,left:delay,since:this.node?.wake?Date.now():undefined});this.node?.wake?.()}
    unschedule(fn){this.tasks=this.tasks.filter(t=>t.fn!==fn)}
    unscheduleAllCallbacks(){this.tasks=[]}
    step(dt,now){
        for(const t of this.tasks){
            // 长时间停帧之后新注册的任务不能扣掉注册前的时间。
            const elapsed=t.since!=null&&now!=null?Math.min(dt,Math.max(0,now-t.since)/1000):dt
            t.since=undefined
            if((t.left-=elapsed)>0)continue
            if(t.interval!==undefined)t.left=t.interval
            else this.unschedule(t.fn)
            t.fn.call(this)
        }
    }
}
export class Node extends Events {
    static EventType={TOUCH_START:'start',TOUCH_MOVE:'move',TOUCH_END:'end',TOUCH_CANCEL:'cancel',TRANSFORM_CHANGED:'transform'}
    children=[]
    components=new Map()
    isValid=true
    active=true
    angle=0
    position=new Vec()
    scale=new Vec(1,1,1)
    constructor(name){super();this.name=name}
    get activeInHierarchy(){return this.active&&(!this.parent||this.parent.activeInHierarchy)}
    get parent(){return this.owner}
    set parent(p){
        if(p===this.owner)return
        this.owner?.wake?.();p?.wake?.()
        if(this.owner)this.owner.children.splice(this.getSiblingIndex(),1)
        this.owner=p
        if(p)p.children.push(this)
    }
    setParent(p){this.parent=p}
    removeFromParent(){this.parent=null}
    getSiblingIndex(){return this.parent?.children.indexOf(this)??0}
    setSiblingIndex(i){
        if(!this.parent)return
        this.parent.wake?.()
        const all=this.parent.children
        all.splice(this.getSiblingIndex(),1);all.splice(i<0?all.length:i,0,this)
    }
    setScale(...args){this.scale.set(...args)}
    setPosition(...args){this.position.set(...args);if(this.listeners.length)this.emit('transform')}
    getChildByName(name){return this.children.find(n=>n.name===name)}
    getChildByPath(name){return name.split('/').reduce((n,k)=>n?.getChildByName(k),this)}
    getComponent(k){return this.components.get(k)??null}
    addComponent(k){
        // Creator 的渲染组件依赖 UITransform，动态彩带等节点没有场景序列化的尺寸组件。
        if(k===UITransform&&this.box)return this.box
        if(k.requiresTransform&&!this.box)this.addComponent(UITransform)
        this.wake?.()
        const c=new k();c.node=this;this.components.set(k,c)
        if(k===UITransform)this.box=c
        return c
    }
    getComponentsInChildren(k){
        const out=this.components.has(k)?[this.components.get(k)]:[]
        for(const n of this.children)out.push(...n.getComponentsInChildren(k))
        return out
    }
    // 逐层换算，包含 RG 旋转和翻面，避免视觉位置与手势命中漂移。
    local(p,out=new Vec()){
        if(this.parent)this.parent.local(p,out);else out.set(p)
        const x=out.x-this.position.x,y=out.y-this.position.y,a=this.angle*Math.PI/180
        return out.set((x*Math.cos(a)+y*Math.sin(a))/this.scale.x,(y*Math.cos(a)-x*Math.sin(a))/this.scale.y)
    }
    world(p,out=new Vec()){
        const x=p.x*this.scale.x,y=p.y*this.scale.y,a=this.angle*Math.PI/180
        out.set(x*Math.cos(a)-y*Math.sin(a)+this.position.x,x*Math.sin(a)+y*Math.cos(a)+this.position.y)
        return this.parent?this.parent.world(out,out):out
    }
    get worldPosition(){return this.world(new Vec())}
    get worldScale(){const v=this.parent?.worldScale??new Vec(1,1,1);v.x*=this.scale.x;v.y*=this.scale.y;return v}
    destroy(){
        this.isValid=false;this.parent=null;this.listeners=[]
        for(const n of this.children.slice())n.destroy()
        for(const c of this.components.values())c.release?.()
    }
}
export class UITransform extends CardComponent {
    width=0;height=0;anchorX=.5;anchorY=.5
    setAnchorPoint(x,y){this.anchorX=x;this.anchorY=y}
    setContentSize(w,h){if(typeof w==='object')return this.setContentSize(w.width,w.height);this.width=w;this.height=h}
    get contentSize(){return new Size(this.width,this.height)}
    convertToWorldSpaceAR(p,out){return this.node.world(p,out)}
    convertToNodeSpaceAR(p,out){return this.node.local(p,out)}
    // 关卡布局按父节点坐标测量，不能混入画布比例和祖先位移。
    getBoundingBox(){
        const {position,scale,angle}=this.node
        const rad=angle*Math.PI/180,c=Math.cos(rad),s=Math.sin(rad)
        const w=this.width*scale.x,h=this.height*scale.y
        const x=w*(.5-this.anchorX),y=h*(.5-this.anchorY)
        const width=Math.abs(w*c)+Math.abs(h*s),height=Math.abs(w*s)+Math.abs(h*c)
        return new Rect(position.x+x*c-y*s-width/2,position.y+x*s+y*c-height/2,width,height)
    }
    getBoundingBoxToWorld(){
        const a=this.node.world(new Vec(-this.width*this.anchorX,-this.height*this.anchorY))
        const b=this.node.world(new Vec(this.width*(1-this.anchorX),this.height*(1-this.anchorY)))
        return new Rect(Math.min(a.x,b.x),Math.min(a.y,b.y),Math.abs(a.x-b.x),Math.abs(a.y-b.y))
    }
    contains(p){
        const q=this.node.local(p)
        return q.x>=-this.anchorX*this.width&&q.x<=(1-this.anchorX)*this.width&&q.y>=-this.anchorY*this.height&&q.y<=(1-this.anchorY)*this.height
    }
}
export class Widget extends CardComponent {
    updateAlignment(){
        const n=this.node,b=n.box,p=n.parent?.box
        if(!p||!b)return
        const flags=this.alignFlags
        if((flags&5)===5)b.height=(p.height-this.top-this.bottom)/n.scale.y
        if((flags&40)===40)b.width=(p.width-this.left-this.right)/n.scale.x
        if(flags&4)n.position.y=-p.height*p.anchorY+this.bottom+b.anchorY*b.height*n.scale.y
        else if(flags&1)n.position.y=p.height*(1-p.anchorY)-this.top-(1-b.anchorY)*b.height*n.scale.y
    }
}
export class Button extends CardComponent {
    interactable=true
    static EventType={CLICK:'click'}
    static Transition={NONE:0,SCALE:3}
}
export class Label extends CardComponent {
    static requiresTransform=true
    color=new Color()
    static Overflow={SHRINK:2}
    static HorizontalAlign={CENTER:1}
    static VerticalAlign={CENTER:1}
}
export class UIOpacity extends CardComponent {opacity=255}
export class BlockInputEvents extends CardComponent {}
export class ProgressBar extends CardComponent {
    set progress(v){this.fraction=v;if(this.barSprite)this.barSprite.node.box.width=this.totalLength*v}
    get progress(){return this.fraction}
}
export class ScrollView extends CardComponent {
    static EventType={SCROLL_ENDED:'ended'}
    getMaxScrollOffset(){return new Vec(0,Math.max(0,this.content.box.height-this.node.box.height))}
    get top(){return this.node.box.height*(1-this.node.box.anchorY)-this.content.box.height*(1-this.content.box.anchorY)}
    getScrollOffset(){return new Vec(0,this.content.position.y-this.top)}
    scrollToOffset(p){this.content.setPosition(this.content.position.x,this.top+Math.min(this.getMaxScrollOffset().y,Math.max(0,p.y)))}
    scrollToTop(){this.scrollToOffset(new Vec())}
    scrollToBottom(){this.scrollToOffset(this.getMaxScrollOffset())}
    isAutoScrolling(){return false}
    isScrolling(){return !!this.drag}
    stopAutoScroll(){this.drag=false}
}
export class Clone {
    // 复制预制节点的显示状态，原节点的事件监听和运行中回调不复制。
    static node(source){
        const n=new Node(source.name)
        n.active=source.active;n.angle=source.angle;n.setPosition(source.position);n.setScale(source.scale)
        for(const [type,c] of source.components){
            const copy=n.addComponent(type)
            for(const k of Object.keys(c))if(!['node','tasks'].includes(k))copy[k]=c[k]?.clone?.()??c[k]
        }
        for(const child of source.children)Clone.node(child).parent=n
        return n
    }
}
