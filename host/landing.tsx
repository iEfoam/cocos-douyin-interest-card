// 落地页保留滑动、教学和正式存档。所有命中测试都使用画布局部坐标。
import { useEffect, useState } from 'react'
import { Canvas, Text, View } from '@tarojs/components'
import Taro, { useDidHide, useDidShow, useReady, useUnload,
    // SHARE_BEGIN
    useShareAppMessage,
    // SHARE_END
} from '@tarojs/taro'
// BUTTON_BEGIN
import { Button } from '@open-dy/vibecoding-sdk-taro/ui/button'
// BUTTON_END
import { CustomNavSpace } from '@/components/custom-nav-space'
import { CardSession } from '../../cardgame/host/session'
import { scripts } from '../../cardgame/scripts'
import data from '../../cardgame/data.json'
import policy from '../../cardgame/host/policy.json'

declare const tt: DouyinMiniProgramRuntime | undefined

export default function IndexPage() {
    const [message, notify] = useState(policy.copy.preparing)
    const [session] = useState(() => new CardSession(false, data, scripts, policy, notify))
    // SHARE_BEGIN
    useShareAppMessage(({ from }) => {
        const share = session.sdk.share(from)
        // 宿主要求落地页类型为字面量，菜单分享沿用默认列表。
        return share.targetType === 2 ? { targetType: share.targetType, path: share.path } as const : {}
    })
    // SHARE_END
    useReady(() => { session.attach(Taro, typeof tt === 'undefined' ? Taro : tt); session.ready() })
    useDidShow(() => {
        // SHARE_BEGIN
        try { session.sdk.receive(Taro.getEnterOptionsSync?.()?.query ?? Taro.getLaunchOptionsSync?.()?.query) }
        catch { session.sdk.receive(undefined) }
        // SHARE_END
        session.show()
    })
    useDidHide(() => session.hide())
    useUnload(() => session.destroy())
    useEffect(() => () => session.destroy(), [session])
    return (
        <View className="relative flex h-screen w-full flex-col overflow-hidden"
            style={{backgroundColor:policy.landingColor}}>
            <View id="cardnav" className="w-full shrink-0"><CustomNavSpace /></View>
            <View catchMove className="absolute inset-0 h-full w-full overflow-hidden"
                style={{touchAction: 'none', overscrollBehavior: 'none'}}>
            <Canvas id="cardgameGL" canvasId="cardgameGL" type="webgl" className="absolute inset-0 h-full w-full"
                style={{pointerEvents: 'none'}} />
            <Canvas id="cardgame" canvasId="cardgame" type="2d" disableScroll className="absolute inset-0 h-full w-full"
                style={{touchAction: 'none'}}
                onTouchStart={event => session.touch('start', event)}
                onTouchMove={event => session.touch('move', event)}
                onTouchEnd={event => session.touch('end', event)}
                onTouchCancel={event => session.touch('cancel', event)} />
            {!!message && <View className="absolute inset-0 flex items-center justify-center bg-amber-50 font-bold text-amber-950"
                onClick={() => session.retry()}><Text>{message}</Text></View>}
            </View>
            {/* BUTTON_BEGIN */}
            {!message && <View className="relative"><Button openType="share">{policy.sdk.shareLabel}</Button></View>}
            {/* BUTTON_END */}
        </View>
    )
}
