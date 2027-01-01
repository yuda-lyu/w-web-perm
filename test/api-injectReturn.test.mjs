//三個注入函數之回傳形狀(真後端; 規則帳本 R-CHECK-01、R-CALLBACK-WAIT-01)
//
//規格句:
//  AIR-1 注入函數回傳同步值、原生 Promise、只有 then 方法之物件、自設標籤之 Promise 子類者, 皆以其最終結果判定
//  AIR-2 只有 then 方法之物件拒絕、原生 Promise 拒絕、同步拋錯、讀取 then 即拋錯者, 依失敗處置(getUserByToken 視同查無, verify* 視同否決), 不得通過亦不得停住, 並記一筆警告而不含其錯誤原文
//  AIR-3 最終結果為 false 者, 不論形狀皆否決
//
//輸入空間: 呼叫站點 {getUserByToken; verifyClientUser 於 /api/getPerm; verifyAppUser 於應用系統路由; verifyAppUser 於系統服務用途之後台登入檢查} × 形狀 8 種
//跑法(需測試鎖): npx mocha test/api-injectReturn.test.mjs --timeout 180000
import assert from 'assert/strict'
import { startRouteBackend } from './tools/routeBackend.mjs'

const PORT = 8576 //與 api-accessRoute 等共用(登記於 test/tools/e2ePorts.mjs 之 OTHER_TEST_PORTS; 測試檔依序執行)
const NORMAL = { verifyClient: 'normal', verifyApp: 'normal', shapeGetUser: 'pm', shapeVerifyClient: 'pm', shapeVerifyApp: 'pm' }
const SHAPES_OK = ['sync', 'pm', 'then', 'tagged']
const SHAPES_FAIL = ['thenReject', 'reject', 'throw', 'thenGetterThrow']
const SITES = [
    { label: 'getUserByToken', name: 'getUserByToken', shape: 'shapeGetUser', path: '/api/getPerm?token=member', deny: 'cannotFindUserFromToken' },
    { label: 'verifyClientUser(/api/getPerm)', name: 'verifyClientUser', shape: 'shapeVerifyClient', mode: 'verifyClient', path: '/api/getPerm?token=member', deny: 'userNoPermission' },
    { label: 'verifyAppUser(應用系統路由)', name: 'verifyAppUser', shape: 'shapeVerifyApp', mode: 'verifyApp', path: '/api/getPermUserInfor?token=app-sys&userId=id-for-peter', deny: 'userNoPermission' },
    { label: 'verifyAppUser(系統服務用途之後台登入檢查)', name: 'verifyAppUser', shape: 'shapeVerifyApp', mode: 'verifyApp', path: '/api/getUserByToken?token=app-sys', deny: 'userNoPermission' },
]


describe('api-injectReturn (注入函數之回傳形狀; R-CALLBACK-WAIT-01)', function() {
    this.timeout(60000)

    let be = null
    let call = async (path) => {
        let r = await fetch(`${be.base}${path}`, { signal: AbortSignal.timeout(20000) })
        return await r.json()
    }

    before(async function() {
        be = await startRouteBackend('api-injectReturn', PORT)
    })

    afterEach(async function() {
        await be.ipc('set', { kp: NORMAL })
    })

    after(async function() {
        if (be !== null) {
            await be.stop()
        }
    })

    for (let s of SITES) {
        for (let shape of SHAPES_OK) {
            it(`AIR-001 ${s.label} × ${shape}: 以最終結果判定(通過${s.mode === undefined ? '' : '; 結果為 false 者否決'})`, async function() {
                await be.ipc('set', { kp: { [s.shape]: shape } })
                let r = await call(s.path)
                assert.equal(r.state, 'success', JSON.stringify(r).slice(0, 200))
                if (s.mode !== undefined) {
                    await be.ipc('set', { kp: { [s.mode]: 'false' } })
                    assert.deepEqual(await call(s.path), { state: 'error', msg: s.deny })
                }
            })
        }
        for (let shape of SHAPES_FAIL) {
            it(`AIR-002 ${s.label} × ${shape}: 依失敗處置(${s.deny}), 記一筆警告而不含錯誤原文`, async function() {
                await be.ipc('set', { kp: { [s.shape]: shape } })
                let n0 = be.readLog().length
                assert.deepEqual(await call(s.path), { state: 'error', msg: s.deny })
                let { line } = await be.waitLog((o) => o.event === `inject-${s.name}-fail`, n0)
                assert.deepEqual({ upstreamType: line.upstreamType, upstreamName: line.upstreamName }, { upstreamType: 'object', upstreamName: 'Error' })
                assert.ok(!JSON.stringify(line).includes('SYNTH-CALLBACK-FAIL'))
            })
        }
    }
})
