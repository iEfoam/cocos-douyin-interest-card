// 个人作品卡只接收宿主确认的点击，滑动与取消由信息流处理。
import { useEffect, useState } from 'react'
import { Canvas, Text, View } from '@tarojs/components'
import { useCardTaro, useDidHide, useDidShow, useReady, useUnload } from '@tarojs/taro'
import { CardSession } from '../../cardgame/host/session'
import { scripts } from '../../cardgame/scripts'
import data from '../../cardgame/data.json'
import policy from '../../cardgame/host/policy.json'
import './index.css'

// ENTRY_BEGIN
import type { ComponentProps, ComponentType } from 'react'
import { Button as TaroButton } from '@tarojs/components'
import { useCardSafeArea, resolveNavigateMiniProgramEnvType, type NavigateMiniProgramEnvType } from '@open-dy/vibecoding-sdk-opencard/interest-card/runtime/opencard'
const Button = TaroButton as ComponentType<ComponentProps<typeof TaroButton> & DouyinOpenButtonExtras>
// ENTRY_END

// PERF_BEGIN
type FrameSample = {
    view: typeof policy.fpsDisplay,
    backend: string, phase: string, session: number, mounts: number, rebuilds: number, wakes: number, reason: string,
    p95: number | null, p99: number | null, scanPeak: number, drawPeak: number, changedPeak: number,
    fps: number | null, drawFps: number | null, peak: number, target: number, layered: boolean
}
// PERF_END
export default function IndexPage() {
    // PERF_BEGIN
    const [sample, setSample] = useState<FrameSample | null>(null)
    const [expanded, setExpanded] = useState(false)
    const reportFPS = (row: FrameSample | null) => {
        if (!row) setExpanded(false)
        setSample(row)
    }
    const view = sample?.view
    const anchor = view && {
        flexDirection: view.position.startsWith('top') ? 'column' as const : 'column-reverse' as const,
        alignItems: view.position.endsWith('left') ? 'flex-start' as const : 'flex-end' as const,
        ...(view.position.startsWith('top') ? {top: view.offsetY + 'px'} : {bottom: view.offsetY + 'px'}),
        ...(view.position.endsWith('left') ? {left: view.offsetX + 'px'} : {right: view.offsetX + 'px'})
    }
    // PERF_END
    const [message, notify] = useState(policy.copy.preparing)
    const [session] = useState(() => new CardSession(true, data, scripts, policy, notify/*PERF_ARGS*/))
    // ENTRY_BEGIN
    const [envVersion, setEnvVersion] = useState<NavigateMiniProgramEnvType>()
    const [position, setPosition] = useState<{left:string, bottom:string, width:string, height:string} | null>(null)
    const entry = policy.immersive
    useCardSafeArea(area => setPosition(session.safeArea(area)))
    // ENTRY_END
    useCardTaro(taro => {
        // ENTRY_BEGIN
        setEnvVersion(resolveNavigateMiniProgramEnvType(taro))
        // ENTRY_END
        session.attach(taro)
        return () => session.attach(undefined)
    })
    useReady(() => session.ready())
    useDidShow(() => session.show())
    useDidHide(() => session.hide())
    useUnload(() => session.destroy())
    useEffect(() => () => session.destroy(), [session])
    return (
        <View className="widget-root"
            // ENTRY_BEGIN
            style={{backgroundColor:entry.color}}
            // ENTRY_END
        >
            <View className="widget-body" __lynx_timing_flag="__lynx_timing_actual_fmp">
                {!!policy.cardBackground && <Canvas id="cardbase" type="2d" className="cardgame-base" />}
                <Canvas id="cardgameGL" type="webgl" className="cardgame-base" />
                <Canvas id="cardgame" type="2d" className="cardgame-canvas"
                    onClick={event => session.click(event)} />
                {/* PERF_BEGIN */}
                {sample && view && !message && <View className="cardgame-meter"
                    style={anchor} onClick={() => setExpanded(value => !value)}>
                    <Text className="cardgame-rate" style={{
                        color: view.color, backgroundColor: view.backgroundColor, opacity: view.opacity,
                        fontSize: view.fontSize + 'px', lineHeight: (view.fontSize + 4) + 'px'
                    }}>{sample.fps ?? '–'} FPS</Text>
                    {expanded && <View className="cardgame-detail">
                        <Text className="cardgame-line">{sample.phase}</Text>
                        <Text className="cardgame-line">{data.version} · {sample.backend} · {sample.layered ? '分层' : '单层'}</Text>
                        <Text className="cardgame-line">目标 {sample.target} · 绘制 {sample.drawFps ?? '–'}/秒</Text>
                        <Text className="cardgame-line">最长间隔 {sample.peak} ms</Text>
                        <Text className="cardgame-line">间隔 P95 {sample.p95 ?? '–'} · P99 {sample.p99 ?? '–'} ms</Text>
                        <Text className="cardgame-line">扫描峰值 {sample.scanPeak} · 绘制 {sample.drawPeak} ms</Text>
                        <Text className="cardgame-line">变化节点峰值 {sample.changedPeak}</Text>
                        <Text className="cardgame-line">实例 {sample.session} · 挂载 {sample.mounts} · 重建 {sample.rebuilds}</Text>
                        <Text className="cardgame-line">唤醒 {sample.wakes} · {sample.reason}</Text>
                    </View>}
                </View>}
                {/* PERF_END */}
                {/* ENTRY_BEGIN */}
                {position && !message && <Button className="cardgame-full" style={position}
                    hideBorder openType="navigateToMiniProgram" disabled={!envVersion}
                    data-app-id={APP_ID} data-path="pages/index/index?entry=card" data-env-version={envVersion}>
                    <View className={entry.motion && envVersion ? 'cardgame-full-face cardgame-full-live' : 'cardgame-full-face'}>
                        <View className="cardgame-full-stud" />
                        <Text className="cardgame-full-label">{entry.label}</Text>
                        <View className="cardgame-full-stud" />
                    </View>
                </Button>}
                {/* ENTRY_END */}
                {!!message && <View className="cardgame-notice" onClick={() => session.retry()}>
                    <Text>{message}</Text>
                </View>}
            </View>
        </View>
    )
}
