// 以设备像素维护上次提交的可见状态。数值逐项比较，避免每帧生成字符串或读回 GPU。
class VisualState {
    values=[]
    index=0
    put(value){
        if(this.values[this.index]!==value){
            this.changed=true
            this.values[this.index]=value
        }
        this.index++
    }
    color(c){
        this.put(c?.r);this.put(c?.g);this.put(c?.b);this.put(c?.a)
    }
    vector(v){
        this.put(v?.x);this.put(v?.y);this.put(v?.z);this.put(v?.w)
    }
    intersects(rect){
        return this.left<rect.right&&this.right>rect.left&&this.top<rect.bottom&&this.bottom>rect.top
    }
}

export class FrameDamage {
    // 第二层只在尺寸、节点和上下文都独立时启用。主画布承担全部输入。
    static pair(rect,base,width,height,front){
        if(!base?.node||base.node===rect.node||rect.width!==base.width||rect.height!==base.height)return
        try{
            const ctx=base.node.getContext('2d')
            if(!ctx||ctx===front||typeof ctx.clearRect!=='function')return
            base.node.width=width
            base.node.height=height
            if(base.node.width===width&&base.node.height===height)return ctx
        }catch{/* 不支持第二层的宿主继续单画布绘制 */}
    }
    rows=new Map()
    regions=[]
    epoch=0
    reset(){this.rows.clear();this.valid=false}
    begin(width,height,revision,metrics,layer){
        this.full=!this.valid||this.width!==width||this.height!==height||this.revision!==revision||
            this.metrics!==metrics||this.layer!==layer
        this.width=width;this.height=height
        this.metrics=metrics;this.revision=revision;this.layer=layer
        this.epoch++
        this.order=0
        this.hasMask=false
        this.lastOrder=-1
        this.changes=0
        this.count=0
        this.left=width;this.top=height
        this.right=this.bottom=0
        this.valid=false
    }
    include(row){
        if(row.unbounded){this.full=true;return}
        if(row.right<=0||row.bottom<=0||row.top>=this.height||row.left>=this.width)return
        if(this.full)return
        // 高密度场景中，已完全覆盖的旧位置或子节点不再重复合并。
        if(this.count===1){
            const r=this.regions[0]
            if(row.left>=r.left&&row.right<=r.right&&row.top>=r.top&&row.bottom<=r.bottom)return
        }
        let left=Math.max(0,row.left),top=Math.max(0,row.top)
        let right=Math.min(this.width,row.right),bottom=Math.min(this.height,row.bottom)
        this.left=Math.min(this.left,left);this.top=Math.min(this.top,top)
        this.right=Math.max(this.right,right);this.bottom=Math.max(this.bottom,bottom)
        // 上方目标栏与下方道具分别失效，不能把中间整块棋盘也算进去。
        // 原地复用矩形；合并相交区域，避免逐片剪裁重复绘制造成透明叠加。
        for(let i=this.count-1;i>=0;i--){
            const r=this.regions[i]
            if(left>r.right||right<r.left||top>r.bottom||bottom<r.top)continue
            // 两个角只交叠一小块时，不要因此失效整个包围框。共用一个非零环绕剪裁路径。
            const x=Math.min(left,r.left),y=Math.min(top,r.top)
            const u=Math.max(right,r.right),v=Math.max(bottom,r.bottom)
            const overlap=(Math.min(right,r.right)-Math.max(left,r.left))*(Math.min(bottom,r.bottom)-Math.max(top,r.top))
            const covered=(right-left)*(bottom-top)+(r.right-r.left)*(r.bottom-r.top)-overlap
            // 碎片很多时优先减少路径段，避免连锁消除期间相交检测膨胀。
            if(this.count<24&&(u-x)*(v-y)>covered*1.12)continue
            left=x;top=y;right=u;bottom=v
            this.regions[i]=this.regions[--this.count]
            this.regions[this.count]=r
        }
        const r=this.regions[this.count]??={}
        this.count++
        r.left=left;r.top=top;r.right=right;r.bottom=bottom
    }
    state(node){
        let row=this.rows.get(node)
        if(!row){row=new VisualState();this.rows.set(node,row)}
        row.changed=!row.epoch
        row.index=0
        // 插入或移除不会改变幸存节点的相对顺序。逆序时重画跨越者的新旧范围，
        // 交叠部分按本帧顺序回放；遮罩跨越时必须连同被裁子树一起重画。
        if(row.epoch){
            if(row.order<this.lastOrder){
                row.changed=true
                if(this.hasMask)this.full=true
            }
            this.lastOrder=Math.max(this.lastOrder,row.order)
        }
        row.order=this.order++
        return row
    }
    // 旧位置和新位置同时失效。旋转、负缩放及父级缩放均由完整仿射矩阵投影。
    commit(row,box,a,b,c,d,x,y,pad,unbounded){
        if(unbounded)this.hasMask=true
        row.put(a);row.put(b);row.put(c);row.put(d);row.put(x);row.put(y)
        row.put(box.width);row.put(box.height);row.put(box.anchorX);row.put(box.anchorY)
        row.put(pad);row.put(unbounded)
        row.dirty=row.changed||row.index!==row.values.length
        if(row.dirty){
            this.changes++
            if(row.epoch)this.include(row)
            row.values.length=row.index
            const w=box.width,h=box.height,u=w*(.5-box.anchorX),v=h*(box.anchorY-.5)
            const cx=x+a*u+c*v,cy=y+b*u+d*v
            // 额外一个物理像素覆盖采样及抗锯齿边缘。
            const rx=Math.abs(a)*(w/2+pad)+Math.abs(c)*(h/2+pad)+1
            const ry=Math.abs(b)*(w/2+pad)+Math.abs(d)*(h/2+pad)+1
            row.left=Math.floor(cx-rx);row.right=Math.ceil(cx+rx)
            row.top=Math.floor(cy-ry);row.bottom=Math.ceil(cy+ry)
            row.unbounded=unbounded||!Number.isFinite(cx+cy+rx+ry)
            this.include(row)
        }
        row.epoch=this.epoch
    }
    finish(){
        for(const [node,row] of this.rows){
            if(row.epoch===this.epoch)continue
            this.changes++
            this.include(row)
            this.rows.delete(node)
        }
        this.valid=true
        if(this.full){this.left=this.top=0;this.right=this.width;this.bottom=this.height}
        if(this.count===1&&this.left===0&&this.top===0&&this.right===this.width&&this.bottom===this.height)this.full=true
        return this.right>this.left&&this.bottom>this.top
    }
    visible(node){
        const row=this.rows.get(node)
        // 当前帧已提交新边界的节点无需再逐块测试。屏外节点仍须剔除。
        if(!row||row.unbounded||this.full)return true
        if(!row.intersects(this))return false
        if(row.dirty||this.count===1)return true
        for(let i=0;i<this.count;i++)if(row.intersects(this.regions[i]))return true
        return false
    }
    clear(ctx){
        const w=this.right-this.left,h=this.bottom-this.top
        if(!this.full){
            ctx.beginPath()
            for(let i=0;i<this.count;i++){
                const r=this.regions[i]
                ctx.rect(r.left,r.top,r.right-r.left,r.bottom-r.top)
            }
            ctx.clip()
        }
        ctx.clearRect(this.left,this.top,w,h)
    }
}
