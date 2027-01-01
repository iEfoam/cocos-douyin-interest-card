// 落地页保留滑动、教学和正式存档。所有命中测试都使用画布局部坐标。
import { useEffect, useRef, useState } from 'react'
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

// PROFILE_BEGIN
type RankPrompt = { shared:boolean, canShare:boolean, save:(hide:boolean)=>Promise<void>, refresh:()=>void }
// PROFILE_END
export default function IndexPage() {
    const [message, notify] = useState(policy.copy.preparing)
    const [session] = useState(() => new CardSession(false, data, scripts, policy, notify))
    // PROFILE_BEGIN
    const [profile, setProfile] = useState<RankPrompt>()
    const [busy, setBusy] = useState(false)
    const [failed, setFailed] = useState('')
    const pending = useRef(false)
    const copy = policy.copy
    const changeProfile = async (hide:boolean) => {
        if (!profile || pending.current) return
        pending.current = true
        setBusy(true)
        setFailed('')
        try {
            // 同步进入宿主授权调用，只有确认公开才请求资料。
            await profile.save(hide)
            if (!session.mounted) return
            setProfile(undefined)
            profile.refresh()
        } catch (error) {
            if (!session.mounted) return
            const reason = (error as {errMsg?:string})?.errMsg || String(error)
            if (/deny|denied|cancel|拒绝|取消|session changed|account changed/i.test(reason)) setProfile(undefined)
            else setFailed(session.sdk.describe(error).message || copy.profileError)
        } finally {
            pending.current = false
            if (session.mounted) setBusy(false)
        }
    }
    // PROFILE_END
    // SHARE_BEGIN
    useShareAppMessage(({ from }) => {
        const share = session.sdk.share(from)
        // 宿主要求落地页类型为字面量，菜单分享沿用默认列表。
        return share.targetType === 2 ? { targetType: share.targetType, path: share.path } as const : {}
    })
    // SHARE_END
    useReady(() => {
        // PROFILE_BEGIN
        session.sdk.cloud.setPrompt((prompt:RankPrompt) => {
            setFailed('')
            setProfile(prompt)
        })
        // PROFILE_END
        session.attach(Taro, typeof tt === 'undefined' ? Taro : tt)
        session.ready()
    })
    useDidShow(() => {
        // SHARE_BEGIN
        try { session.sdk.receive(Taro.getEnterOptionsSync?.()?.query ?? Taro.getLaunchOptionsSync?.()?.query) }
        catch { session.sdk.receive(undefined) }
        // SHARE_END
        session.show()
    })
    useDidHide(() => {
        // PROFILE_BEGIN
        // 恢复前台会重新识别账号，旧会话的操作入口一并失效。
        setProfile(undefined)
        // PROFILE_END
        session.hide()
    })
    useUnload(() => session.destroy())
    useEffect(() => () => session.destroy(), [session])
    return (
        <View className="relative flex h-screen w-full flex-col overflow-hidden"
            style={{backgroundColor:policy.landingColor}}>
            {/* 导航只影响普通流里的加载提示，画布独立覆盖整个视口。 */}
            <CustomNavSpace />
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
            {/* PROFILE_BEGIN */}
            {!message && !!profile && <View catchMove className="absolute inset-0 flex items-center justify-center"
                style={{backgroundColor:'rgba(26,10,34,0.68)',zIndex:10}}>
                <View style={{width:'86%',maxWidth:'336px',padding:'20px',boxSizing:'border-box',
                    backgroundColor:'#563553',border:'3px solid #efb570',borderRadius:'24px',color:'#fff1d3'}}>
                    <View className="text-center font-bold" style={{fontSize:'22px',color:'#ffdb85'}}>{copy.profileTitle}</View>
                    <View style={{fontSize:'15px',lineHeight:'23px',marginTop:'14px'}}>{copy.profileNotice}</View>
                    <View style={{fontSize:'14px',lineHeight:'21px',marginTop:'8px',color:failed?'#ffb7a2':'#e9cad9'}}>
                        {failed || copy.profileHint}
                    </View>
                    {!!profile.canShare && <View className="text-center font-bold" onClick={() => changeProfile(false)}
                        style={{marginTop:'18px',backgroundColor:'#ffc44b',borderRadius:'25px',lineHeight:'46px',
                            border:'2px solid #ffe597',color:'#673118'}}>
                        {busy ? copy.profileBusy : profile.shared ? copy.profileUpdate : copy.profileShare}
                    </View>}
                    <View className="flex items-center justify-center" style={{marginTop:'8px',minHeight:'44px'}}>
                        {!!((profile.shared || failed) && !busy) && <View style={{padding:'12px'}} onClick={() => changeProfile(true)}>{copy.profileHide}</View>}
                        {!busy && <View style={{padding:'12px'}} onClick={() => setProfile(undefined)}>{profile.shared ? copy.profileCancel : copy.profileSkip}</View>}
                        {!!(busy && !profile.canShare) && <Text>{copy.profileBusy}</Text>}
                    </View>
                </View>
            </View>}
            {/* PROFILE_END */}
            </View>
            {!!message && <View className="relative flex flex-1 items-center justify-center bg-amber-50 font-bold text-amber-950"
                onClick={() => session.retry()}><Text>{message}</Text></View>}
            {/* BUTTON_BEGIN */}
            {!message && <View className="relative"><Button openType="share">{policy.sdk.shareLabel}</Button></View>}
            {/* BUTTON_END */}
        </View>
    )
}
