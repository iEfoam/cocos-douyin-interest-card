// 宿主区域仅决定原生入口的位置，不参与游戏视口、缩放和触控换算。
export class CardViewport {
    static measure(area,options){
        if(!area?.safeArea||!options)return null
        const {width,height,safeArea,avoidAreas=[]}=area
        const {buttonWidth,buttonHeight,gap,buttonBottomGap,captionTextInset}=options
        const {left,right,top,bottom}=safeArea
        if(![width,height,left,right,top,bottom].every(Number.isFinite)||
            !(left>=0&&left<right&&right<=width&&top>=0&&top<bottom&&bottom<=height)||
            !Array.isArray(avoidAreas))return null
        // 文案区可能在安全区外。仅选下半屏跨中线的作品信息，忽略导航及右侧栏。
        let caption=height
        for(const r of avoidAreas){
            if(!r||r.type==='actionBar'||![r.top,r.bottom,r.left,r.right].every(Number.isFinite))continue
            if(r.left<width/2&&r.right>width/2&&r.top>=height/2&&r.top<r.bottom)
                caption=Math.min(caption,r.top)
        }
        // 无文案实测区域时只用安全区下沿，避免额外补偿把入口推到屏外。
        const textTop=caption<height?Math.min(height,caption+captionTextInset):bottom
        const floor=textTop-buttonBottomGap,size=Math.min(buttonWidth,width-2*gap)
        if(size<144||floor<buttonHeight)return null
        return {button:{left:((width-size)*50/width)+'%',bottom:(height-floor)+'px',
            width:(size*100/width)+'%',height:buttonHeight+'px'}}
    }
}
