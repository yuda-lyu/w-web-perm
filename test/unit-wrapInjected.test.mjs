//W 契約(部署方注入函數之包裝, server/wrapInjected.mjs)單元測試與站點不變式。對應 spec/設計要點與取捨.md ADR-023。
//  wrapInjected(fn, { failValue, onFail }): fn 之回傳(同步或 Promise)原樣回傳; 同步拋錯或 reject → 回 failValue, 並以 describeUpstream(err) 之結果呼叫 onFail
//  describeUpstream(err): reject 值(或 Error.message)屬 w-web-sso K 契約之 14 個 key → { upstream: key }; 否則 → { upstreamType, upstreamName }(只記型別與 Error.name, 絕不記原文)
//why: 部署方常以 w-web-sso 對外 helper(≤1.1.4)包裝 getUserByToken, 其 reject 字串含已代入系統介接權杖與使用者權杖之完整網址;
//  未包裝時原文經 pm2resolve 回前端、經 verifyConn 之 msg 入 srLog(修正前探測 tmp/probe-v3/result-before.json)。
//站點不變式(WRAP-SITE-*)為 sgud/rule/rulebook.md「注入函數只經 wrapInjected」之可執行版: 靜態掃描 server/WWebPerm.mjs(可執行碼行, 見 test/tools/srcScan.mjs)。
import assert from 'assert'
import path from 'path'
import { fileURLToPath } from 'url'
import { sourceLines, blankStrings } from './tools/srcScan.mjs'


const projRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

//舊版 w-web-sso helper 之失敗形狀(合成秘密)
const SECRET = 'SYNTH-WRAP-SECRET'
const OLD_HELPER_REJECT = `can not get user data by url[http://127.0.0.1:11007/api/getSsoUserInfor?token=${SECRET}-SYS&key=token&value=${SECRET}-USER]`

//w-web-sso K 契約之 14 個 key(與 sso 之同步點, 見 sgud/rule/rulebook.md)
const K_KEYS = [
    'invalidUrl', 'invalidTokenSelf', 'invalidTokenTar', 'invalidUserIdTar',
    'noTokenKeyValueInUrl', 'noTokenKeyUserIdInUrl', 'noTokenInUrl',
    'cannotGetUserByUrl', 'cannotGetUsersByUrl',
    'cannotGetUserDataByUrl', 'cannotGetUsersDataByUrl',
    'noUserDataByUrl', 'noUsersDataByUrl',
    'noUserDataAfterConvert',
]


describe('unit-wrapInjected', function() {

    let wrapInjected = null
    let describeUpstream = null
    let keysUpstream = null

    before(async function() {
        let m = await import('../server/wrapInjected.mjs')
        wrapInjected = m.default
        describeUpstream = m.describeUpstream
        keysUpstream = m.keysUpstream
    })

    //onFail 收集器
    let collect = () => {
        let calls = []
        let onFail = (d) => {
            calls.push(d)
        }
        return { calls, onFail }
    }

    //resolve 原樣(含物件身分), 引數原樣傳入, 不呼叫 onFail
    it('WRAP-001-resolve-passthrough', async function() {
        let user = { id: 'u1', name: 'n', email: 'e@x', isAdmin: 'y' }
        let got = null
        let c = collect()
        let f = wrapInjected(async (a, b) => {
            got = [a, b]
            return user
        }, { failValue: null, onFail: c.onFail })
        let r = await f('tk', 'from-x')
        assert.strict.equal(r, user)
        assert.strict.deepEqual(got, ['tk', 'from-x'])
        assert.strict.equal(c.calls.length, 0)
    })

    //非 Promise 回傳原樣; 否定結果(false / {} / '')不得被當成失敗改寫
    it('WRAP-002-sync-return-passthrough', async function() {
        let c = collect()
        assert.strict.equal(await wrapInjected(() => true, { failValue: false, onFail: c.onFail })(), true)
        assert.strict.equal(await wrapInjected(() => false, { failValue: 'FAIL', onFail: c.onFail })(), false)
        assert.strict.deepEqual(await wrapInjected(() => ({}), { failValue: null, onFail: c.onFail })(), {})
        assert.strict.equal(await wrapInjected(() => '', { failValue: null, onFail: c.onFail })(), '')
        assert.strict.equal(c.calls.length, 0)
    })

    //reject 舊版 helper 之字串(含合成秘密) → failValue; onFail 收到之物件不含秘密與網址, 只有型別
    it('WRAP-003-reject-string-with-secret', async function() {
        let c = collect()
        let r = await wrapInjected(() => Promise.reject(OLD_HELPER_REJECT), { failValue: null, onFail: c.onFail })('tk')
        assert.strict.equal(r, null)
        assert.strict.equal(c.calls.length, 1)
        let s = JSON.stringify(c.calls[0])
        assert.strict.ok(!s.includes(SECRET) && !s.includes('getSsoUserInfor') && !s.includes('http'), `onFail 不得含上游原文, 實得 ${s}`)
        assert.strict.deepEqual(c.calls[0], { upstreamType: 'string', upstreamName: '' })
    })

    //白名單 key(reject 字串或 Error.message)照記 upstream
    it('WRAP-004-whitelisted-key-recorded', async function() {
        assert.strict.deepEqual([...keysUpstream].sort(), [...K_KEYS].sort(), '白名單須恰為 w-web-sso K 契約之 14 個 key')
        for (let k of K_KEYS) {
            let c = collect()
            let r = await wrapInjected(() => Promise.reject(k), { failValue: null, onFail: c.onFail })()
            assert.strict.equal(r, null)
            assert.strict.deepEqual(c.calls, [{ upstream: k }], `reject '${k}'`)
            let c2 = collect()
            await wrapInjected(async () => {
                throw new Error(k)
            }, { failValue: null, onFail: c2.onFail })()
            assert.strict.deepEqual(c2.calls, [{ upstream: k }], `Error('${k}')`)
        }
    })

    //非白名單但像 key 之字串(本系統自家 key、key 形狀之秘密)不照記原文
    it('WRAP-005-non-whitelisted-key-shape-not-recorded', function() {
        assert.strict.deepEqual(describeUpstream('tokenNoPermission'), { upstreamType: 'string', upstreamName: '' })
        assert.strict.deepEqual(describeUpstream('SYNTHKEYSHAPEDSECRET'), { upstreamType: 'string', upstreamName: '' })
        assert.strict.deepEqual(describeUpstream(new Error('SYNTHKEYSHAPEDSECRET')), { upstreamType: 'object', upstreamName: 'Error' })
    })

    //Error 物件(含子類): 只記 Error.name; name 非名稱形狀者不記
    it('WRAP-006-error-object', async function() {
        let c = collect()
        let r = await wrapInjected(() => Promise.reject(new TypeError(`${SECRET} ${OLD_HELPER_REJECT}`)), { failValue: false, onFail: c.onFail })()
        assert.strict.equal(r, false)
        assert.strict.deepEqual(c.calls, [{ upstreamType: 'object', upstreamName: 'TypeError' }])
        let e = new Error('x')
        e.name = `${SECRET}-AS-NAME`
        assert.strict.deepEqual(describeUpstream(e), { upstreamType: 'object', upstreamName: '' })
    })

    //同步 throw → failValue(verify 系為 false)
    it('WRAP-007-sync-throw', async function() {
        let c = collect()
        let f = wrapInjected((user, from) => {
            throw new Error(`SYNTH-VERIFY-${SECRET}`)
        }, { failValue: false, onFail: c.onFail })
        let r = await f({ id: 'u' }, 'getUserByToken')
        assert.strict.equal(r, false)
        assert.strict.equal(c.calls.length, 1)
        assert.strict.ok(!JSON.stringify(c.calls[0]).includes(SECRET))
        assert.strict.deepEqual(c.calls[0], { upstreamType: 'object', upstreamName: 'Error' })
    })

    //各型別之 reject 值: 只記型別
    it('WRAP-008-other-reject-types', function() {
        assert.strict.deepEqual(describeUpstream(undefined), { upstreamType: 'undefined', upstreamName: '' })
        assert.strict.deepEqual(describeUpstream(null), { upstreamType: 'null', upstreamName: '' })
        assert.strict.deepEqual(describeUpstream(12345), { upstreamType: 'number', upstreamName: '' })
        assert.strict.deepEqual(describeUpstream([SECRET]), { upstreamType: 'array', upstreamName: '' })
        assert.strict.deepEqual(describeUpstream({ kind: 'request', status: 0, message: OLD_HELPER_REJECT }), { upstreamType: 'object', upstreamName: '' })
        assert.strict.deepEqual(describeUpstream({ message: 'cannotGetUserByUrl' }), { upstream: 'cannotGetUserByUrl' })
    })

    //onFail 本身拋錯不影響「失敗＝否定結果」; 未給 onFail 亦可
    it('WRAP-009-onFail-throws-or-missing', async function() {
        let r = await wrapInjected(() => Promise.reject(OLD_HELPER_REJECT), {
            failValue: null,
            onFail: () => {
                throw new Error('log down')
            },
        })()
        assert.strict.equal(r, null)
        assert.strict.equal(await wrapInjected(() => Promise.reject(OLD_HELPER_REJECT), { failValue: false })(), false)
        //thenable 之 reject 亦攔截
        let thenable = { then: (res, rej) => rej(OLD_HELPER_REJECT) }
        assert.strict.equal(await wrapInjected(() => thenable, { failValue: null })(), null)
    })

    //onlyTrue(verify* 用, R-CHECK-01; D1「只有恰為 true 才放行」): true 放行、false 為一般之否決(不警告), 其餘任何值(含非布林之真值)一律否決並警告一筆, 只記型別不記值
    let NOT_BOOLEANS = [
        ['1', 1, 'number'],
        ['0', 0, 'number'],
        ['NaN', NaN, 'number'],
        ['字串 true', 'true', 'string'],
        ['字串 y', 'y', 'string'],
        ['空字串', '', 'string'],
        ['空物件', {}, 'object'],
        ['含秘密之物件', { ok: true, token: SECRET }, 'object'],
        ['空陣列', [], 'array'],
        ['陣列 [true]', [true], 'array'],
        ['布林包裝物件', Object(true), 'object'],
        ['函數', () => true, 'function'],
        ['symbol', Symbol('y'), 'symbol'],
        ['bigint', BigInt(1), 'bigint'],
        ['null', null, 'null'],
        ['undefined', undefined, 'undefined'],
    ]
    for (let [label, v, type] of NOT_BOOLEANS) {
        it(`WRAP-010-onlyTrue-rejects-non-boolean: 回傳 ${label}(同步與 Promise) → false, 警告恰一筆 { reason: 'notBoolean', upstreamType: '${type}' }`, async function() {
            for (let fn of [() => v, async () => v]) {
                let c = collect()
                let r = await wrapInjected(fn, { failValue: false, onlyTrue: true, onFail: c.onFail })({ id: 'u' }, 'main')
                assert.strict.equal(r, false)
                assert.strict.deepEqual(c.calls, [{ reason: 'notBoolean', upstreamType: type }])
            }
        })
    }

    it('WRAP-011-onlyTrue-boolean: true 放行、false 為一般之否決, 皆不警告; 拋錯者之紀錄形狀與未給 onlyTrue 時相同', async function() {
        for (let v of [true, false]) {
            for (let fn of [() => v, async () => v]) {
                let c = collect()
                assert.strict.equal(await wrapInjected(fn, { failValue: false, onlyTrue: true, onFail: c.onFail })(), v)
                assert.strict.deepEqual(c.calls, [])
            }
        }
        let c = collect()
        assert.strict.equal(await wrapInjected(() => Promise.reject(new TypeError(SECRET)), { failValue: false, onlyTrue: true, onFail: c.onFail })(), false)
        assert.strict.deepEqual(c.calls, [{ upstreamType: 'object', upstreamName: 'TypeError' }])
        //未給 onlyTrue 者(getUserByToken)原樣回傳, 不受影響
        let c2 = collect()
        assert.strict.equal(await wrapInjected(() => 1, { failValue: null, onFail: c2.onFail })(), 1)
        assert.strict.deepEqual(c2.calls, [])
    })

    //timeoutMs(R-CHECK-01): 逾時視同失敗(回 failValue)並警告一筆 { reason: 'timeout' }; 以短時限驗證, 不等 10 秒
    it('WRAP-012-timeout: 永不落定者於時限後回 failValue, 警告恰一筆 { reason: \'timeout\' }; 三種 failValue 用法皆同', async function() {
        for (let [failValue, onlyTrue] of [[null, false], [false, true], [false, false]]) {
            let c = collect()
            let r = await wrapInjected(() => new Promise(() => {}), { failValue, onlyTrue, timeoutMs: 20, onFail: c.onFail })('tk')
            assert.strict.equal(r, failValue)
            assert.strict.deepEqual(c.calls, [{ reason: 'timeout' }])
        }
    })

    it('WRAP-013-timeout-late-result: 逾時後才得到之結果捨棄(resolve true 不改變否決; reject 不成為未處理之拒絕, 亦不再警告)', async function() {
        let unhandled = []
        let onUnhandled = (e) => {
            unhandled.push(e)
        }
        process.on('unhandledRejection', onUnhandled)
        try {
            for (let late of ['resolve', 'reject']) {
                let c = collect()
                let settle = null
                let pm = new Promise((resolve, reject) => {
                    settle = (late === 'resolve') ? () => resolve(true) : () => reject(new Error(SECRET))
                })
                let r = await wrapInjected(() => pm, { failValue: false, onlyTrue: true, timeoutMs: 20, onFail: c.onFail })()
                assert.strict.equal(r, false)
                settle()
                await pm.catch(() => {}) //該結果已落定
                await new Promise((resolve) => setImmediate(resolve)) //unhandledRejection 於微任務清空後發出
                assert.strict.deepEqual(c.calls, [{ reason: 'timeout' }], late)
            }
            assert.strict.deepEqual(unhandled, [])
        }
        finally {
            process.off('unhandledRejection', onUnhandled)
        }
    })

    it('WRAP-014-timeout-only-own-layer: 注入函數自身以 code 為 TIMEOUT 之錯誤 reject → 記為上游失敗(型別與名稱), 不記為本層逾時', async function() {
        let c = collect()
        let r = await wrapInjected(() => Promise.reject(Object.assign(new Error('mine'), { code: 'TIMEOUT' })), { failValue: null, timeoutMs: 60000, onFail: c.onFail })()
        assert.strict.equal(r, null)
        assert.strict.deepEqual(c.calls, [{ upstreamType: 'object', upstreamName: 'Error' }])
    })

    it('WRAP-016-unreadable-error: 注入函數拋出之值讀不出 message 或 name(取值器拋錯、已撤銷之 Proxy)者, 仍回 failValue, upstreamType 記 unknown', async function() {
        let e1 = new Error('x')
        let e2 = new Error('x')
        let get = () => {
            throw new Error('getter')
        }
        Object.defineProperty(e1, 'message', { get })
        Object.defineProperty(e2, 'name', { get })
        let { proxy, revoke } = Proxy.revocable({}, {})
        revoke()
        for (let bad of [e1, e2, proxy]) {
            let fnThrow = () => {
                throw bad
            }
            for (let fn of [fnThrow, () => Promise.reject(bad)]) {
                let fails = []
                assert.strict.equal(await wrapInjected(fn, { failValue: false, onlyTrue: true, timeoutMs: 1000, onFail: (d) => fails.push(d) })(), false)
                assert.strict.deepEqual(fails, [{ upstreamType: 'unknown', upstreamName: '' }])
            }
        }
    })

    it('WRAP-015-timeout-timer: 時限內落定者原樣回傳且不留計時器; 計時自呼叫起(每次呼叫各別計時); 未給 timeoutMs 者不起計時器', async function() {
        let nTimer = () => process.getActiveResourcesInfo().filter((s) => s === 'Timeout').length
        await new Promise((resolve) => setImmediate(resolve)) //mocha 於測試函數返回 Promise 之後才起自己之計時器, 先讓出一輪再取基準
        let n0 = nTimer()
        let release = null
        let pend = () => new Promise((resolve) => {
            release = () => resolve(true)
        })
        let f = wrapInjected(pend, { failValue: false, onlyTrue: true, timeoutMs: 60000 })
        assert.strict.equal(nTimer(), n0, '只包裝不呼叫者不起計時器')
        for (let i = 0; i < 2; i++) {
            let pm = f()
            await new Promise((resolve) => setImmediate(resolve))
            assert.strict.equal(nTimer(), n0 + 1, '等待中恰一個計時器')
            release()
            assert.strict.equal(await pm, true)
            assert.strict.equal(nTimer(), n0, '落定後計時器已清除')
        }
        let g = wrapInjected(pend, { failValue: false })
        let pm = g()
        await new Promise((resolve) => setImmediate(resolve))
        assert.strict.equal(nTimer(), n0, '未給 timeoutMs 不計時')
        release()
        assert.strict.equal(await pm, true)
    })

})


//—— 站點不變式: 靜態掃描(不需 server/wrapInjected.mjs 存在, 修正前即可獨立執行) ——

//注入函數為三個建構子參數. 原第四個 opt.getUserById(2026-09-25 納入, ADR-023)隨 w-serv-orm 1.1.9 移除而刪除(2026-10-14, ADR-026):
//給值即於建構時由 checkOptRemoved 拋錯, 不再讀取、包裝或轉交(規則帳本 R-ORM-03; unit-wwebperm-init SITE-OPT-001)
const NAMES = ['getUserByToken', 'verifyClientUser', 'verifyAppUser']


describe('unit-wrapInjected-sites', function() {

    let fp = path.join(projRoot, 'server', 'WWebPerm.mjs')

    //三個注入函數(建構子參數)各恰有一處包裝指派, 且在 srLog 初始化之後
    it('WRAP-SITE-001-wrap-assignments-after-srLog-init', function() {
        let ls = sourceLines(fp, 'code')
        let srLogInit = ls.find((l) => /let srLog = srLogInit\(\{ logFd, /.test(l.text))
        assert.strict.ok(srLogInit, '找不到 srLog 初始化')
        let bad = []
        for (let nm of NAMES) {
            let hits = ls.filter((l) => new RegExp(`^\\s*${nm}\\s*=\\s*wrapInjected\\(\\s*${nm}\\b`).test(l.text))
            if (hits.length !== 1) {
                bad.push(`${nm}: 包裝指派應恰 1 處, 實得 ${hits.length}`)
            }
            else if (hits[0].no <= srLogInit.no) {
                bad.push(`${nm}: 包裝指派(:${hits[0].no})須在 srLog 初始化(:${srLogInit.no})之後`)
            }
        }
        assert.strict.deepEqual(bad, [], bad.join('\n'))
    })

    //包裝指派之前, 原始參數只允許出現在函數簽名與參數檢查(isfun / 'invalid xxx' 之 console 與 throw); 不得被呼叫或另存別名
    it('WRAP-SITE-002-no-direct-use-of-originals-before-wrap', function() {
        let ls = sourceLines(fp, 'code')
        let bad = []
        for (let nm of NAMES) {
            let wrap = ls.find((l) => new RegExp(`^\\s*${nm}\\s*=\\s*wrapInjected\\(\\s*${nm}\\b`).test(l.text))
            let limit = wrap ? wrap.no : Infinity
            let allowed = [
                /^\s*function WWebPerm\(/,
                new RegExp(`isfun\\(${nm}\\)`),
                new RegExp(`console\\.log\\('invalid ${nm}', typeof ${nm}\\)`), //mig-perm(20261029): 參數檢查失敗之 console 只印 typeof, 不印值(R-DIAG-01 D2; unit-ormDiag SITE-DIAG-006)
                new RegExp(`throw new Error\\('invalid ${nm}'\\)`),
            ]
            for (let l of ls) {
                if (l.no >= limit) {
                    break
                }
                if (!new RegExp(`\\b${nm}\\b`).test(blankStrings(l.text))) {
                    continue
                }
                if (allowed.some((re) => re.test(l.text))) {
                    continue
                }
                bad.push(`${nm} 於包裝前被直接使用 WWebPerm.mjs:${l.no}: ${l.text.trim()}`)
            }
        }
        assert.strict.deepEqual(bad, [], `${bad.length} 處:\n${bad.join('\n')}`)
    })

    //R-CHECK-01: 三個注入函數皆帶時限, 兩個檢查函數另只收 true; 檢查結果以 `!== true` 判定(不得以真假值判定); 同一個時限交給 w-serv-hapi
    it('WRAP-SITE-003-timeout-and-only-true: 三處包裝皆帶 timeoutMs: checkTimeoutMs, verify* 另帶 onlyTrue: true; 三處檢查結果以 b !== true 判定; checkTimeoutMs 交給 WServHapiServer', function() {
        let ls = sourceLines(fp, 'code')
        for (let nm of NAMES) {
            let hit = ls.find((l) => new RegExp(`^\\s*${nm}\\s*=\\s*wrapInjected\\(\\s*${nm}\\b`).test(l.text))
            assert.strict.ok(hit && /\btimeoutMs: checkTimeoutMs\b/.test(hit.text), `${nm} 之包裝須帶 timeoutMs: checkTimeoutMs`)
            assert.strict.equal(/\bonlyTrue: true\b/.test(hit.text), nm !== 'getUserByToken', `${nm} 之 onlyTrue`)
        }
        let nCall = ls.filter((l) => /\blet b = verify(Client|App)User\(/.test(l.text)).length
        let nCheck = ls.filter((l) => /^\s*if \(b !== true\) \{/.test(l.text)).length
        assert.strict.equal(nCall, 3, '檢查函數之呼叫處')
        assert.strict.equal(nCheck, nCall, '每處檢查結果皆以 b !== true 判定')
        assert.strict.equal(ls.filter((l) => /^\s*if \(!b\) \{/.test(l.text)).length, 0, '不得以真假值判定檢查結果')
        let code = ls.map((l) => l.text).join('\n')
        let i0 = code.indexOf('let optWServHapiServer = {')
        assert.strict.ok(i0 >= 0 && /^\s*checkTimeoutMs,[ \t]*$/m.test(code.slice(i0)), 'optWServHapiServer 須帶 checkTimeoutMs')
    })

})
