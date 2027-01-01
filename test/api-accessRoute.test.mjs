//路由與注入函數之把關(真後端; 規則帳本 R-ACCESS-01、R-CHECK-01、R-SYNC-PREAUTH-01、R-INIT-01; spec/設計要點與取捨.md ADR-054; 跨套件規格〈服務端之檢測原則〉D1、D3、D6)
//
//規格句:
//  AR-1 執行中伺服器之全部路由, 恰為授權對照表(test/tools/accessTable.mjs)所列者; 資料通道可呼叫之函數亦同
//  AR-2 啟動時產生 index.html 失敗者記 srLog(event 'boot-genEntry'), 服務照常
//  AR-3 部署方之檢查函數 verifyClientUser、verifyAppUser 只有恰為 true 才通過; 回傳非布林者一律拒絕並記一筆警告(只記型別, 不記值); 回傳 false 為一般之否決, 不記警告
//  AR-4 三個注入函數之每次呼叫有時限 opt.checkTimeoutMs, 逾時視同失敗並記警告; 其後恢復正常者照常服務
//       兩個注入函數各自未逾時而合計逾時者, 資料通道已拒絕該請求, 稽核日誌記為失敗(msg 'verifyConnTimeout'), 不記成通過
//  AR-5 POST /syncAndReplaceTabs 於收取請求本體之前驗證呼叫者, 未通過者不必送完本體即得到回覆; 回覆與先前相同(HTTP 200、{ state:'error', msg:<語系鍵> }); 通過者照常; 處理函數內再驗一次.
//       未通過者之本體不收取(D3), 故本體很大而仍在傳送者可能只看到連線中斷; 兩種結果皆零寫入, 服務照常
//  AR-6 requireAdmin 讀庫失敗者拒絕(userNotAdmin、零寫入)並記原因(event 'requireAdmin-read-fail', 只有錯誤類別與代碼)
//  AR-7 同步端點之 rows: 空陣列拒 invalidRowsInPayload; 元素不是資料列者不論幾個皆拒 invalidRows
//
//輸入空間:
//  AR-3 檢查結果 {true, false, 非布林 9 種} × 站點 {/api/getPerm, 資料通道連線閘, /api/getPermUserInfor, /syncAndReplaceTabs, 系統服務用途經資料通道}
//  AR-4 不落定之函數 {getUserByToken, verifyClientUser, verifyAppUser} × 站點 {/api/getPerm, 資料通道, /api/getPermUserInfor, /syncAndReplaceTabs}
//  AR-5 呼叫者 {無 token, 無效 token, 一般使用者, 部署方否決} × 本體 {未送完, 一般大小而一次送完, 很大而一次送完}; 通過者 {送完, 本體收取期間轉為不通過}
//  刻意不測: 框架通訊路由(/api/main 等)之先驗證後收本體(由 w-conver-hapi 自測); 預設 10000 之實際等待(值由 unit-wwebperm-init 釘住, 不實際等 10 秒)
//跑法(需測試鎖): npx mocha test/api-accessRoute.test.mjs --timeout 180000
import assert from 'assert/strict'
import http from 'http'
import { ROUTES, FRAMEWORK_ROUTES, FUNCS, TABLE_FUNCS, SYS_FUNCS_PUBLIC } from './tools/accessTable.mjs'
import { startRouteBackend } from './tools/routeBackend.mjs'

const PORT = 8576 //專屬 api-accessRoute 與 api-editModeSave(登記於 test/tools/e2ePorts.mjs 之 OTHER_TEST_PORTS)
const NORMAL = { getUser: 'normal', verifyClient: 'normal', verifyApp: 'normal', usersSelectFailAt: 0 }
//NON_BOOL: 非布林之回傳(名稱見 routeChild.mjs 之 KINDS)與警告所記之型別
const NON_BOOL = [['one', 'number'], ['zero', 'number'], ['strTrue', 'string'], ['strY', 'string'], ['strEmpty', 'string'], ['obj', 'object'], ['arr', 'array'], ['null', 'null'], ['undefined', 'undefined']]
const WAIT_MS = 20000 //等候單一回應之上限(只為防懸置)
//CLOSED_CODES: 伺服器回覆後即關閉連線而本體尚在傳送時, 請求端所見之代碼(node:net 與 undici)
const CLOSED_CODES = ['ECONNRESET', 'EPIPE', 'ECONNABORTED', 'UND_ERR_SOCKET']


//codeOfErr: fetch 失敗之代碼(在 cause.code; 逾時等無代碼者回錯誤名稱, 使其不會被當成連線中斷)
let codeOfErr = (err) => String((err.cause && err.cause.code) || err.name)


//getJson: 取回應並解析; 逾 WAIT_MS 未回者中止並拋錯
let getJson = async (url, init = {}) => {
    let r = await fetch(url, { ...init, signal: AbortSignal.timeout(WAIT_MS) })
    return { status: r.status, body: await r.json() }
}


//openPost: 以 node:http 開一個 POST, 只送標頭與本體之前段; 回 { res: Promise<{status, body}>, finish(rest) }
let openPost = (url, length, head) => {
    let req = null
    let res = new Promise((resolve, reject) => {
        let timer = setTimeout(() => {
            req.destroy()
            reject(new Error(`${WAIT_MS} ms 內未得到回應`))
        }, WAIT_MS)
        req = http.request(url, { method: 'POST', agent: false, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': length } }, (r) => {
            let bs = []
            r.on('data', (b) => bs.push(b))
            r.on('end', () => {
                clearTimeout(timer)
                resolve({ status: r.statusCode, body: JSON.parse(Buffer.concat(bs).toString('utf8')) })
            })
        })
        req.on('error', (err) => {
            clearTimeout(timer)
            reject(err) //已得到回應者, 其後之連線關閉不影響已 resolve 之結果
        })
        req.write(head)
    })
    return {
        res,
        finish: (rest) => req.end(rest),
        close: () => req.destroy(),
    }
}


describe('api-accessRoute (路由與注入函數之把關; R-ACCESS-01、R-CHECK-01、R-SYNC-PREAUTH-01)', function() {
    this.timeout(60000)

    describe('一般設定', function() {

        let be = null
        let urlSync = (token, keyTable = 'grups') => `${be.base}/syncAndReplaceTabs?${token === null ? '' : `token=${token}&`}keyTable=${keyTable}`
        let bodyOf = (from, n = 1) => JSON.stringify({ from, rows: Array.from({ length: n }, (v, i) => ({ srcKey: `${from}-${i}`, order: i, name: `${from}-n${i}`, description: '', cpemis: '{}' })) })
        let rowsOfFrom = async (from) => {
            let r = await be.rpc('grups.select', [], 'sys')
            assert.equal(r.state, 'success')
            return r.output.filter((v) => v.from === from)
        }

        before(async function() {
            be = await startRouteBackend('api-accessRoute', PORT, { modeEditTargets: 'y' })
        })

        afterEach(async function() {
            await be.ipc('set', { kp: NORMAL })
        })

        after(async function() {
            if (be !== null) {
                await be.stop()
            }
        })

        it('AR-001 執行中伺服器之路由與可呼叫之函數恰為授權對照表所列者', async function() {
            let sort = (vs) => vs.map((v) => `${v.method.toUpperCase()} ${v.path}`).sort()
            assert.deepEqual(sort(await be.ipc('table')), sort([...ROUTES, ...FRAMEWORK_ROUTES]))
            let r = await be.rpc('[sys:getFuncList]', [], 'sys')
            assert.equal(r.state, 'success')
            assert.deepEqual([...r.output].sort(), [...FUNCS, ...TABLE_FUNCS].map((v) => v.name).sort())
            assert.deepEqual(SYS_FUNCS_PUBLIC, ['[sys:getFuncList]'])
        })

        it('AR-002 產生 index.html 失敗(目前目錄無 dist): 記 srLog error boot-genEntry(固定鍵與錯誤摘要), 服務照常', async function() {
            let { line } = await be.waitLog((o) => o.event === 'boot-genEntry')
            assert.deepEqual({ level: line.level, key: line.key, err: line.err }, { level: 50, key: 'entryHtmlFailed', err: '(Error)' })
            let r = await getJson(`${be.base}/api/getPerm?token=member`)
            assert.equal(r.body.state, 'success', JSON.stringify(r.body).slice(0, 200))
        })

        //SITES: 檢查函數 × 站點; call 回 { ok, msg }
        let toOut = (r) => ({ ok: r.body.state === 'success', msg: typeof r.body.msg === 'string' ? r.body.msg : '' })
        let toRpc = (r) => ({ ok: r.state === 'success', msg: typeof r.msg === 'string' ? r.msg : '' })
        const SITES = [
            { fn: 'verifyClient', name: 'verifyClientUser', label: '/api/getPerm', call: async () => toOut(await getJson(`${be.base}/api/getPerm?token=member`)), deny: 'userNoPermission' },
            { fn: 'verifyClient', name: 'verifyClientUser', label: '資料通道', call: async () => toRpc(await be.rpc('getWebInfor', [], 'sys')), deny: 'permission denied' },
            { fn: 'verifyApp', name: 'verifyAppUser', label: '/api/getPermUserInfor', call: async () => toOut(await getJson(`${be.base}/api/getPermUserInfor?token=app-sys&userId=id-for-peter`)), deny: 'userNoPermission' },
            { fn: 'verifyApp', name: 'verifyAppUser', label: '/syncAndReplaceTabs', call: async () => toOut(await getJson(urlSync('app-sys'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: bodyOf('ar3') })), deny: 'userNoPermission' },
            { fn: 'verifyApp', name: 'verifyAppUser', label: '資料通道(系統服務用途)', call: async () => toRpc(await be.rpc('getWebInfor', [], 'app-sys')), deny: 'permission denied' },
        ]

        for (let s of SITES) {
            it(`AR-003 ${s.name} × ${s.label}: 只有 true 通過; false 否決而不記警告; 非布林 ${NON_BOOL.length} 種皆拒絕並記警告(只記型別)`, async function() {
                await be.ipc('set', { kp: { [s.fn]: 'true' } })
                assert.deepEqual(await s.call().then((r) => r.ok), true, '對照: true 通過')
                await be.ipc('set', { kp: { [s.fn]: 'false' } })
                let n0 = be.readLog().length
                assert.deepEqual(await s.call(), { ok: false, msg: s.deny }, 'false 否決')
                for (let [kind, type] of NON_BOOL) {
                    await be.ipc('set', { kp: { [s.fn]: kind } })
                    assert.deepEqual(await s.call(), { ok: false, msg: s.deny }, `回傳 ${kind} 應拒絕`)
                    let { lines } = await be.waitLog((o) => o.event === `inject-${s.name}-fail` && o.upstreamType === type && o.reason === 'notBoolean', n0)
                    //檔案內之次序即寫入次序: false 之後之第一筆 inject 警告須屬第一種非布林值(false 本身不記)
                    let first = lines.find((o) => o.event === `inject-${s.name}-fail`)
                    assert.equal(first.upstreamType, NON_BOOL[0][1])
                    for (let o of lines.filter((v) => v.event === `inject-${s.name}-fail`)) {
                        assert.deepEqual(Object.keys(o).filter((k) => !['level', 'time', 'pid', 'hostname'].includes(k)).sort(), ['event', 'reason', 'upstreamType'], '警告只有事件、原因與型別')
                    }
                }
            })
        }

        //CALLERS: 未通過者與其回覆
        const CALLERS = [
            { label: '無 token', token: null, msg: 'tokenNoPermission' },
            { label: '無效 token', token: 'bad', msg: 'cannotFindUserFromToken' },
            { label: '一般使用者', token: 'member', msg: 'userNotAdmin' },
            { label: '部署方否決', token: 'app-sys', msg: 'userNoPermission', kp: { verifyApp: 'false' } },
        ]

        for (let c of CALLERS) {
            it(`AR-005 同步端點 ${c.label}: 本體未送完即得到回覆(HTTP 200, ${c.msg}), 零寫入`, async function() {
                await be.ipc('set', { kp: c.kp || {} })
                let body = bodyOf('ar5')
                let p = openPost(urlSync(c.token), body.length + 1000, body.slice(0, 10))
                try {
                    assert.deepEqual(await p.res, { status: 200, body: { state: 'error', msg: c.msg } })
                }
                finally {
                    p.close()
                }
                assert.deepEqual(await rowsOfFrom('ar5'), [])
            })

            it(`AR-005 對照 ${c.label}: 一般大小之本體一次送完者連續 20 次皆得到相同回覆`, async function() {
                await be.ipc('set', { kp: c.kp || {} })
                let body = bodyOf('ar5')
                for (let i = 0; i < 20; i++) {
                    let r = await getJson(urlSync(c.token), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body })
                    assert.deepEqual(r, { status: 200, body: { state: 'error', msg: c.msg } }, `第 ${i + 1} 次`)
                }
                assert.deepEqual(await rowsOfFrom('ar5'), [])
            })

            it(`AR-005 ${c.label}: 很大之本體一次送完者得到相同回覆或連線中斷(不收本體之結果), 不得為其他; 零寫入, 服務照常`, async function() {
                await be.ipc('set', { kp: c.kp || {} })
                let body = JSON.stringify({ from: 'ar5', rows: [{ srcKey: 'x', name: 'x', description: 'x'.repeat(900 * 1000) }] })
                for (let i = 0; i < 10; i++) {
                    let r = await getJson(urlSync(c.token), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }).catch((err) => ({ closed: codeOfErr(err) }))
                    if ('closed' in r) {
                        assert.ok(CLOSED_CODES.includes(r.closed), `第 ${i + 1} 次: ${r.closed}`)
                        continue
                    }
                    assert.deepEqual(r, { status: 200, body: { state: 'error', msg: c.msg } }, `第 ${i + 1} 次`)
                }
                assert.deepEqual(await rowsOfFrom('ar5'), [])
            })
        }

        it('AR-005 通過者: 本體送完後照常寫入; 驗證做兩次(收取本體之前、處理函數內)', async function() {
            let body = bodyOf('ar5ok', 2)
            await be.ipc('counts', { reset: true })
            let p = openPost(urlSync('app-sys'), body.length, body.slice(0, 10))
            //收取本體之前已驗證: 尚未送完時部署方函數已被呼叫一次(以計數輪詢, 逾時由 mocha 之上限處理)
            while ((await be.ipc('counts')).verifyApp < 1) {
                await new Promise((resolve) => setTimeout(resolve, 20))
            }
            let mid = await be.ipc('counts')
            assert.deepEqual([mid.getUser, mid.verifyApp], [1, 1])
            assert.deepEqual(await rowsOfFrom('ar5ok'), [])
            await be.ipc('counts', { reset: true })
            p.finish(body.slice(10))
            let r = await p.res
            assert.equal(r.body.state, 'success', JSON.stringify(r.body))
            let end = await be.ipc('counts')
            assert.deepEqual([end.getUser, end.verifyApp], [1, 1])
            assert.deepEqual((await rowsOfFrom('ar5ok')).map((v) => v.name).sort(), ['ar5ok-n0', 'ar5ok-n1'])
        })

        it('AR-005 本體收取期間轉為不通過者: 處理函數內之第二次驗證拒絕, 零寫入', async function() {
            let body = bodyOf('ar5mid')
            await be.ipc('counts', { reset: true })
            let p = openPost(urlSync('app-sys'), body.length, body.slice(0, 10))
            while ((await be.ipc('counts')).verifyApp < 1) {
                await new Promise((resolve) => setTimeout(resolve, 20))
            }
            await be.ipc('set', { kp: { verifyApp: 'false' } })
            p.finish(body.slice(10))
            assert.deepEqual(await p.res, { status: 200, body: { state: 'error', msg: 'userNoPermission' } })
            assert.deepEqual(await rowsOfFrom('ar5mid'), [])
        })

        it('AR-005 其他路由不受影響: /api/getPerm 之部署方函數每次請求仍只呼叫一次', async function() {
            await be.ipc('counts', { reset: true })
            let r = await getJson(`${be.base}/api/getPerm?token=member`)
            assert.equal(r.body.state, 'success')
            let n = await be.ipc('counts')
            assert.deepEqual([n.getUser, n.verifyClient, n.verifyApp], [1, 1, 0])
        })

        it('AR-006 requireAdmin 讀庫失敗(進入時、取得表鎖後、寫入前三次之任一): 拒絕 userNotAdmin、零寫入, 並各恰記一筆 requireAdmin-read-fail(只有錯誤類別與代碼)', async function() {
            let rows = (await be.rpc('targets.select', [], 'sys')).output.sort((a, b) => a.order - b.order)
            assert.ok(rows.length > 0)
            let mod = (d) => rows.map((v, i) => (i === 0 ? { ...v, description: d } : v))
            //一次成功之寫入讀 users 表 n 次(連線閘、執行身分、requireAdmin 等); 逐次注入故障, 恰三次落在 requireAdmin(進入時一次, 取得表鎖後之再驗二次; R-ADMIN-RECHECK-01), 且為最後三次
            await be.ipc('counts', { reset: true })
            assert.deepEqual(await be.rpc('updateTargets', [mod('ar6-0'), {}], 'sys'), { state: 'success', output: 'saveTabItemsSuccess' })
            let n = (await be.ipc('counts')).usersSelect
            assert.ok(n >= 3 && n < 20, `users 表之讀取次數 ${n}`)
            let n0 = be.readLog().length
            let hits = []
            for (let i = 1; i <= n; i++) {
                await be.ipc('set', { kp: { usersSelectFailAt: i } })
                await be.ipc('counts', { reset: true })
                let r = await be.rpc('updateTargets', [mod(`ar6-${i}`), {}], 'sys')
                await be.ipc('set', { kp: { usersSelectFailAt: 0 } })
                let now = (await be.rpc('targets.select', [], 'sys')).output.find((v) => v.id === rows[0].id).description
                if (r.state === 'error' && r.msg === 'userNotAdmin') {
                    hits.push(i)
                    assert.equal(now, 'ar6-0', '拒絕者零寫入')
                }
                else {
                    assert.equal(r.state, 'error', `第 ${i} 次讀取失敗者應拒絕`)
                    assert.equal(now, 'ar6-0')
                }
            }
            assert.deepEqual(hits, [n - 2, n - 1, n], '恰三次由 requireAdmin 拒絕')
            await be.waitLog((o) => o.event === 'requireAdmin-read-fail' && o.stage === 'locked', n0)
            let lines = be.readLog().slice(n0)
            let line = { level: 40, err: '(Error 11000)', funcName: 'updateTargets', userId: 'id-for-admin' }
            assert.deepEqual(lines.filter((o) => o.event === 'requireAdmin-read-fail').map(({ level, err, funcName, userId, stage }) => ({ level, err, funcName, userId, stage })), [{ ...line, stage: undefined }, { ...line, stage: 'locked' }, { ...line, stage: 'locked' }])
            assert.ok(!JSON.stringify(lines).includes('SYNTH-DB-FAIL'), 'srLog 不含錯誤原文')
        })

        for (let [label, rows, msg] of [['空陣列', [], 'invalidRowsInPayload'], ['[null]', [null], 'invalidRows'], ['[""]', [''], 'invalidRows'], ['[{}]', [{}], 'invalidRows'], ['[null,null]', [null, null], 'invalidRows'], ['[1]', [1], 'invalidRows']]) {
            it(`AR-007 同步端點 rows 為 ${label} → ${msg}`, async function() {
                let r = await getJson(urlSync('app-sys'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ from: 'ar7', rows }) })
                assert.deepEqual(r.body, { state: 'error', msg })
            })
        }

    })

    describe('checkTimeoutMs 給 1500', function() {

        let be = null

        before(async function() {
            be = await startRouteBackend('api-accessRoute-timeout', PORT, { checkTimeoutMs: 1500 })
        })

        after(async function() {
            if (be !== null) {
                await be.stop()
            }
        })

        const HANG = [
            { fn: 'getUser', name: 'getUserByToken', path: '/api/getPerm?token=member', msg: 'cannotFindUserFromToken' },
            { fn: 'getUser', name: 'getUserByToken', path: '/api/getPermUserInfor?token=app-sys&userId=id-for-peter', msg: 'cannotFindUserFromToken' },
            { fn: 'getUser', name: 'getUserByToken', path: null, msg: 'permission denied' },
            { fn: 'getUser', name: 'getUserByToken', path: '/syncAndReplaceTabs?token=app-sys&keyTable=grups', msg: 'cannotFindUserFromToken' },
            { fn: 'verifyClient', name: 'verifyClientUser', path: '/api/getPerm?token=member', msg: 'userNoPermission' },
            { fn: 'verifyClient', name: 'verifyClientUser', path: null, msg: 'permission denied' },
            { fn: 'verifyApp', name: 'verifyAppUser', path: '/api/getPermUserInfor?token=app-sys&userId=id-for-peter', msg: 'userNoPermission' },
            { fn: 'verifyApp', name: 'verifyAppUser', path: '/syncAndReplaceTabs?token=app-sys&keyTable=grups', msg: 'userNoPermission' },
        ]
        for (let h of HANG) {
            it(`AR-004 ${h.name} 不落定 × ${h.path === null ? '資料通道' : h.path.split('?')[0]}: 逾時即拒絕(${h.msg})並記警告; 恢復正常後照常服務`, async function() {
                let call = async () => {
                    if (h.path === null) {
                        let r = await Promise.race([
                            be.rpc('getWebInfor', [], 'sys'),
                            new Promise((resolve, reject) => setTimeout(() => reject(new Error(`${WAIT_MS} ms 內未得到回應`)), WAIT_MS).unref()),
                        ])
                        return { ok: r.state === 'success', msg: typeof r.msg === 'string' ? r.msg : '' }
                    }
                    let init = h.path.startsWith('/sync') ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ from: 'ar4', rows: [{ srcKey: 'k1', name: 'ar4', cpemis: '{}' }] }) } : {}
                    let r = await getJson(`${be.base}${h.path}`, init)
                    return { ok: r.body.state === 'success', msg: typeof r.body.msg === 'string' ? r.body.msg : '' }
                }
                let n0 = be.readLog().length
                await be.ipc('set', { kp: { [h.fn]: 'hang' } })
                try {
                    assert.deepEqual(await call(), { ok: false, msg: h.msg })
                    let { line } = await be.waitLog((o) => o.event === `inject-${h.name}-fail`, n0)
                    assert.deepEqual({ level: line.level, reason: line.reason }, { level: 40, reason: 'timeout' })
                }
                finally {
                    await be.ipc('set', { kp: NORMAL })
                }
                assert.equal((await call()).ok, true, '恢復正常後照常服務')
            })
        }

        it('AR-008 資料通道: 兩個注入函數各 1 秒(各自未逾時)而合計逾 1.5 秒者被拒絕, 稽核日誌記為失敗而不記成通過; 恢復正常後記為通過', async function() {
            let n0 = be.readLog().length
            await be.ipc('set', { kp: { getUser: 'slow', verifyClient: 'slow' } })
            try {
                let r = await be.rpc('getWebInfor', [], 'sys')
                assert.deepEqual({ ok: r.state === 'success', msg: r.msg }, { ok: false, msg: 'permission denied' })
                let { line } = await be.waitLog((o) => o.event === 'verifyConn-error' || o.event === 'verifyConn', n0)
                assert.deepEqual({ event: line.event, ok: line.ok, msg: line.msg }, { event: 'verifyConn-error', ok: false, msg: 'verifyConnTimeout' })
                assert.deepEqual(be.readLog().slice(n0).filter((o) => /^inject-/.test(o.event)), [], '各注入函數皆未逾時')
            }
            finally {
                await be.ipc('set', { kp: NORMAL })
            }
            let n1 = be.readLog().length
            assert.equal((await be.rpc('getWebInfor', [], 'sys')).state, 'success')
            let { line } = await be.waitLog((o) => o.event === 'verifyConn-error' || o.event === 'verifyConn', n1)
            assert.deepEqual({ event: line.event, ok: line.ok }, { event: 'verifyConn', ok: true })
        })

    })

})
