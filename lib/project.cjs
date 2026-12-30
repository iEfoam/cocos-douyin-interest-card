// 只解析所选 Canvas 内的对象。每个 Prefab 实例拥有独立引用表。
const SceneSource=require('./scene.cjs')
const Scripts=require('./scripts.cjs')
const builtins=new Set('Label Sprite UITransform UIOpacity Widget Button BlockInputEvents Graphics Mask ProgressBar'.split(' '))
module.exports=class Project extends SceneSource {
    types=new Map()
    refs=new Set()
    pending=[]
    scopes=new WeakMap()
    count=0
    constructor(root,ts){
        super(root)
        this.code=new Scripts(this.root,ts)
        for(const [uuid,{asset}] of this.meta){
            if(!asset.endsWith('.ts'))continue
            this.types.set(uuid,asset)
            const hex=uuid.replace(/-/g,'')
            if(!/^[0-9a-f]{32}$/i.test(hex))continue
            const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
            let id=hex.slice(0,5)
            for(let i=5;i<32;i+=3){
                const v=parseInt(hex.slice(i,i+3),16)
                id+=alphabet[v>>6]+alphabet[v&63]
            }
            this.types.set(id,asset)
        }
    }
    binding(v,scope){
        if(v===null||typeof v!=='object')return v
        if(Array.isArray(v))return v.map(x=>this.binding(x,scope))
        if(Number.isInteger(v.__id__)){
            const ref=scope+':'+v.__id__
            this.pending.push(ref)
            return {ref}
        }
        const asset=this.meta.get(v.__uuid__)?.asset
        if(asset?.endsWith('.json'))return {json:this.read(asset)}
        if(asset&&/\.(wav|mp3|m4a)$/i.test(asset))return {audio:this.ref(v)}
        if(this.meta.get(v.__uuid__)?.m.importer==='sprite-frame')return {sprite:this.ref(v)}
        if(['cc.Color','cc.Vec2','cc.Vec3','cc.Size'].includes(v.__type__))return {value:v}
        throw Error('不支持的属性 '+JSON.stringify(v).slice(0,100))
    }
    skip(c,n){
        const t=c.__type__
        if(this.types.has(t))return true
        if(!t.startsWith('cc.')||!builtins.has(t.slice(3)))throw Error(n._name+' 未适配组件 '+t)
        if(c._customMaterial||c._font||
            t==='cc.Sprite'&&c._type>1||t==='cc.Mask'&&c._type!==0||c._inverted)
            throw Error(n._name+' 请适配材质、字体或渲染模式 '+t)
        return false
    }
    // 编辑器的 ClickEvent 指向目标节点和脚本类 ID，先解析成实例内组件引用。
    click(a,raw,scope,name){
        const event=a[raw.__id__]??raw
        const target=a[event.target?.__id__]
        const ref=target?._components.find(r=>a[r.__id__].__type__===event._componentId)
        if(!ref||!event.handler||!this.types.has(event._componentId))throw Error(name+' 无法定位按钮回调')
        return {target:this.binding(ref,scope),method:event.handler,custom:event.customEventData??''}
    }
    node(a,n){
        if(!n._children){
            const pref=a[n._prefab?.__id__],instance=a[pref?.instance?.__id__]
            if(!instance||instance.mountedChildren?.length||instance.mountedComponents?.length||instance.removedComponents?.length)
                throw Error('不支持的 Prefab 结构或增删覆盖 '+(n._name??''))
            if(++this.depth>32)throw Error('Prefab 嵌套过深')
            const result=super.node(a,n)
            this.depth--
            return result
        }
        if(!this.scopes.has(a))this.scopes.set(a,{id:this.count++,index:new Map(a.map((o,i)=>[o,i]))})
        const {id,index}=this.scopes.get(a)
        const row=super.node(a,n)
        row.id=id+':'+(index.get(n)??1)
        this.refs.add(row.id)
        row.scripts=[]
        row.ids={}
        for(const r of n._components){
            const c=a[r.__id__],type=c.__type__,key=id+':'+r.__id__
            if(type==='cc.Canvas')continue
            this.refs.add(key)
            if(!this.types.has(type)){
                const name=type.slice(3)
                if(row.ids[name])throw Error(n._name+' 重复组件 '+type)
                if(name==='Button')row.clicks=(c.clickEvents??c._clickEvents??[]).map(x=>this.click(a,x,id,n._name))
                row.ids[name]=key
                continue
            }
            const file=this.code.add(this.types.get(type))
            if(row.scripts.some(s=>s.file===file))throw Error(n._name+' 同一脚本挂载多次 '+file)
            const props={}
            for(const [k,v] of Object.entries(c)){
                if(['__type__','_name','_objFlags','__editorExtras__','node','_enabled','__prefab','_id'].includes(k))continue
                props[k]=this.binding(v,id)
            }
            row.scripts.push({key,file,props,enabled:c._enabled!==false})
        }
        return row
    }
    load(config){
        this.depth=0
        const a=this.read(config.scene)
        const roots=a.filter(x=>x.__type__==='cc.Canvas').map(c=>a[c.node.__id__])
            .filter(n=>!config.canvas||n._name===config.canvas)
        if(roots.length!==1)throw Error('请指定唯一的 Canvas 节点名，匹配数 '+roots.length)
        const tree=this.node(a,roots[0])
        for(const ref of this.pending)if(!this.refs.has(ref))throw Error('无法解析跨场景或 Prefab 引用 '+ref)
        const size=tree.components.UITransform
        if(!(size?.width>0&&size.height>0))throw Error('Canvas 缺少有效设计尺寸')
        return {tree,assets:[...this.media.keys()],scripts:this.code.emit()}
    }
}
