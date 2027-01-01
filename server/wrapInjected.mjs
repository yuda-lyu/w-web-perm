import get from 'lodash-es/get.js'
import isestr from 'wsemi/src/isestr.mjs'
import isarr from 'wsemi/src/isarr.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import pmTimeout from 'wsemi/src/pmTimeout.mjs'


//wrapInjected: 部署方注入函數(getUserByToken / verifyClientUser / verifyAppUser)之包裝(W 契約, spec/設計要點與取捨.md ADR-023)
//why: 注入函數拋錯或 reject 時原會被 await 原樣上拋, 其原文經 pm2resolve 回前端、經 verifyConn 之 msg 入 srLog、經 error 事件印出;
//部署方常以 w-web-sso 對外 helper(≤1.1.4)包裝 getUserByToken, 其 reject 字串含已代入系統介接權杖與使用者權杖之完整網址(修正前探測實證)。
//包裝後失敗視同否定結果(由呼叫端給 failValue), 走各呼叫點既有之查無 / 無權限分支回自家 key; 上游原文不回前端、不入 log。
//逾時(timeoutMs)與檢查函數回傳非布林者(onlyTrue)同樣視同否定結果(ADR-054)。


//keysUpstream: 上游失敗可照記之 key 白名單 = w-web-sso 對外 helper 之 K 契約 14 個 key(w-web-sso ADR-068)
//與 sso 之同步點: sso 之 K 契約增減 key 時須同步本表(見 sgud/rule/rulebook.md「權杖不外洩」)
let keysUpstream = [
    'invalidUrl',
    'invalidTokenSelf',
    'invalidTokenTar',
    'invalidUserIdTar',
    'noTokenKeyValueInUrl',
    'noTokenKeyUserIdInUrl',
    'noTokenInUrl',
    'cannotGetUserByUrl',
    'cannotGetUsersByUrl',
    'cannotGetUserDataByUrl',
    'cannotGetUsersDataByUrl',
    'noUserDataByUrl',
    'noUsersDataByUrl',
    'noUserDataAfterConvert',
]


//reName: Error.name 之名稱形狀(同 w-web-sso helper 診斷之 errName), 不符者不記(name 亦可被設為任意字串)
let reName = /^[A-Za-z]{1,40}$/


/**
 * 描述上游失敗, 供寫入 log: 絕不含上游原文
 * - reject 值(字串)或其 message 屬白名單 key → { upstream: key }
 * - 其餘 → { upstreamType, upstreamName }: 型別(null / array / typeof)與名稱形狀之 Error.name(無則 '')
 * - 讀不出者(message、name 為會拋錯之取值器, 或已撤銷之 Proxy)→ upstreamType 為 'unknown': 本層仍須依失敗處置, 不得因此 reject
 *
 * @param {*} err 輸入注入函數拋出或 reject 之值
 * @returns {Object} 回傳描述物件
 */
function describeUpstream(err) {
    try {
        let key = isestr(err) ? err : get(err, 'message')
        if (isestr(key) && keysUpstream.includes(key)) {
            return { upstream: key }
        }
        let upstreamType = typeOf(err)
        let name = get(err, 'name')
        let upstreamName = (isestr(name) && reName.test(name)) ? name : ''
        return { upstreamType, upstreamName }
    }
    catch (e) {
        return { upstreamType: 'unknown', upstreamName: '' }
    }
}


//typeOf: 值之型別文字(null / array / 其餘為 typeof), 供寫入 log; 不含值
function typeOf(v) {
    return (v === null) ? 'null' : (isarr(v) ? 'array' : typeof v)
}


/**
 * 包裝注入函數: 回傳(同步或 Promise)原樣回傳; 同步拋錯或 reject 回 failValue, 並以 describeUpstream(err) 呼叫 onFail
 * 包裝後一律回 Promise(呼叫端之 isThenable 判斷照常)
 *
 * 檢查函數之處置(規則帳本 R-CHECK-01, ADR-054; 跨套件規格〈服務端之檢測原則〉D1):
 * - 只收 true(opt.onlyTrue): 恰為 true 才通過, false 為一般之否決; 其他值(含非布林之真值)一律否決, 並以 { reason: 'notBoolean', upstreamType } 呼叫 onFail(只記型別, 不記值)
 * - 時限(opt.timeoutMs): 每次呼叫各別計時, 逾時視同失敗(回 failValue), 並以 { reason: 'timeout' } 呼叫 onFail; 其後才得到之結果捨棄.
 *   只對回傳 Promise 者有效: 同步執行之函數無法中斷, 佔住執行緒期間計時器亦不觸發
 *
 * @param {Function} fn 輸入注入函數
 * @param {Object} [opt={}] 輸入設定物件
 * @param {*} [opt.failValue=null] 輸入失敗時之回傳值(getUserByToken 為 null 等同查無, verify* 為 false 等同無權限)
 * @param {Boolean} [opt.onlyTrue=false] 輸入是否只收布林值(verify* 用), 為 true 時回傳非布林者視為否決
 * @param {Integer} [opt.timeoutMs=null] 輸入等候之時限正整數, 單位 ms, 未給則不限時
 * @param {Function} [opt.onFail=null] 輸入失敗時之紀錄函數, 只收到 describeUpstream 之結果或上列之 { reason, ... }(收不到上游原文與回傳值); 其自身拋錯不影響回傳
 * @returns {Function} 回傳包裝後之函數
 */
function wrapInjected(fn, opt = {}) {
    let failValue = get(opt, 'failValue', null)
    let onlyTrue = get(opt, 'onlyTrue', false) === true
    let timeoutMs = get(opt, 'timeoutMs', null)
    let onFail = get(opt, 'onFail', null)
    let report = (d) => {
        if (isfun(onFail)) {
            try {
                onFail(d)
            }
            catch (e) {} //紀錄失敗不改變「失敗＝否定結果」之語意
        }
    }
    return async (...args) => {
        let isTimeout = false //是否為本層之逾時(注入函數自身亦可能以 code 為 TIMEOUT 之錯誤 reject, 故以 pmTimeout 之事件判定, 不看錯誤內容)
        try {
            let r = fn(...args)
            if (timeoutMs !== null) {
                r = pmTimeout(Promise.resolve(r), timeoutMs, {
                    onTrace: (e) => {
                        if (e.type === 'timeout') {
                            isTimeout = true
                        }
                    },
                })
            }
            r = await r //await 於 try 內: 同步拋錯、reject 與 thenable 之 reject 皆攔截
            if (onlyTrue && r !== true && r !== false) {
                report({ reason: 'notBoolean', upstreamType: typeOf(r) })
                return failValue
            }
            return r
        }
        catch (err) {
            report(isTimeout ? { reason: 'timeout' } : describeUpstream(err))
            return failValue
        }
    }
}


export {
    keysUpstream,
    describeUpstream
}
export default wrapInjected
