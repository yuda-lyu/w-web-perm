//取得表鎖之後再驗操作者(真後端; 規則帳本 R-ADMIN-RECHECK-01)
//
//規格句:
//  ARC-1 四個寫入函數於取得表鎖之後、寫入之前再驗操作者之列; 等鎖期間被降權、停用或刪除者整批拒絕 userNotAdmin、零寫入, 並記 srLog(stage 'locked')
//  ARC-2 改名或刪除須再等引用端表之鎖者, 於該次等候期間被降權亦同
//  ARC-3 再驗時讀取使用者表失敗者視同不符(拒絕、零寫入)
//  ARC-4 等鎖期間未被降權者照常寫入; 系統服務用途之等級不在使用者表, 等鎖後照常寫入
//  ARC-5 進入函數時之檢查不符者, 立即拒絕而不等候表鎖(已降權者更早即由執行身分之驗證擋下; 到得了此檢查而不符者以該次讀取失敗造成)
//  ARC-6 外部同步(POST /syncAndReplaceTabs)之呼叫者等級依使用者表之列判定者亦同; 系統服務用途照常寫入
//
//時序以事件閘門造成(不以加壓): 他人之存檔取得表鎖後被扣在讀取, 被測之呼叫排入等候, 改動操作者之列後才放行
//輸入空間: 函數 {updateTargets, updatePemis, updateGrups, updateUsers} × 等鎖期間之改動 {降權, 停用, 刪除, 無} × 操作者 {使用者, 系統服務用途}; 第二次等候 {updateTargets 改標的, updatePemis 改名, updateGrups 改名}
//外部同步之再驗時點、取鎖次序與第二次等候: 見 unit-syncCore SC-RC-001～003
//跑法(需測試鎖): npx mocha test/api-adminRecheck.test.mjs --timeout 180000
import assert from 'assert/strict'
import j5 from 'json5'
import ds from '../src/schema/index.mjs'
import { startRouteBackend, tokenOf } from './tools/routeBackend.mjs'

const PORT = 8576 //與 api-accessRoute 等共用(登記於 test/tools/e2ePorts.mjs 之 OTHER_TEST_PORTS; 測試檔依序執行)
const EDIT = { modeEditTargets: 'y', modeEditPemis: 'y', modeEditGrups: 'y', modeEditUsers: 'y' }
const FN = { targets: 'updateTargets', pemis: 'updatePemis', grups: 'updateGrups', users: 'updateUsers' }

//mappingBy 為 email: 登入查找以 email 為條件, 使「以主鍵讀使用者表」只來自寫入函數之角色檢查, 可據以得知該檢查已做過
const OP = { id: 'sso-op', name: 'op', email: 'op@example.com', isAdmin: 'y' } //被測之操作者, 其列主鍵為 u-op
const HD = { id: 'sso-hd', name: 'hd', email: 'hd@example.com', isAdmin: 'y' } //先取得表鎖之他人, 其列主鍵為 u-hd
const AS = { id: 'app:key-r', name: 'key-r', email: '', isAdmin: 'y', isApp: 'y' }

let mkUser = (id, u) => ({ ...ds.users.funNew(), id, order: 80, name: u.name, email: u.email, from: '', srcKey: '', cgrups: '{}', isAdmin: 'y', isActive: 'y' })
let mkRow = (kt, id, k) => {
    let o = { ...ds[kt].funNew(), id, from: '', srcKey: '', order: 99 }
    if (kt === 'users') {
        return { ...mkUser(id, { name: id, email: `${id}@example.com` }), isAdmin: 'n' }
    }
    return { ...o, ...(kt === 'targets' ? {} : { name: id }), description: `d${k}` }
}


describe('api-adminRecheck (取得表鎖之後再驗操作者; R-ADMIN-RECHECK-01)', function() {
    this.timeout(60000)

    let be = null
    let SEED = null

    let rowsOf = async (kt) => (await be.ipc('rows', { table: kt })).sort((a, b) => (a.order - b.order) || (a.id < b.id ? -1 : 1))
    let until = async (pred, label) => {
        let tEnd = Date.now() + 20000
        while (!(await pred())) {
            if (Date.now() > tEnd) {
                throw new Error(`20 秒內未達: ${label}`)
            }
            await new Promise((resolve) => setTimeout(resolve, 10))
        }
    }
    let restore = async () => {
        for (let kt of Object.keys(FN)) {
            await be.ipc('gate', { table: kt, on: false })
            await be.ipc('raw', { table: kt, op: 'del', rows: await rowsOf(kt) })
            await be.ipc('raw', { table: kt, op: 'insert', rows: SEED[kt] })
        }
    }

    before(async function() {
        be = await startRouteBackend('api-adminRecheck', PORT, { ...EDIT, mappingBy: 'email' })
        await be.ipc('raw', { table: 'users', op: 'insert', rows: [mkUser('u-op', OP), mkUser('u-hd', HD)] })
        SEED = {}
        for (let kt of Object.keys(FN)) {
            SEED[kt] = await rowsOf(kt)
        }
    })

    afterEach(async function() {
        await be.ipc('set', { kp: { usersSelectFailAt: 0 } })
        await restore()
    })

    after(async function() {
        if (be !== null) {
            await be.stop()
        }
    })

    const CHANGES = {
        降權: { op: 'save', rows: [{ ...mkUser('u-op', OP), isAdmin: 'n' }] },
        停用: { op: 'save', rows: [{ ...mkUser('u-op', OP), isActive: 'n' }] },
        刪除: { op: 'del', rows: [{ id: 'u-op' }] },
    }

    //race: 他人之存檔持有 kt 表鎖期間, user 之存檔排入等候, 其間執行 change; 放行後回兩者之結果
    let race = async (kt, user, change) => {
        let isApp = user.id === AS.id
        let seed = await rowsOf(kt)
        await be.ipc('counts', { reset: true })
        await be.ipc('gate', { table: kt, on: true })
        let rowsHd = [...seed, mkRow(kt, 'x-hd', 1)]
        let pmHd = be.rpc(FN[kt], [rowsHd], 'sys', tokenOf(HD))
        await until(async () => ((await be.ipc('held')).tables[kt] || 0) === 1, '他人取得表鎖')
        let pmOp = be.rpc(FN[kt], [[...rowsHd, mkRow(kt, 'x-op', 2)]], 'sys', tokenOf(user))
        //該呼叫之角色檢查已通過(使用者者以其列主鍵讀過一次); 系統服務用途不讀使用者表, 以其身分驗證完成為準
        await until(async () => {
            let c = await be.ipc('counts')
            return isApp ? c.verifyApp >= 1 : (c.idSelects['u-op'] || 0) >= 1
        }, '被測之呼叫已通過進入時之檢查')
        await change()
        await be.ipc('gate', { table: kt, on: false })
        return { hd: await pmHd, op: await pmOp }
    }

    for (let kt of Object.keys(FN)) {
        for (let [label, { op, rows }] of Object.entries(kt === 'users' ? {} : CHANGES)) { //users 表者之改動與他人之存檔為同一表, 見 ARC-003
            it(`ARC-001 ${FN[kt]}: 等候 ${kt} 表鎖期間操作者之列被${label} → userNotAdmin、零寫入; 他人之存檔照常`, async function() {
                let n0 = be.readLog().length
                let r = await race(kt, OP, () => be.ipc('raw', { table: 'users', op, rows }))
                assert.equal(r.hd.state, 'success', JSON.stringify(r.hd))
                assert.deepEqual(r.op, { state: 'error', msg: 'userNotAdmin' })
                let ids = (await rowsOf(kt)).map((v) => v.id)
                assert.ok(ids.includes('x-hd') && !ids.includes('x-op'), '他人之列已寫入, 被拒者零寫入')
                let { line } = await be.waitLog((o) => o.event === 'requireAdmin-error', n0)
                assert.deepEqual({ msg: line.msg, funcName: line.funcName, userId: line.userId, stage: line.stage }, { msg: 'userNotAdmin', funcName: FN[kt], userId: 'u-op', stage: 'locked' })
            })
        }

        it(`ARC-002 ${FN[kt]}: 等鎖期間操作者之列未變, 或操作者為系統服務用途 → 照常寫入, 稽核欄記操作者`, async function() {
            let r = await race(kt, OP, async () => {})
            assert.equal(r.op.state, 'success', JSON.stringify(r.op))
            assert.equal((await rowsOf(kt)).find((v) => v.id === 'x-op').userId, 'u-op')
            await restore()
            r = await race(kt, AS, () => be.ipc('raw', { table: 'users', op: 'del', rows: [{ id: 'u-op' }] }))
            assert.equal(r.op.state, 'success', JSON.stringify(r.op))
            assert.equal((await rowsOf(kt)).find((v) => v.id === 'x-op').userId, AS.id)
        })
    }

    for (let [label, change, expect] of [['降權', (v) => [{ ...v, isAdmin: 'n' }], ['y', 'n']], ['停用', (v) => [{ ...v, isActive: 'n' }], ['n', 'y']], ['刪除', () => [], null]]) {
        it(`ARC-003 updateUsers: 等鎖期間由持鎖者之存檔(經本套件之寫入函數)把操作者${label} → userNotAdmin, 不還原該列`, async function() {
            let n0 = be.readLog().length
            let seed = await rowsOf('users')
            await be.ipc('counts', { reset: true })
            await be.ipc('gate', { table: 'users', on: true })
            let pmHd = be.rpc('updateUsers', [seed.flatMap((v) => (v.id === 'u-op' ? change(v) : [v]))], 'sys', tokenOf(HD))
            await until(async () => (await be.ipc('held')).tables.users === 1, '他人取得表鎖')
            let pmOp = be.rpc('updateUsers', [seed], 'sys', tokenOf(OP)) //送出時之舊畫面: 自己之列未變
            await until(async () => ((await be.ipc('counts')).idSelects['u-op'] || 0) >= 1, '被測之呼叫已通過進入時之檢查')
            await be.ipc('gate', { table: 'users', on: false })
            assert.equal((await pmHd).state, 'success')
            assert.deepEqual(await pmOp, { state: 'error', msg: 'userNotAdmin' })
            let row = (await rowsOf('users')).find((v) => v.id === 'u-op')
            assert.deepEqual(row === undefined ? null : [row.isActive, row.isAdmin], expect, '他人之改動仍在')
            let { line } = await be.waitLog((o) => o.event === 'requireAdmin-error', n0)
            assert.deepEqual({ funcName: line.funcName, userId: line.userId, stage: line.stage }, { funcName: 'updateUsers', userId: 'u-op', stage: 'locked' })
        })
    }

    //改名或刪除引發之引用連帶: 本表鎖已取得且再驗通過, 其後等候引用端表之鎖
    const CASCADES = { targets: 'pemis', pemis: 'grups', grups: 'users' }
    for (let [kt, holder] of Object.entries(CASCADES)) {
        it(`ARC-004 ${FN[kt]}(刪除被引用之列): 取得 ${kt} 表鎖後等候引用端 ${holder} 表鎖期間被降權 → userNotAdmin, 兩表皆零寫入`, async function() {
            let field = { pemis: 'crules', grups: 'cpemis', users: 'cgrups' }[holder]
            let rows = await rowsOf(kt)
            let refs = (await rowsOf(holder)).flatMap((v) => Object.keys(j5.parse(v[field])))
            let tar = rows.find((v) => refs.includes(kt === 'targets' ? v.id : v.name))
            assert.ok(tar !== undefined, '前提: 種子中有被引用之列')
            await be.ipc('counts', { reset: true })
            await be.ipc('gate', { table: holder, on: true })
            let rowsHd = (await rowsOf(holder)).map((v) => (holder === 'users' && v.id === 'u-op' ? { ...v, isAdmin: 'n' } : v)) //引用端為 users 表者, 降權由他人之存檔本身造成
            let pmHd = be.rpc(FN[holder], [[...rowsHd, mkRow(holder, 'x-hd', 1)]], 'sys', tokenOf(HD))
            await until(async () => (await be.ipc('held')).tables[holder] === 1, '他人取得引用端表鎖')
            let pmOp = be.rpc(FN[kt], [rows.filter((v) => v.id !== tar.id)], 'sys', tokenOf(OP))
            await until(async () => ((await be.ipc('counts')).allSelects[kt] || 0) >= 1, '被測之呼叫已取得本表鎖並讀取')
            await be.ipc('raw', { table: 'users', ...CHANGES['降權'] })
            await be.ipc('gate', { table: holder, on: false })
            assert.equal((await pmHd).state, 'success')
            assert.deepEqual(await pmOp, { state: 'error', msg: 'userNotAdmin' })
            assert.equal(JSON.stringify(await rowsOf(kt)), JSON.stringify(rows), '本表零寫入')
            assert.deepEqual((await rowsOf(holder)).filter((v) => v.id !== 'x-hd' && v.id !== 'u-op').map((v) => v[field]), SEED[holder].filter((v) => v.id !== 'u-op').map((v) => v[field]), '引用端之引用未變')
        })
    }

    for (let [label, user, change, isOk] of [...Object.entries(CHANGES).map(([k, v]) => [k, OP, v, false]), ['未變', OP, null, true], ['未變', AS, null, true]]) {
        it(`ARC-006 外部同步: 呼叫者為${user === AS ? '系統服務用途' : '使用者表之系統管理者'}, 等候表鎖期間其列${label} → ${isOk ? '照常寫入' : 'userNotAdmin、零寫入'}`, async function() {
            let kt = 'grups'
            let n0 = be.readLog().length
            let seed = await rowsOf(kt)
            await be.ipc('counts', { reset: true })
            await be.ipc('gate', { table: kt, on: true })
            let pmHd = be.rpc(FN[kt], [[...seed, mkRow(kt, 'x-hd', 1)]], 'sys', tokenOf(HD))
            await until(async () => ((await be.ipc('held')).tables[kt] || 0) === 1, '他人取得表鎖')
            let pmOp = fetch(`${be.base}/syncAndReplaceTabs?token=${encodeURIComponent(tokenOf(user))}&keyTable=${kt}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ from: 'arcSync', rows: [{ srcKey: 'k1', order: 0, name: 'x-sync', description: '', cpemis: '{}' }] }) }).then((res) => res.json())
            await until(async () => (await be.ipc('counts')).verifyApp >= 2, '收取本體前後之兩次驗證皆已判定等級')
            if (change !== null) {
                await be.ipc('raw', { table: 'users', ...change })
            }
            await be.ipc('gate', { table: kt, on: false })
            assert.equal((await pmHd).state, 'success')
            let r = await pmOp
            let row = (await rowsOf(kt)).find((v) => v.name === 'x-sync')
            if (isOk) {
                assert.equal(r.state, 'success', JSON.stringify(r))
                assert.equal(row.userIdUpdate || row.userId, user === AS ? AS.id : 'u-op')
                return
            }
            assert.deepEqual({ state: r.state, msg: r.msg }, { state: 'error', msg: 'userNotAdmin' })
            assert.equal(row, undefined, '零寫入')
            let { line } = await be.waitLog((o) => o.event === 'requireAdmin-error', n0)
            assert.deepEqual({ funcName: line.funcName, userId: line.userId, stage: line.stage }, { funcName: 'syncAndReplaceTabs', userId: 'u-op', stage: 'locked' })
        })
    }

    for (let kt of Object.keys(FN)) {
        it(`ARC-007 ${FN[kt]}: 進入時之檢查讀取使用者表失敗 → 表鎖仍由他人持有時即回 userNotAdmin, 不等候`, async function() {
            let n0 = be.readLog().length
            let seed = await rowsOf(kt)
            await be.ipc('gate', { table: kt, on: true })
            let pmHd = be.rpc(FN[kt], [[...seed, mkRow(kt, 'x-hd', 1)]], 'sys', tokenOf(HD))
            await until(async () => ((await be.ipc('held')).tables[kt] || 0) === 1, '他人取得表鎖')
            //唯讀函數之身分驗證與寫入函數相同而沒有進入時之檢查: 其讀取次數之次一次即該檢查
            await be.ipc('counts', { reset: true })
            assert.equal((await be.rpc('getWebInfor', [], 'sys', tokenOf(OP))).state, 'success')
            let n = (await be.ipc('counts', { reset: true })).usersSelect
            await be.ipc('set', { kp: { usersSelectFailAt: n + 1 } })
            let timer = null
            let r = await Promise.race([
                be.rpc(FN[kt], [[...seed, mkRow(kt, 'x-op', 2)]], 'sys', tokenOf(OP)),
                new Promise((resolve) => {
                    timer = setTimeout(() => resolve('10 秒內未回覆: 仍在等候表鎖'), 10000) //上限只在錯誤時用到
                }),
            ])
            clearTimeout(timer)
            assert.deepEqual(r, { state: 'error', msg: 'userNotAdmin' })
            assert.equal((await be.ipc('held')).tables[kt], 1, '回覆時表鎖仍由他人持有')
            let { line } = await be.waitLog((o) => o.event === 'requireAdmin-error', n0)
            assert.deepEqual({ funcName: line.funcName, userId: line.userId, stage: line.stage }, { funcName: FN[kt], userId: 'u-op', stage: undefined }, '進入時之檢查, 不是鎖內再驗')
            await be.ipc('set', { kp: { usersSelectFailAt: 0 } })
            await be.ipc('gate', { table: kt, on: false })
            assert.equal((await pmHd).state, 'success', '他人之存檔照常')
        })
    }

    it('ARC-005 再驗時讀取使用者表失敗 → userNotAdmin、零寫入, 原因記 requireAdmin-read-fail(stage locked)', async function() {
        let kt = 'targets'
        let n0 = be.readLog().length
        let r = await race(kt, OP, async () => {
            await be.ipc('counts', { reset: true })
            await be.ipc('set', { kp: { usersSelectFailAt: 1 } }) //其後第一次讀使用者表即被測呼叫之鎖內再驗
        })
        assert.equal(r.hd.state, 'error', '持鎖者之再驗先讀到故障')
        assert.equal(r.hd.msg, 'userNotAdmin')
        assert.equal(r.op.state, 'success', '故障只一次, 其後照常')
        let { line } = await be.waitLog((o) => o.event === 'requireAdmin-read-fail', n0)
        assert.deepEqual({ stage: line.stage, userId: line.userId, funcName: line.funcName, err: line.err }, { stage: 'locked', userId: 'u-hd', funcName: 'updateTargets', err: '(Error 11000)' }, '只記錯誤之型別與代碼, 不記原文')
        assert.ok(!(await rowsOf(kt)).some((v) => v.description === 'd1' && v.id === 'x-hd' && v.userId === 'u-hd'), '持鎖者零寫入')
    })
})
