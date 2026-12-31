// SDK 返回逻辑边界。游戏、触摸与按钮共用同一组比例，画布重测后无须重建场景。
export class CardViewport {
    static measure(area,options){
        if(!area?.safeArea||!options)return null
        const {width,height,safeArea,avoidAreas=[]}=area
        const {buttonWidth,buttonHeight,gap}=options
        let {left,right,top,bottom}=safeArea
        if(![width,height,left,right,top,bottom].every(Number.isFinite)||
            !(width>0&&height>0&&left>=0&&right<=width&&top>=0&&bottom<=height)||!Array.isArray(avoidAreas))return null
        for(const r of avoidAreas){
            if(!r||![r.top,r.bottom,r.left,r.right].every(Number.isFinite))continue
            if(r.bottom<=top||r.top>=bottom||r.right<=left||r.left>=right)continue
            if(r.left>=width/2)right=Math.min(right,r.left)
            else if(r.right<=width/2)left=Math.max(left,r.right)
            else if(r.top+r.bottom<height)top=Math.max(top,r.bottom)
            else bottom=Math.min(bottom,r.top)
        }
        const side=Math.max(left,width-right)+gap
        const buttonTop=bottom-gap-buttonHeight
        const available=width-2*side
        if(available<Math.min(buttonWidth,144)||buttonTop<=top+2*gap)return null
        const size=Math.min(buttonWidth,available)
        return {
            side:side/width,top:(top+gap)/height,bottom:(height-buttonTop+gap)/height,
            button:{left:((width-size)*50/width)+'%',top:(buttonTop*100/height)+'%',
                width:(size*100/width)+'%',height:(buttonHeight*100/height)+'%'}
        }
    }
    static insets(region,w,h){
        if(!region)return {}
        return {left:w*region.side,right:w*region.side,top:h*region.top,bottom:h*region.bottom}
    }
}
