//畫面為唯讀者, 後端亦拒絕由畫面呼叫之對應更新函數(真後端; 規則帳本 R-EDITMODE-01; spec/設計要點與取捨.md ADR-054)
//
//規格句:
//  ES-1 能送出該函數之畫面皆唯讀者, 系統管理者直打 updateTargets／updatePemis／updateGrups／updateUsers 得 saveTableReadOnly、零寫入, 並記 srLog error(event 'requireEditable-error', 函數名、使用者 id)
//  ES-2 任一能送出該函數之畫面可編輯(顯示編輯開關, 或載入時即為編輯狀態, 或使用者頁為 'for:grups')者照常寫入
//  ES-3 先驗身分後看設定: 非系統管理者之回覆不因設定而異
//  ES-4 外部同步 /syncAndReplaceTabs 不受影響
//
//輸入空間: 設定 {全部未給; 每表各以不同之鍵開放; 只開放群組頁} × 函數 4 = 12 格. 逐鍵逐值之真值表由 unit-editMode 驗, 前端畫面由 e2e 驗.
//跑法(需測試鎖): npx mocha test/api-editModeSave.test.mjs --timeout 180000
import assert from 'assert/strict'
import { startRouteBackend } from './tools/routeBackend.mjs'
import { buildDecl } from './tools/declHelper.mjs'

const PORT = 8576 //專屬 api-accessRoute 與 api-editModeSave(登記於 test/tools/e2ePorts.mjs 之 OTHER_TEST_PORTS)
const FN = { targets: 'updateTargets', pemis: 'updatePemis', grups: 'updateGrups', users: 'updateUsers' }

//CONFIGS: 設定與各函數應否照常寫入
const CONFIGS = [
    { label: '八個鍵皆未給(預設全部唯讀)', opt: {}, ok: { targets: false, pemis: false, grups: false, users: false } },
    { label: '標的頁顯示開關、權限頁載入即編輯、使用者頁為 for:grups', opt: { showModeEditTargets: 'y', modeEditPemis: 'y', modeEditUsers: 'for:grups' }, ok: { targets: true, pemis: true, grups: true, users: true } }, //群組表可由權限頁之所屬群組對話框送出
    { label: '只有群組頁可編輯', opt: { modeEditGrups: 'y', showModeEditTargets: 'n', modeEditTargets: 'n' }, ok: { targets: false, pemis: false, grups: true, users: true } }, //使用者表可由群組頁之所屬使用者對話框送出
]


describe('api-editModeSave (畫面唯讀者後端亦拒絕寫入, R-EDITMODE-01)', function() {
    this.timeout(60000)

    for (let c of CONFIGS) {
        describe(c.label, function() {

            let be = null

            before(async function() {
                be = await startRouteBackend('api-editModeSave', PORT, c.opt)
            })

            after(async function() {
                if (be !== null) {
                    await be.stop()
                }
            })

            let readRows = async (kt) => {
                let r = await be.rpc(`${kt}.select`, [], 'sys')
                assert.equal(r.state, 'success')
                return r.output.sort((a, b) => a.order - b.order)
            }

            for (let kt of Object.keys(FN)) {
                it(`${FN[kt]}: ${c.ok[kt] ? '照常寫入' : '拒絕 saveTableReadOnly、零寫入、記 srLog'}`, async function() {
                    let rows = await readRows(kt)
                    assert.ok(rows.length > 0)
                    //改一列之可指派欄或說明: 使用者頁為 for:grups 時只採納 cgrups, 故 users 一律改 cgrups
                    let field = kt === 'users' ? 'cgrups' : 'description'
                    let val = kt === 'users' ? '{}' : `es-${kt}`
                    let k = rows.findIndex((v) => v[field] !== val && v.id !== 'id-for-admin')
                    assert.ok(k >= 0)
                    let rowsNew = rows.map((v, i) => (i === k ? { ...v, [field]: val } : v))
                    let refs = await buildDecl(kt, rowsNew, readRows)
                    let n0 = be.readLog().length
                    let r = await be.rpc(FN[kt], [rowsNew, refs === null ? {} : { refs }], 'sys')
                    let after = await readRows(kt)
                    if (c.ok[kt]) {
                        assert.deepEqual(r, { state: 'success', output: 'saveTabItemsSuccess' })
                        assert.equal(after[k][field], val)
                    }
                    else {
                        assert.deepEqual(r, { state: 'error', msg: 'saveTableReadOnly' })
                        assert.deepEqual(after, rows, '零寫入')
                        let { line } = await be.waitLog((o) => o.event === 'requireEditable-error', n0)
                        assert.deepEqual({ level: line.level, msg: line.msg, funcName: line.funcName, userId: line.userId }, { level: 50, msg: 'saveTableReadOnly', funcName: FN[kt], userId: 'id-for-admin' })
                    }
                })
            }

            it('非系統管理者之回覆不因設定而異: 連線閘拒絕(permission denied); 執行身分為一般使用者者 userNotAdmin', async function() {
                for (let fn of Object.values(FN)) {
                    assert.deepEqual(await be.rpc(fn, [[], {}], 'member'), { state: 'error', msg: 'permission denied' }, fn)
                    assert.deepEqual(await be.rpc(fn, [[], {}], 'sys', 'member'), { state: 'error', msg: 'userNotAdmin' }, fn)
                }
            })

            it('外部同步 /syncAndReplaceTabs 不受影響: 四表皆照常寫入', async function() {
                let more = { targets: { id: undefined, srcKey: 'es/a', name: undefined }, pemis: { crules: '[]' }, grups: { cpemis: '{}' }, users: { email: 'es-sync@example.com', cgrups: '{}', isAdmin: 'n', isActive: 'y' } }
                for (let kt of Object.keys(FN)) {
                    let row = JSON.parse(JSON.stringify({ srcKey: `es-${kt}`, name: `es-sync-${kt}`, order: 0, description: '', ...more[kt] }))
                    let r = await fetch(`${be.base}/syncAndReplaceTabs?token=app-sys&keyTable=${kt}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ from: 'esSync', rows: [row] }) }).then((v) => v.json())
                    assert.equal(r.state, 'success', `${kt}: ${JSON.stringify(r)}`)
                    assert.equal((await readRows(kt)).filter((v) => v.from === 'esSync').length, 1, kt)
                }
            })

        })
    }

})
