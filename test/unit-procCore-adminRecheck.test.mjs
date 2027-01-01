//取得表鎖後再驗操作者之時點與取鎖次序(規則帳本 R-ADMIN-RECHECK-01、R-WRITE-LOCK-02)
//
//規格句:
//  PAR-1 取得本表鎖之後、讀取本表之前再驗一次; 再驗拒絕者原樣拋出該鍵, 不讀本表、零寫入, 先於過期(saveStale)之判定
//  PAR-2 寫入前取齊引用端表(有引用連帶者)與 users 表之鎖, 其後再驗一次才寫入; 取鎖次序恆為 targets → pemis → grups → users, 本表即 users 者不另取鎖亦不重驗
//  PAR-3 第二次再驗拒絕者零寫入, 引用端表亦不變, 全部鎖放開
//  PAR-4 未給再驗函數者(系統服務用途)不再驗, 亦不取 users 表鎖; 用戶端所給之 recheck 不採納
//  PAR-6 被修改之列其稽核欄 userIdUpdate 記執行身分
//
//受測: server/procCore.mjs 之 updateTargets／updatePemis／updateGrups／updateUsers; 資料表為替身(test/tools/unitOrm.mjs), 鎖與寫入核心為真
//輸入空間: 函數 4 × {無引用連帶, 刪除被引用之列} × 再驗 {皆通過, 第一次拒, 第二次拒, 未給, 由用戶端給}
//跑法: npx mocha test/unit-procCore-adminRecheck.test.mjs --timeout 30000
import assert from 'assert/strict'
import cacheSt from 'wsemi/src/cacheSt.mjs'
import ds from '../src/schema/index.mjs'
import proc from '../server/procCore.mjs'
import createLockSave from '../server/lockSave.mjs'
import { makeBaseline } from '../src/js/rowDigest.mjs'
import { mkTable, mkCore, mkSrLog } from './tools/unitOrm.mjs'

const AUDIT = { userId: 'id-seed', timeCreate: '2026-01-01T00:00:00.000+08:00', userIdUpdate: 'id-seed', timeUpdate: '2026-01-01T00:00:00.000+08:00' }
const FN = { targets: 'updateTargets', pemis: 'updatePemis', grups: 'updateGrups', users: 'updateUsers' }
const TABLES = Object.keys(FN)

let mk = (kt, o) => ({ ...ds[kt].funNew(), ...AUDIT, from: '', srcKey: '', ...o })
let seeds = () => ({
    targets: [mk('targets', { id: 't1', order: 0, description: 'd1' }), mk('targets', { id: 't2', order: 1, description: 'd2' })],
    pemis: [mk('pemis', { id: 'p1', order: 0, name: 'P1', description: '', crules: '{"t1":"y"}' }), mk('pemis', { id: 'p2', order: 1, name: 'P2', description: '', crules: '{}' })],
    grups: [mk('grups', { id: 'g1', order: 0, name: 'G1', description: '', cpemis: '{"P1":{"mode":"OR","isActive":"y"}}' }), mk('grups', { id: 'g2', order: 1, name: 'G2', description: '', cpemis: '{}' })],
    users: [mk('users', { id: 'u1', order: 0, name: 'n1', email: 'u1@x.test', description: '', cgrups: '{"G1":{"mode":"OR","isActive":"y"}}', isAdmin: 'y', isActive: 'y' }), mk('users', { id: 'u2', order: 1, name: 'n2', email: 'u2@x.test', description: '', cgrups: '{}', isAdmin: 'n', isActive: 'y' })],
})

//createEnv: 記錄取鎖、放鎖、本表之讀取與再驗之次序
let csts = []
let createEnv = ({ rejectAt = 0 } = {}) => {
    let woItems = {}
    let log = []
    let rows = seeds()
    for (let kt of TABLES) {
        let t = mkTable(rows[kt])
        let sel = t.select
        t.select = async (...a) => {
            if (a[0] === undefined) {
                log.push(`sel ${kt}`)
            }
            return await sel(...a)
        }
        woItems[kt] = t
    }
    let core = mkCore(ds, woItems)
    let trace = (tables, fn) => async (...a) => {
        log.push(...tables.map((t) => `acq ${t}`))
        try {
            return await fn(...a)
        }
        finally {
            log.push(...tables.map((t) => `rel ${t}`))
        }
    }
    let lock = {
        withTabLocks: (tables, fn) => core.withTabLocks(tables, trace(tables, fn)),
        guardWrite: (o) => core.guardWrite({
            ...o,
            read: async (...a) => {
                log.push(...o.tables.map((t) => `acq ${t}`))
                return await o.read(...a)
            },
        }),
    }
    let { srLog, logs } = mkSrLog()
    let cst = cacheSt()
    csts.push(cst)
    let pc = proc(woItems, core.procOrm, { srLog, ...lock, lockSave: createLockSave(cst) })
    let n = 0
    let recheck = async () => {
        n++
        log.push('recheck')
        if (n === rejectAt) {
            return Promise.reject('userNotAdmin')
        }
    }
    let snap = () => JSON.stringify(TABLES.map((t) => woItems[t].snapshot()))
    return { woItems, core, pc, log, logs, recheck, snap }
}

//editOf: 無引用連帶之修改; delOf: 刪除被引用之列
let editOf = (kt) => seeds()[kt].map((v, i) => (i === 1 ? { ...v, description: 'changed' } : v))
let delOf = (kt) => seeds()[kt].slice(1)
let optOf = (kt) => ({ baseline: makeBaseline(seeds()[kt], kt) })
let outcome = (pm) => pm.then((v) => ({ ok: v }), (err) => ({ err }))

//order: 只留取鎖、再驗與本表之第一次讀取
let order = (log, kt) => {
    let rs = log.filter((s) => s.startsWith('acq ') || s === 'recheck')
    return { rs, iSel: log.indexOf(`sel ${kt}`), iRe: log.indexOf('recheck') }
}

const LOCKS_EDIT = {
    targets: ['acq targets', 'recheck', 'acq users', 'recheck'],
    pemis: ['acq pemis', 'recheck', 'acq users', 'recheck'],
    grups: ['acq grups', 'recheck', 'acq users', 'recheck'],
    users: ['acq users', 'recheck'],
}
const LOCKS_DEL = {
    targets: ['acq targets', 'recheck', 'acq pemis', 'acq users', 'recheck'],
    pemis: ['acq pemis', 'recheck', 'acq grups', 'acq users', 'recheck'],
    grups: ['acq grups', 'recheck', 'acq users', 'recheck'],
    users: ['acq users', 'recheck'],
}


describe('unit-procCore-adminRecheck (取得表鎖後再驗操作者; R-ADMIN-RECHECK-01)', function() {

    after(function() {
        csts.forEach((cst) => cst.clear()) //停止 cacheSt 之 TTL 偵測 timer, 避免 mocha 不結束
    })

    for (let kt of TABLES) {

        for (let [label, rowsOf, LOCKS] of [['修改', editOf, LOCKS_EDIT], ['刪除被引用之列', delOf, LOCKS_DEL]]) {

            it(`PAR-001 ${FN[kt]}(${label}): 取得本表鎖後、讀取本表前再驗, 取齊其餘表鎖後再驗才寫入; 次序符合取鎖階層`, async function() {
                let e = createEnv()
                assert.deepEqual(await outcome(e.pc[FN[kt]]('u1', rowsOf(kt), optOf(kt), { recheck: e.recheck })), { ok: 'saveTabItemsSuccess' })
                let { rs, iSel, iRe } = order(e.log, kt)
                assert.deepEqual(rs, LOCKS[kt])
                assert.ok(iRe >= 0 && iSel > iRe, '再驗先於讀取本表')
                assert.notEqual(e.woItems[kt].snapshot(), createEnv().woItems[kt].snapshot(), '已寫入')
            })

            it(`PAR-002 ${FN[kt]}(${label}): 未給再驗函數者不再驗, 只取本表與引用端表之鎖; 用戶端所給者不採納`, async function() {
                let e = createEnv({ rejectAt: 1 })
                assert.deepEqual(await outcome(e.pc[FN[kt]]('app:k1', rowsOf(kt), { ...optOf(kt), ...(kt === 'users' ? {} : { recheck: e.recheck }) })), { ok: 'saveTabItemsSuccess' })
                let isRefUsers = kt === 'grups' && rowsOf === delOf //引用端即 users 表
                assert.deepEqual(order(e.log, kt).rs, LOCKS[kt].filter((s) => s !== 'recheck' && (s !== 'acq users' || kt === 'users' || isRefUsers)))
            })

            if (kt === 'users') {
                it(`PAR-005 ${FN[kt]}(${label}): 本表即 users 者恰再驗一次, 不於寫入前重驗`, async function() {
                    let e = createEnv({ rejectAt: 2 })
                    assert.deepEqual(await outcome(e.pc[FN[kt]]('u1', rowsOf(kt), optOf(kt), { recheck: e.recheck })), { ok: 'saveTabItemsSuccess' })
                    assert.equal(e.log.filter((s) => s === 'recheck').length, 1)
                })
                continue
            }

            it(`PAR-003 ${FN[kt]}(${label}): 第二次再驗拒絕 → 該鍵原樣拋出, 四表零寫入, 鎖皆已放開`, async function() {
                let e = createEnv({ rejectAt: 2 })
                let s0 = e.snap()
                let r = await outcome(e.pc[FN[kt]]('u1', rowsOf(kt), optOf(kt), { recheck: e.recheck }))
                assert.deepEqual(r, { err: 'userNotAdmin' })
                assert.equal(e.snap(), s0)
                assert.equal(await e.core.withTabLocks(TABLES, async () => 'free'), 'free')
            })
        }

        it(`PAR-006 ${FN[kt]}: 被修改之列其稽核欄記執行身分`, async function() {
            let e = createEnv()
            assert.deepEqual(await outcome(e.pc[FN[kt]]('id-editor', editOf(kt), optOf(kt), { recheck: e.recheck })), { ok: 'saveTabItemsSuccess' })
            let r = e.woItems[kt].get(seeds()[kt][1].id)
            assert.deepEqual({ description: r.description, userId: r.userId, userIdUpdate: r.userIdUpdate }, { description: 'changed', userId: 'id-seed', userIdUpdate: 'id-editor' })
        })

        it(`PAR-004 ${FN[kt]}: 第一次再驗拒絕 → userNotAdmin 先於過期之判定, 不讀本表、零寫入`, async function() {
            let e = createEnv({ rejectAt: 1 })
            let s0 = e.snap()
            let opt = { baseline: makeBaseline(seeds()[kt].slice(1), kt) } //過期之基準
            assert.deepEqual(await outcome(e.pc[FN[kt]]('u1', editOf(kt), opt, { recheck: e.recheck })), { err: 'userNotAdmin' })
            assert.equal(e.log.indexOf(`sel ${kt}`), -1, '不讀本表')
            assert.equal(e.snap(), s0)
            //對照: 同一過期基準而再驗通過者為 saveStale
            let e2 = createEnv()
            assert.deepEqual(await outcome(e2.pc[FN[kt]]('u1', editOf(kt), opt, { recheck: e2.recheck })), { err: 'saveStale' })
        })
    }
})
