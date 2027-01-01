import {CardComponent,Color,Rect,UIOpacity,Label} from './nodes.mjs'

// RG 脚本仍然独立采样材质参数。画布只跟踪本实例的参数，不修改源纹理。
export class Material {
    values={}
    constructor(name){this.name=name;this.effectAsset=name}
    initialize(props){Object.assign(this,props)}
    copy(src){if(src){Object.assign(this,src);this.values={...src.values}}}
    clone(){const m=new Material();m.copy(this);return m}
    setProperty(name,value){this.values[name]=value.clone?.()??value}
    destroy(){this.values={}}
}
export class Texture2D {
    static PixelFormat={RGBA8888:0}
    static Filter={NEAREST:0}
    reset(data){Object.assign(this,data)}
    setFilters(min,mag){this.filters=[min,mag]}
    uploadData(bytes){this.pixels=bytes}
    destroy(){this.pixels=null}
}
export class SpriteFrame {
    constructor(ref){
        if(!ref)return
        this.name=ref.name
        this.panel=ref.panel
        if(ref.panel)return
        this.texture=ref
        this.rect=new Rect(...ref.crop)
        ;[this.insetLeft,this.insetTop,this.insetRight,this.insetBottom]=ref.caps
    }
    reset(data){Object.assign(this,data)}
    destroy(){this.texture=null}
}
export class Sprite extends CardComponent {
    static requiresTransform=true
    color=new Color()
    static SizeMode={CUSTOM:0}
    static Type={SLICED:1}
    getMaterialInstance(){return this.customMaterial??=new Material()}
}
export class Graphics extends CardComponent {
    static requiresTransform=true
    ops=[]
    fillColor=new Color()
    strokeColor=new Color()
    lineWidth=1
    rect(x,y,w,h){this.ops.push(['rect',x,-y,w,-h])}
    circle(x,y,r){this.ops.push(['arc',x,-y,r,0,2*Math.PI])}
    clear(){this.ops=[];this.node?.wake?.()}
    moveTo(x,y){this.ops.push(['moveTo',x,-y])}
    lineTo(x,y){this.ops.push(['lineTo',x,-y])}
    bezierCurveTo(x,y,u,v,a,b){this.ops.push(['bezierCurveTo',x,-y,u,-v,a,-b])}
    close(){this.ops.push(['closePath'])}
    fill(){this.mode='fill';this.node?.wake?.()}
    stroke(){this.mode='stroke';this.node?.wake?.()}
    trace(ctx){ctx.beginPath();for(const [key,...args] of this.ops)ctx[key](...args)}
}
export class Mask extends CardComponent {
    static requiresTransform=true
    static Type={GRAPHICS_STENCIL:3}
    set type(v){this.kind=v;if(v===Mask.Type.GRAPHICS_STENCIL&&!this.node.getComponent(Graphics))this.node.addComponent(Graphics)}
}

// 不读回像素。使用源场景的遮罩、九宫格、字体、透明度和 RG 相对变换。
export class CanvasRenderer {
    portraits=new Map()
    portrait(url){
        if(!url||!this.rankImage)return
        if(this.portraits.has(url))return this.portraits.get(url)
        if(this.portraits.size>=this.rankLimit)this.portraits.delete(this.portraits.keys().next().value)
        try{
            const image=this.rankImage()
            this.portraits.set(url,null)
            image.onload=()=>{
                if(!this.portraits.has(url)||!image.width||!image.height)return
                this.portraits.set(url,image)
                this.refreshRank()
            }
            image.onerror=()=>{}
            image.src=url
        }catch{this.portraits.set(url,null)}
    }

    passes=0
    get ctx(){return this.context}
    set ctx(value){
        this.context=value
        // 改写画布尺寸会重置采样状态。前景、底图和离屏缓存重新绑定时统一恢复。
        if(!value)return
        try{if(value.imageSmoothingEnabled===false)value.imageSmoothingEnabled=true}
        catch{/* 宿主将平滑开关设为只读时仍可单独尝试质量选项 */}
        try{
            if('imageSmoothingQuality' in value&&value.imageSmoothingQuality!=='high')
                value.imageSmoothingQuality='high'
        }catch{/* 旧宿主可能只支持默认插值 */}
    }
    constructor(ctx,images,font){Object.assign(this,{ctx,images,font});this.resetText()}
    resetText(){this.metrics=new WeakMap()}
    // 一层画布独立保留一份状态。遮罩和无法安全界定的材质发生变化时重绘整层。
    scan(damage,n,a,b,c,d,x,y,alpha=1){
        if(!n.active||!n.isValid||this.exclude?.has(n))return
        const opacity=n.getComponent(UIOpacity)?.opacity??255
        const {x:sx,y:sy}=n.scale
        if(!opacity||!sx||!sy)return
        const p=n.position
        x+=a*p.x-c*p.y
        y+=b*p.x-d*p.y
        if(n.angle){
            const angle=-n.angle*Math.PI/180,cos=Math.cos(angle),sin=Math.sin(angle)
            const e=a*cos+c*sin,f=b*cos+d*sin
            c=c*cos-a*sin;d=d*cos-b*sin
            a=e;b=f
        }
        a*=sx;b*=sx;c*=sy;d*=sy
        alpha*=opacity/255
        if(n.box){
            const sp=n.getComponent(Sprite),l=n.getComponent(Label),g=n.getComponent(Graphics)
            const f=this.skipSprite!==n&&sp?.enabled&&sp.spriteFrame,mask=n.getComponent(Mask)?.enabled
            const label=l?.enabled&&l.string,layer=this.layer?.node===n
            if(f||label||mask||g?.enabled&&g.ops.length||layer){
                const row=damage.state(n)
                row.source=undefined
                row.put(alpha);row.put(mask);row.put(layer);row.put(f)
                let pad=0,unbounded=!!mask
                if(f){
                    const r=f.rect
                    row.put(f.texture?.key);row.put(r?.x);row.put(r?.y);row.put(r?.width);row.put(r?.height)
                    row.put(f.insetLeft);row.put(f.insetRight);row.put(f.insetTop);row.put(f.insetBottom)
                    row.color(sp.color);row.put(sp.type);row.put(sp.rankAvatar)
                    if(!f.panel)row.source=this.keep(sp,f,row)
                    pad=this.materialState(row,sp)||0
                }
                row.put(label)
                if(label){
                    row.put(l.rankName);row.put(l.fontSize);row.put(l.lineHeight);row.put(l.horizontalAlign);row.color(l.color)
                    row.put(l.enableOutline);row.color(l.outlineColor);row.put(l.outlineWidth)
                    pad=Math.max(pad,l.fontSize+(l.outlineWidth||0))
                }
                if(g?.enabled&&g.ops.length){
                    unbounded=true
                    row.put(g.mode);row.color(g.strokeColor);row.color(g.fillColor);row.put(g.lineWidth)
                    for(const op of g.ops)for(const value of op)row.put(value)
                }
                damage.commit(row,n.box,a,b,c,d,x,y,pad,unbounded)
                if(layer)return
            }
        }
        for(const child of this.branches?.get(n)??n.children)this.scan(damage,child,a,b,c,d,x,y,alpha)
    }
    keep(sp,frame){return this.images(frame.texture.key)}
    materialState(){return false}
    // 首次、尺寸或字体变化强制全画。局部重绘仍按原层级回放所有相交节点，保留透明叠加。
    present(damage,root,width,height,sx,sy,x,y,revision){
        const ctx=this.ctx
        const meter=this.meter,start=meter?.now()
        damage.begin(width,height,revision,this.metrics,this.layer)
        this.scan(damage,root,sx,0,0,sy,x,y)
        const repaint=damage.finish(),scanned=meter?.now()
        if(meter){
            meter.scan+=scanned-start
            meter.changed+=damage.changes
        }
        if(!repaint)return false
        this.passes++
        this.damage=damage
        ctx.save()
        try{
            damage.clear(ctx)
            ctx.translate(x,y)
            ctx.scale(sx,sy)
            this.draw(root)
        }catch(error){
            damage.reset()
            throw error
        }finally{
            ctx.restore()
            this.damage=undefined
            if(meter)meter.draw+=meter.now()-scanned
        }
        return true
    }
    // 普通容器只累加平移和缩放。遇到旋转、裁切、翻面等局部坐标操作才压画布栈。
    draw(n,tx=0,ty=0,sx=1,sy=1){
        if(!n.active||!n.isValid)return
        if(this.exclude?.has(n))return
        // scan 已保活全部纹理。无相交区域的叶子可在组件查找、矩阵和材质运算前返回。
        const leaf=this.damage&&!n.children.length
        if(leaf&&!this.damage.visible(n))return
        const c=this.ctx,b=n.box,opacity=n.getComponent(UIOpacity)?.opacity??255
        if(!opacity||!n.scale.x||!n.scale.y)return
        const sp=n.getComponent(Sprite),label=n.getComponent(Label)
        const mask=n.getComponent(Mask),g=n.getComponent(Graphics)
        const frame=this.skipSprite!==n&&sp?.enabled&&sp.spriteFrame,material=sp?.customMaterial
        if(c.unsupported&&(mask?.enabled||g?.enabled&&g.ops.length||label?.enabled&&label.string||frame?.panel||this.layer?.node===n))
            throw c.unsupported
        const local=n.angle||n.scale.x<0||n.scale.y<0||opacity!==255||mask?.enabled||g?.enabled||
            (label?.enabled&&label.string)||(frame&&(frame.panel||sp.type===Sprite.Type.SLICED||
            this.localSprite(sp,material)))
        tx+=n.position.x*sx;ty-=n.position.y*sy
        if(local){
            c.save()
            c.translate(tx,ty)
            if(n.angle){
                if(sx!==1||sy!==1)c.scale(sx,sy)
                c.rotate(-n.angle*Math.PI/180)
                sx=sy=1
            }
            sx*=n.scale.x;sy*=n.scale.y
            if(sx!==1||sy!==1)c.scale(sx,sy)
            if(opacity!==255)c.globalAlpha*=opacity/255
            tx=ty=0;sx=sy=1
        }else{sx*=n.scale.x;sy*=n.scale.y}
        if(b){
            const w=b.width*sx,h=b.height*sy,x=tx-w*b.anchorX,y=ty-h*(1-b.anchorY)
            if(mask?.enabled){
                if(g?.ops.length)g.trace(c)
                else {c.beginPath();c.rect(x,y,w,h)}
                c.clip()
            }else if(g?.enabled&&g.ops.length&&g.mode==='fill'){
                g.trace(c);c.fillStyle=g.fillColor.css;c.fill()
            }else if(g?.enabled&&g.ops.length&&g.mode==='stroke'){
                g.trace(c);c.strokeStyle=g.strokeColor.css;c.lineWidth=g.lineWidth;c.stroke()
            }
            if((frame||label)&&(leaf||!this.damage||this.damage.visible(n))){
                if(frame&&w>0&&h>0)this.sprite(sp,x,y,w,h,this.damage?.rows.get(n))
                if(label?.enabled&&label.string)this.label(label,x,y,w,h)
            }
            if(this.layer?.node===n){
                try{
                    c.drawImage(this.layer.image,x,y,w,h)
                    if(local)c.restore()
                    return
                }catch{this.layer=this.surface=undefined}
            }
        }
        for(const child of this.branches?.get(n)??n.children)this.draw(child,tx,ty,sx,sy)
        if(local)c.restore()
    }
    localSprite(){return false}
    sprite(sp,x,y,w,h,row){
        const c=this.ctx,f=sp.spriteFrame
        if(sp.rankAvatar){
            const image=this.portrait(sp.rankAvatar)
            if(image){
                const edge=Math.min(image.width,image.height),size=Math.min(w,h)
                c.save()
                try{
                    c.beginPath();c.arc(x+w/2,y+h/2,size/2,0,Math.PI*2);c.clip()
                    c.drawImage(image,(image.width-edge)/2,(image.height-edge)/2,edge,edge,x+(w-size)/2,y+(h-size)/2,size,size)
                    return
                }catch{this.portraits.set(sp.rankAvatar,null)}finally{c.restore()}
            }
        }
        if(f.panel){c.fillStyle=sp.color.css;c.fillRect(x,y,w,h);return}
        const source=row?.source??this.images(f.texture.key)
        if(!source||!sp.color.a)return
        const r=f.rect,alpha=c.globalAlpha
        c.globalAlpha*=sp.color.a/255
        this.blit(source.image??source,sp,r,x,y,w,h)
        c.globalAlpha=alpha
    }
    blit(img,sp,r,x,y,w,h){
        const c=this.ctx,f=sp.spriteFrame,rect=f.rect
        if(sp.type===Sprite.Type.SLICED&&f.insetLeft+f.insetRight+f.insetTop+f.insetBottom>0){
            const axis=(start,size,src,len,l,r,scale)=>{
                const k=Math.min(1,size/(l+r||1))
                return [[start,start+l*k,start+size-r*k,start+size],[src,src+l*scale,src+len-r*scale,src+len]]
            }
            const [dx,sx]=axis(x,w,r.x,r.width,f.insetLeft,f.insetRight,r.width/rect.width),[dy,sy]=axis(y,h,r.y,r.height,f.insetTop,f.insetBottom,r.height/rect.height)
            for(let i=0;i<3;i++)for(let j=0;j<3;j++){
                if(dx[i+1]>dx[i]&&dy[j+1]>dy[j]&&sx[i+1]>sx[i]&&sy[j+1]>sy[j])
                    c.drawImage(img,sx[i],sy[j],sx[i+1]-sx[i],sy[j+1]-sy[j],dx[i],dy[j],dx[i+1]-dx[i],dy[j+1]-dy[j])
            }
        }else c.drawImage(img,r.x,r.y,r.width,r.height,x,y,w,h)
    }
    // 字图保存居中基线到裁切框的距离。逐字按原 advance 排版，空格和窄数字不占整格。
    layoutGlyphs(rows,size,style){
        const {styles,normal}=this.bitmap,body=styles[normal],variant=styles[style]||body
        const lines=[]
        for(const text of rows){
            const glyphs=[]
            let width=0
            for(const ch of text){
                const frame=variant[ch]||body[ch]
                if(!frame)return
                const [x,y,w,h,left,top,px,advance]=frame,s=size/px
                if(ch!==' ')glyphs.push([x,y,w,h,width-left*s,-top*s,w*s,h*s])
                width+=advance*s
            }
            lines.push({width,glyphs})
        }
        return lines
    }
    label(l,x,y,w,h){
        const c=this.ctx
        c.save()
        if(l.rankName){
            c.font=l.fontSize+'px '+this.font+', sans-serif'
            let text=l.string
            if(c.measureText(text).width>w){
                const chars=Array.from(text)
                do{chars.pop();text=chars.join('')+'…'}while(chars.length&&c.measureText(text).width>w)
            }
            c.textBaseline='middle';c.textAlign=['left','center','right'][l.horizontalAlign]
            c.fillStyle=l.color.css
            const left=x+w*l.horizontalAlign/2,mid=y+h/2
            if(l.enableOutline){c.strokeStyle=l.outlineColor.css;c.lineWidth=2*l.outlineWidth;c.lineJoin='round';c.strokeText(text,left,mid)}
            c.fillText(text,left,mid)
            c.restore()
            return
        }
        const style=this.bitmap?l.color.css+'|'+(l.enableOutline?l.outlineColor.css:''):undefined
        let cached=this.metrics.get(l)
        if(!cached||cached.text!==l.string||cached.size!==l.fontSize||cached.style!==style){
            const rows=String(l.string).split('\n')
            const lines=this.bitmap&&this.layoutGlyphs(rows,l.fontSize,style)
            if(!lines)c.font=l.fontSize+'px '+this.font+', sans-serif'
            const widths=lines?lines.map(line=>line.width):rows.map(t=>c.measureText(t).width)
            cached={rows,lines,style,text:l.string,size:l.fontSize,width:Math.max(...widths)}
            this.metrics.set(l,cached)
        }else if(!cached.lines)c.font=l.fontSize+'px '+this.font+', sans-serif'
        const {rows,width,lines}=cached
        const scale=Math.min(1,w/(width||1),h/((rows.length-1)*l.lineHeight+l.fontSize))
        c.translate(x+w*l.horizontalAlign/2,y+h/2)
        c.scale(scale,scale)
        if(lines){
            lines.forEach(({width,glyphs},i)=>{
                const dx=-width*l.horizontalAlign/2,dy=(i-(lines.length-1)/2)*l.lineHeight
                for(const [sx,sy,sw,sh,x,y,w,h] of glyphs)
                    c.drawImage(this.bitmap.image,sx,sy,sw,sh,dx+x,dy+y,w,h)
            })
            c.restore()
            return
        }
        c.textBaseline='middle';c.textAlign=['left','center','right'][l.horizontalAlign];c.fillStyle=l.color.css
        rows.forEach((str,i)=>{
            const dy=(i-(rows.length-1)/2)*l.lineHeight
            if(l.enableOutline){c.strokeStyle=l.outlineColor.css;c.lineWidth=2*l.outlineWidth;c.lineJoin='round';c.strokeText(str,0,dy)}
            c.fillText(str,0,dy)
        })
        c.restore()
    }
}
