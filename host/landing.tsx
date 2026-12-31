// 落地页保留滑动、教学和正式存档。所有命中测试都使用画布局部坐标。
import { useEffect, useState } from 'react'
import { Canvas, Text, View } from '@tarojs/components'
import Taro, { useDidHide, useDidShow, useReady, useUnload } from '@tarojs/taro'
import { CustomNavSpace } from '@/components/custom-nav-space'
import { CardSession } from '../../cardgame/host/session'
import { scripts } from '../../cardgame/scripts'
import data from '../../cardgame/data.json'
import policy from '../../cardgame/host/policy.json'

export default function IndexPage() {
    const [message, notify] = useState(policy.copy.preparing)
    const [session] = useState(() => new CardSession(false, data, scripts, policy, notify))
    useReady(() => { session.attach(Taro); session.ready() })
    useDidShow(() => session.show())
    useDidHide(() => session.hide())
    useUnload(() => session.destroy())
    useEffect(() => () => session.destroy(), [session])
    return (
        <View className="relative flex h-screen w-full flex-col overflow-hidden bg-white">
            <CustomNavSpace />
            <View catchMove className="relative flex-1 w-full overflow-hidden"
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
        </View>
    )
}
