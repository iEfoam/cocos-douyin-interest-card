// 个人作品卡只接收宿主确认的点击，滑动与取消由信息流处理。
import { useEffect, useState } from 'react'
import { Canvas, Text, View } from '@tarojs/components'
import { useCardTaro, useDidHide, useDidShow, useReady, useUnload } from '@tarojs/taro'
import { CardSession } from '../../cardgame/host/session'
import { scripts } from '../../cardgame/scripts'
import data from '../../cardgame/data.json'
import policy from '../../cardgame/host/policy.json'
import './index.css'

export default function IndexPage() {
    const [message, notify] = useState(policy.copy.preparing)
    const [session] = useState(() => new CardSession(true, data, scripts, policy, notify))
    useCardTaro(taro => {
        session.attach(taro)
        return () => session.attach(undefined)
    })
    useReady(() => session.ready())
    useDidShow(() => session.show())
    useDidHide(() => session.hide())
    useUnload(() => session.destroy())
    useEffect(() => () => session.destroy(), [session])
    return (
        <View className="widget-root">
            <View className="widget-body" __lynx_timing_flag="__lynx_timing_actual_fmp">
                {!!policy.cardBackground && <Canvas id="cardbase" type="2d" className="cardgame-base" />}
                <Canvas id="cardgame" type="2d" className="cardgame-canvas"
                    onClick={event => session.click(event)} />
                {!!message && <View className="cardgame-notice" onClick={() => session.retry()}>
                    <Text>{message}</Text>
                </View>}
            </View>
        </View>
    )
}
