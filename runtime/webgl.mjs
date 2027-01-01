// WebGL 1 透明精灵层。按原提交顺序合并相邻同图集四边形，保留预乘透明度与设备像素。
import {FrameDamage} from './damage.mjs'

class SpriteBatch {
    get unsupported(){return SpriteBatch.unsupported}
    textures=new Map()
    stride=7
    vertices=new Float32Array(1024*6*this.stride)
    stack=[]
    constructor(gl){this.gl=gl}
    init(){
        const gl=this.gl,attrs=gl.getContextAttributes()
        if(!attrs?.preserveDrawingBuffer||!attrs.alpha||!attrs.premultipliedAlpha||!attrs.antialias||
            !gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER,gl.HIGH_FLOAT)?.precision)
            throw Error('透明抗锯齿或高精度着色不可用')
        const program=this.program=gl.createProgram()
        const attach=(type,source)=>{
            const shader=gl.createShader(type)
            try{
                gl.shaderSource(shader,source)
                gl.compileShader(shader)
                if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader))
                gl.attachShader(program,shader)
            }finally{gl.deleteShader(shader)}
        }
        attach(gl.VERTEX_SHADER,`attribute vec4 xyuv;
            attribute vec3 sampling;
            varying highp vec2 radius;
            uniform vec2 size;
            varying highp vec3 uv;
            void main(){
                gl_Position=vec4(xyuv.xy/size*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
                uv=vec3(xyuv.zw,sampling.x);
                radius=sampling.yz;
            }`)
        attach(gl.FRAGMENT_SHADER,`precision highp float;
            uniform sampler2D sheet;
            varying highp vec3 uv;
            varying highp vec2 radius;
            void main(){
                if(radius.x+radius.y==0.){
                    gl_FragColor=texture2D(sheet,uv.xy)*uv.z;
                }else{
                    vec2 crossOffset=vec2(radius.x,-radius.y);
                    gl_FragColor=(texture2D(sheet,uv.xy-radius)+texture2D(sheet,uv.xy+radius)
                        +texture2D(sheet,uv.xy-crossOffset)+texture2D(sheet,uv.xy+crossOffset))*(.25*uv.z);
                }
            }`)
        gl.linkProgram(program)
        if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
        gl.useProgram(program)
        this.size=gl.getUniformLocation(program,'size')
        this.limit=gl.getParameter(gl.MAX_TEXTURE_SIZE)
        gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer=gl.createBuffer())
        gl.bufferData(gl.ARRAY_BUFFER,this.vertices.byteLength,gl.DYNAMIC_DRAW)
        for(const [name,count,start] of [['xyuv',4,0],['sampling',3,16]]){
            const index=gl.getAttribLocation(program,name)
            gl.enableVertexAttribArray(index)
            gl.vertexAttribPointer(index,count,gl.FLOAT,false,this.stride*Float32Array.BYTES_PER_ELEMENT,start)
        }
        gl.enable(gl.BLEND)
        gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true)
        gl.clearColor(0,0,0,0)
        this.check()
    }
    check(){
        const error=this.gl.getError()
        if(error!==this.gl.NO_ERROR||this.gl.isContextLost())throw Error('WebGL 状态异常 '+error)
    }
    begin(w,h,sx,sy,x,y){
        const gl=this.gl
        if(this.width!==w||this.height!==h){
            if(gl.drawingBufferWidth!==w||gl.drawingBufferHeight!==h)throw Error('画布尺寸不符')
            this.width=w;this.height=h
        }
        gl.viewport(0,0,w,h)
        gl.uniform2f(this.size,w,h)
        gl.clear(gl.COLOR_BUFFER_BIT)
        this.calls=this.used=this.depth=0
        this.current=this.bounds=undefined
        this.globalAlpha=1
        this.a=sx;this.b=this.c=0;this.d=sy;this.x=x;this.y=y
        for(const entry of this.textures.values())entry.used=false
    }
    save(){
        const i=this.depth++,v=this.stack[i]??=[]
        v[0]=this.a;v[1]=this.b;v[2]=this.c;v[3]=this.d;v[4]=this.x;v[5]=this.y
        v[6]=this.globalAlpha;v[7]=this.bounds
    }
    restore(){
        const v=this.stack[--this.depth]
        this.a=v[0];this.b=v[1];this.c=v[2];this.d=v[3];this.x=v[4];this.y=v[5]
        this.globalAlpha=v[6];this.bounds=v[7]
    }
    translate(x,y){this.x+=this.a*x+this.c*y;this.y+=this.b*x+this.d*y}
    scale(x,y){this.a*=x;this.b*=x;this.c*=y;this.d*=y}
    rotate(r){
        const co=Math.cos(r),si=Math.sin(r),{a,b,c,d}=this
        this.a=a*co+c*si;this.b=b*co+d*si;this.c=c*co-a*si;this.d=d*co-b*si
    }
    // 裁切在当前局部坐标内完成。变换后的嵌套裁剪和复杂路径交给原画布。
    beginPath(){this.path=undefined}
    rect(x,y,w,h){
        if(this.path||w<0||h<0)throw SpriteBatch.unsupported
        this.path={x,y,w,h}
    }
    clip(){
        if(!this.path||this.bounds)throw SpriteBatch.unsupported
        this.bounds={...this.path,matrix:[this.a,this.b,this.c,this.d,this.x,this.y]}
    }
    static unsupported=Error('需要 Canvas 2D')
    texture(img){
        const gl=this.gl
        const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height
        if(!(w>0&&h>0&&w<=this.limit&&h<=this.limit))throw SpriteBatch.unsupported
        const texture=gl.createTexture()
        const entry={texture,w,h}
        this.textures.set(img,entry)
        gl.bindTexture(gl.TEXTURE_2D,texture)
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img)
        this.check()
        return entry
    }
    vertex(x,y,u,v){
        const out=this.vertices,i=this.used
        out[i]=this.a*x+this.c*y+this.x
        out[i+1]=this.b*x+this.d*y+this.y
        out[i+2]=u;out[i+3]=v;out[i+4]=this.globalAlpha
        out[i+5]=this.du;out[i+6]=this.dv
        this.used=i+this.stride
    }
    drawImage(img,u,v,sw,sh,x,y,w,h){
        if(!(w>0&&h>0&&sw>0&&sh>0))throw SpriteBatch.unsupported
        const r=this.bounds
        if(r){
            const m=r.matrix
            if(this.a!==m[0]||this.b!==m[1]||this.c!==m[2]||this.d!==m[3]||this.x!==m[4]||this.y!==m[5])throw SpriteBatch.unsupported
            const l=Math.max(x,r.x),top=Math.max(y,r.y),right=Math.min(x+w,r.x+r.w),bottom=Math.min(y+h,r.y+r.h)
            if(right<=l||bottom<=top)return
            u+=(l-x)*sw/w;v+=(top-y)*sh/h
            sw*=(right-l)/w;sh*=(bottom-top)/h
            x=l;y=top;w=right-l;h=bottom-top
        }
        if(img!==this.current||this.used===this.vertices.length){
            this.flush()
            this.current=img
            this.entry=this.textures.get(img)??this.texture(img)
            this.entry.used=true
        }
        const tw=this.entry.w,th=this.entry.h,s=(u+sw)/tw,t=(v+sh)/th
        // MSAA 只处理几何边缘。缩小时对精灵内部透明轮廓分区采样，
        // 偏移最多半个纹素，避免整张图集生成 mipmap 带来的邻图串色。
        const px=sw/(w*Math.sqrt(this.a*this.a+this.b*this.b))
        const py=sh/(h*Math.sqrt(this.c*this.c+this.d*this.d))
        this.du=Math.min(.5,Math.max(0,(px-1)*.5))/tw
        this.dv=Math.min(.5,Math.max(0,(py-1)*.5))/th
        u/=tw;v/=th
        this.vertex(x,y,u,v);this.vertex(x+w,y,s,v);this.vertex(x,y+h,u,t)
        this.vertex(x,y+h,u,t);this.vertex(x+w,y,s,v);this.vertex(x+w,y+h,s,t)
    }
    flush(){
        if(!this.used)return
        const gl=this.gl
        gl.bindTexture(gl.TEXTURE_2D,this.entry.texture)
        gl.bufferSubData(gl.ARRAY_BUFFER,0,this.vertices.subarray(0,this.used))
        gl.drawArrays(gl.TRIANGLES,0,this.used/this.stride)
        this.calls++
        this.used=0
    }
    prune(all=false){
        for(const [img,entry] of this.textures)if(all||!entry.used){
            this.gl.deleteTexture(entry.texture)
            this.textures.delete(img)
        }
        this.current=this.entry=undefined
    }
    destroy(){
        this.prune(true)
        if(this.program)this.gl.deleteProgram(this.program)
        if(this.buffer)this.gl.deleteBuffer(this.buffer)
    }
}

export class SpriteLayer {
    damage=new FrameDamage()
    constructor(node,wake){
        this.node=node
        this.lost=e=>{e?.preventDefault?.();this.batch=undefined;this.failed=true;wake()}
        this.restored=()=>{this.failed=false;this.damage.reset();wake()}
        node.addEventListener?.('webglcontextlost',this.lost)
        node.addEventListener?.('webglcontextrestored',this.restored)
    }
    // 首帧先用可用图层。仅在图层未就绪或窗口变化时限次复测，隐藏后忽略迟到回执。
    static observe(api,policy,selectors,needsLayer,apply){
        let timer,serial=0,closed=false
        const schedule=(attempt,delay)=>{
            clearTimeout(timer)
            if(closed||attempt>=policy.queryTries)return
            timer=setTimeout(()=>{
                const ticket=++serial
                schedule(attempt+1,policy.queryDelay)
                try{
                    const q=api.createSelectorQuery()
                    for(const name of selectors)q.select(name).fields({node:name!=='#cardnav',size:true,rect:true})
                    q.exec(rows=>{
                        if(closed||ticket!==serial||!rows?.[0]?.node)return
                        const {width,height}=rows[0]
                        if(width>0&&height>0&&apply(rows))clearTimeout(timer)
                    })
                }catch{/* 单画布宿主允许拒绝多节点查询，继续使用原画面 */}
            },delay)
        }
        const resize=()=>{serial++;schedule(0,0)}
        const listen=typeof api.onWindowResize==='function'&&typeof api.offWindowResize==='function'
        if(listen)try{api.onWindowResize(resize)}catch{/* 宿主未开放事件 */}
        if(needsLayer)schedule(0,policy.queryDelay)
        return ()=>{
            closed=true
            clearTimeout(timer)
            if(listen)try{api.offWindowResize(resize)}catch{/* 页面已卸载 */}
        }
    }
    static mount(previous,rect,layer,base,wake){
        const node=layer?.node
        if(node&&node!==rect.node&&node!==base?.node&&layer.width===rect.width&&layer.height===rect.height){
            if(previous?.node===node){previous.damage.reset();return previous}
            previous?.destroy()
            try{return new SpriteLayer(node,wake)}catch{return}
        }
        previous?.destroy()
    }
    clear(){
        if(this.active){
            try{
                this.batch?.gl.clear(this.batch.gl.COLOR_BUFFER_BIT)
                this.batch?.prune(true)
            }catch{this.failed=true}
            this.active=false
        }
        this.target=undefined
        this.route?.clear()
        this.damage.reset()
    }
    // 仅把位于前景最底部且绘制顺序连续的子树交给独立透明层。
    present(paint,root,path,w,h,sx,sy,x,y,revision,siblings){
        const node=this.node,ctx=paint.ctx,branches=paint.branches
        if(!path?.length||this.failed){this.clear();return false}
        const target=path[path.length-1],meter=paint.meter
        if(meter)meter.backend='2D'
        const start=meter?.now()
        let scanned
        try{
            if(node.width!==w)node.width=w
            if(node.height!==h)node.height=h
            if(!this.batch){
                const gl=node.getContext('webgl',{alpha:true,antialias:true,premultipliedAlpha:true,
                    depth:false,stencil:false,preserveDrawingBuffer:true})
                if(!gl)throw Error('WebGL 不可用')
                this.batch=new SpriteBatch(gl)
                this.batch.init()
            }
            const batch=this.batch,damage=this.damage
            if(batch.gl.isContextLost())throw Error('WebGL 上下文已丢失')
            const route=this.route??=new Map()
            route.clear()
            let parent=root
            for(const child of path){route.set(parent,child===target&&siblings?siblings:[child]);parent=child}
            paint.branches=route
            if(this.target!==target)damage.reset()
            this.target=target
            damage.begin(w,h,revision,paint.metrics,paint.layer)
            paint.scan(damage,root,sx,0,0,sy,x,y)
            const dirty=damage.finish()
            scanned=meter?.now()
            if(meter){meter.scan+=scanned-start;meter.changed+=damage.changes}
            if(!dirty){
                if(meter&&this.active)meter.backend='WebGL'
                return this.active
            }
            this.active=true
            batch.begin(w,h,sx,sy,x,y)
            paint.ctx=batch
            damage.full=true
            paint.damage=damage
            paint.draw(root)
            batch.flush()
            batch.prune()
            // 不在热路径调用 getError 等同步查询。上下文丢失由宿主事件及帧首检查处理。
            if(meter)meter.backend='WebGL'
            paint.passes++
            return true
        }catch(error){
            this.clear()
            if(error!==SpriteBatch.unsupported){
                this.failed=true
                try{this.batch?.destroy()}catch{
                    // 上下文失效后宿主可能拒绝释放资源，仍要清空批次并回退到 2D。
                }
                this.batch=undefined
                console.warn('[Card] WebGL 回退',error.message)
            }
            return false
        }finally{
            if(meter&&scanned!==undefined)meter.draw+=meter.now()-scanned
            paint.ctx=ctx;paint.damage=undefined;paint.branches=branches
        }
    }
    destroy(){
        this.clear()
        this.node.removeEventListener?.('webglcontextlost',this.lost)
        this.node.removeEventListener?.('webglcontextrestored',this.restored)
        this.batch?.destroy()
        this.batch=undefined
    }
}
