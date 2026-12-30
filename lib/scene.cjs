// 读取 Creator 的序列化节点与子资源。禁止沿目录链接扫描工程外文件。
const fs=require('node:fs'),path=require('node:path')
module.exports=class SceneSource {
    *files(dir,exclude){
        for(const entry of fs.readdirSync(path.join(this.root,dir),{withFileTypes:true})){
            const file=dir+'/'+entry.name
            if(entry.isDirectory()&&!exclude.includes(file))yield* this.files(file,exclude)
            else if(entry.isFile()&&file.endsWith('.meta'))yield file
        }
    }
    skip(){return false}
    meta = new Map()
    media = new Map()
    frames = new Map()
    read(name) {
        const file=path.join(this.root,name)
        if(!file.startsWith(this.root+path.sep+'assets'+path.sep)||fs.realpathSync(file)!==file)throw Error('素材路径异常 '+name)
        return JSON.parse(fs.readFileSync(file,'utf8'))
    }
    constructor(root,exclude=[]) {
        this.root=fs.realpathSync(root)
        for (const file of this.files('assets',exclude)) {
            const asset = file.slice(0,-5), m = this.read(file)
            this.meta.set(m.uuid,{asset,m})
            for (const part of Object.values(m.subMetas || {})) this.meta.set(part.uuid,{asset,m:part})
        }
    }
    ref(ref) {
        if (!ref) return null
        const id = ref.__uuid__
        // Creator 内置白底面板，只用节点的颜色与透明度。
        if(id==='b730527c-3233-41c2-aaf7-7cdab58f9749@f9941')return {panel:true}
        if (this.frames.has(id)) return this.frames.get(id)
        const info=this.meta.get(id)
        if (!info) throw Error('素材未登记 '+id)
        const {m,asset}=info, data=m.userData||{}
        const target=m.importer==='sprite-frame'?this.meta.get(data.imageUuidOrDatabaseUri).asset:asset
        const name=path.parse(asset).name
        if (asset.endsWith('.mtl')) return {material:name}
        const original=this.meta.get(this.read(target+'.meta').uuid).m
        const desc=Object.values(original.subMetas||{}).find(x=>x.importer==='sprite-frame')?.userData
        const key=this.media.get(target)??this.media.size
        this.media.set(target,key)
        if(data.rotated)throw Error('需适配旋转图集 '+asset)
        const value={key,name,width:desc?.rawWidth,height:desc?.rawHeight}
        if(!desc && target.endsWith('.webp')){
            const header=fs.readFileSync(path.join(this.root,target))
            if(header.toString('ascii',12,16)!=='VP8X')throw Error('需核对 WebP 尺寸 '+target)
            value.width=header.readUIntLE(24,3)+1
            value.height=header.readUIntLE(27,3)+1
        }
        if(m.importer==='sprite-frame') {
            value.crop=[data.trimX,data.trimY,data.width,data.height]
            value.caps=[data.borderLeft,data.borderTop,data.borderRight,data.borderBottom]
        }
        this.frames.set(id,value)
        return value
    }
    node(a,n) {
        if (!n._children) {
            const pref=a[n._prefab.__id__], instance=a[pref.instance.__id__]
            const b=this.read(this.meta.get(pref.asset.__uuid__).asset)
            const base={...b[1]}
            for(const p of instance.propertyOverrides??[]) {
                const {propertyPath:[key],value}=a[p.__id__]
                if(!['_active','_lpos','_name'].includes(key))throw Error('未知覆盖 '+key)
                base[key]=value
            }
            return this.node(b,base)
        }
        const node={name:n._name,active:n._active,x:n._lpos.x,y:n._lpos.y,sx:n._lscale.x,sy:n._lscale.y,
            angle:n._euler.z,children:n._children.map(r=>a[r.__id__]).filter(c=>c._name!=='Camera').map(c=>this.node(a,c)),components:{}}
        for(const r of n._components) {
            const c=a[r.__id__], type=c.__type__.replace('cc.','')
            if(type==='Canvas'||this.skip(c,n,a))continue
            const props=node.components[type]={}
            for(const k of ['enabled','interactable','opacity','string','fontSize','lineHeight','horizontalAlign','verticalAlign','enableWrapText','enableOutline','outlineWidth','type','alignFlags','top','bottom','left','right','totalLength','progress','fillRange','fillStart','fillType']) {
                if(c['_'+k]!==undefined)props[k]=c['_'+k]
            }
            for(const k of ['color','outlineColor'])if(c['_'+k]) {
                const {r,g,b,a}=c['_'+k];props[k]=[r,g,b,a]
            }
            if(c._contentSize)Object.assign(props,{width:c._contentSize.width,height:c._contentSize.height,anchorX:c._anchorPoint.x,anchorY:c._anchorPoint.y})
            if(c._spriteFrame)props.frame=this.ref(c._spriteFrame)
            if(c._customMaterial)props.material=this.ref(c._customMaterial).material
            if(c._content)props.contentName=a[c._content.__id__]._name
            if(c._barSprite)props.barName=a[a[c._barSprite.__id__].node.__id__]._name
            if(c.bounceDuration)props.bounceDuration=c.bounceDuration
        }
        return node
    }
}
