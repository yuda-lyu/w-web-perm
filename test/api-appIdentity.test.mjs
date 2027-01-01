//身分種類先認定(真後端; 規則帳本 R-APP-TOKEN-01、R-APP-ID-01; 跨套件原則〈使用者身分驗證原則〉二之二)
//
//規格句:
//  AID-1 反查之 id 以 'app:' 開頭者為系統服務用途, 各入口之結果不因使用者表有無同 id、同 email、同 name、同 srcKey 之列、該列為系統管理者／一般／停用而異
//  AID-2 系統服務用途不讀 email、name 作判斷: 未給、null、空字串、'no email' 或與某列相同, 結果皆同
//  AID-3 等級: 後台登入檢查、資料通道須 isApp='y' 且 isAdmin='y'; 應用系統路由只須 isAdmin='y'. 不符者拒 userNotAdmin, 不改走使用者流程(不呼叫 verifyClientUser, 即使表中有對應之系統管理者列)
//  AID-4 一律經部署方 verifyAppUser(user, from); 否決者 userNoPermission, 先於等級不足
//  AID-5 系統服務用途之身分驗證不讀使用者表: 該表讀取失敗者照常通過
//  AID-6 /api/getPerm 對系統服務用途回查無使用者之固定鍵 cannotGetUserFromPerm
//  AID-7 稽核欄(userId)記 'app:<金鑰主鍵>'
//  AID-8 反查之 id 不以 'app:' 開頭者照原規則: 在表者以該列為準; 不在表者後台與資料通道拒, 應用系統路由只看反查之 isAdmin
//  AID-9 使用者表不收新的以 'app:' 開頭之主鍵: 後台存檔 saveRowFieldInvalid、外部同步 srcKeyInvalid(srcKey)／idNotAllowed(id), 皆整批拒收、零寫入; 庫內既有之此類列不自動刪除, 可原樣送回、可改其他欄、可刪除
//  AID-11 拒絕之紀錄帶事件名、固定鍵與入口, 不含反查所得之 email、name
//  AID-10 庫內既有之此類列不是使用者: 經 email／name 對應到它之使用者於全部入口皆拒 cannotGetUserFromPerm(不論該列之等級, 亦不因同 id 之系統服務用途通過與否而異); 同 id 之系統服務用途照常
//
//輸入空間: mappingBy {id, email, name} × 使用者表 {無對應列, 同 email, 同 name, 同 id, 同 srcKey} × 該列 {系統管理者, 一般, 停用} × 入口 {後台登入檢查, 資料通道(唯讀、寫入), 應用系統路由(查權限樹、外部同步), /api/getPerm}
//  × 身分 {系統服務用途, 對照: id 不以 'app:' 開頭}
//庫內既有之 'app:' 主鍵列以 ORM 直接寫入造成(本套件之入口不收)
//跑法(需測試鎖): npx mocha test/api-appIdentity.test.mjs --timeout 180000
import assert from 'assert/strict'
import ds from '../src/schema/index.mjs'
import { startRouteBackend, tokenOf } from './tools/routeBackend.mjs'

const PORT = 8576 //與 api-accessRoute 等共用(登記於 test/tools/e2ePorts.mjs 之 OTHER_TEST_PORTS; 測試檔依序執行)
const WAIT_MS = 20000
const NORMAL = { getUser: 'normal', verifyClient: 'normal', verifyApp: 'normal', usersSelectFailAt: 0 }
const EDIT = { modeEditTargets: 'y', modeEditPemis: 'y', modeEditGrups: 'y', modeEditUsers: 'y' }

//系統服務用途與對照身分之反查結果; 兩者之 email、name 皆非空, 使對應鍵為 email／name 時亦可與表中之列相同
const AS = { id: 'app:key-x', name: 'key-x', email: 'key-x@example.com', isAdmin: 'y', isApp: 'y' }
const CT = { id: 'ext-x', name: 'key-x', email: 'key-x@example.com', isAdmin: 'y', isApp: 'y' }

const ROLES = { admin: { isAdmin: 'y', isActive: 'y' }, general: { isAdmin: 'n', isActive: 'y' }, disabled: { isAdmin: 'y', isActive: 'n' } }

//rowOf: 使用者表之一列, 與身分 u 只在 same 指定之欄相同
let rowOf = (u, same, role) => {
    let r = { ...ds.users.funNew(), id: 'u-row', order: 90, name: 'other-name', email: 'other@example.com', from: '', srcKey: '', cgrups: '{}', ...ROLES[role] }
    if (same === 'srcKey') {
        return { ...r, from: 'extSrc', srcKey: u.id }
    }
    return { ...r, [same]: u[same] }
}

let getJson = async (url, init = {}) => {
    let r = await fetch(url, { ...init, signal: AbortSignal.timeout(WAIT_MS) })
    return await r.json()
}


describe('api-appIdentity (身分種類先認定; R-APP-TOKEN-01、R-APP-ID-01)', function() {
    this.timeout(60000)

    for (let mb of ['id', 'email', 'name']) {
        describe(`mappingBy=${mb}`, function() {

            let be = null
            let nWrite = 0

            before(async function() {
                be = await startRouteBackend('api-appIdentity', PORT, { ...EDIT, mappingBy: mb })
            })

            afterEach(async function() {
                await be.ipc('set', { kp: NORMAL })
                await be.ipc('raw', { table: 'users', op: 'del', rows: (await be.ipc('rows', { table: 'users' })).filter((r) => ['u-row', AS.id, CT.id].includes(r.id) || r.from === 'extSrc') })
            })

            after(async function() {
                if (be !== null) {
                    await be.stop()
                }
            })

            let urlOf = (path, u, more = '') => `${be.base}${path}?token=${encodeURIComponent(tokenOf(u))}${more}`
            let post = (u, keyTable, rows, from = 'aidSync') => getJson(urlOf('/syncAndReplaceTabs', u, `&keyTable=${keyTable}`), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ from, rows }) })

            //write: 以身分 u 存 targets 表(多加一列), 回 { ok, msg, userId: 新列之稽核欄 }
            let write = async (u) => {
                let id = `aid-t${++nWrite}`
                let rows = await be.ipc('rows', { table: 'targets' })
                let r = await be.rpc('updateTargets', [[...rows.sort((a, b) => a.order - b.order), { id, order: 0, description: '', from: '' }]], tokenOf(u))
                let row = (await be.ipc('rows', { table: 'targets' })).find((v) => v.id === id)
                return { ok: r.state === 'success', msg: r.state === 'success' ? '' : r.msg, userId: row === undefined ? null : row.userId }
            }

            //probe: 以身分 u 走全部入口, 回各入口之結果(失敗者為其固定鍵)
            let probe = async (u) => {
                let out = {}
                let lg = await getJson(urlOf('/api/getUserByToken', u))
                out.login = lg.state === 'success' ? { ok: lg.msg.id } : lg.msg
                let hd = await be.rpc('getWebInfor', [], tokenOf(u))
                out.header = hd.state === 'success' ? 'ok' : hd.msg
                let bd = await be.rpc('getWebInfor', [], 'sys', tokenOf(u))
                out.body = bd.state === 'success' ? 'ok' : bd.msg
                let w = await write(u)
                out.write = w.ok ? { userId: w.userId } : { msg: w.msg, userId: w.userId }
                let pu = await getJson(urlOf('/api/getPermUserInfor', u, '&userId=id-for-peter'))
                out.permOther = pu.state === 'success' ? 'ok' : pu.msg
                let sy = await post(u, 'grups', [{ srcKey: 'sk1', order: 0, name: 'aid-n1', description: `${++nWrite}`, cpemis: '{}' }])
                let gr = (await be.ipc('rows', { table: 'grups' })).filter((v) => v.from === 'aidSync')
                out.sync = sy.state === 'success' ? { userId: gr[0].userIdUpdate || gr[0].userId } : sy.msg
                await be.ipc('raw', { table: 'grups', op: 'del', rows: gr })
                let pm = await getJson(urlOf('/api/getPerm', u))
                out.permSelf = pm.state === 'success' ? { ok: pm.msg.user.id } : pm.msg
                return out
            }

            const AS_ALL = {
                login: { ok: AS.id },
                header: 'ok',
                body: 'ok',
                write: { userId: AS.id },
                permOther: 'ok',
                sync: { userId: AS.id },
                permSelf: 'cannotGetUserFromPerm',
            }
            const DENY = { header: 'permission denied', write: { msg: 'permission denied', userId: null } }

            //ctExpect: 對照身分依原規則之結果
            let ctExpect = (same, role) => {
                let isHit = same === 'none' ? false : ((mb === 'id') ? (same === 'id' || same === 'srcKey') : same === mb) //以對應鍵找得到該列
                let inTable = isHit || same === 'id'
                let key = !isHit || role === 'disabled' ? 'cannotGetUserFromPerm' : (role === 'general' ? 'userNotAdmin' : '')
                let idRow = same === 'id' ? CT.id : 'u-row'
                let o = key === '' ? { login: { ok: idRow }, header: 'ok', body: 'ok', write: { userId: idRow } } : { login: key, body: key, ...DENY }
                let app = inTable ? key : ''
                o.permOther = app === '' ? 'ok' : app
                o.sync = app === '' ? { userId: inTable ? idRow : CT.id } : app
                o.permSelf = isHit && role !== 'disabled' ? { ok: idRow } : 'cannotGetUserFromPerm'
                return o
            }

            it(`AID-001 [${mb}] 使用者表無對應之列: 系統服務用途通過後台、資料通道與應用系統路由, 稽核欄記其 id; /api/getPerm 回查無使用者`, async function() {
                assert.deepEqual(await probe(AS), AS_ALL)
            })

            it(`AID-011 [${mb}] 對照: id 不以 'app:' 開頭而使用者表無對應之列者, 後台與資料通道拒絕, 應用系統路由依反查之 isAdmin`, async function() {
                assert.deepEqual(await probe(CT), ctExpect('none', ''))
                let deny = { ...ctExpect('none', ''), permOther: 'userNotAdmin', sync: 'userNotAdmin' }
                assert.deepEqual(await probe({ ...CT, isAdmin: 'n' }), deny, 'isAdmin=n')
                let bad = { ...deny, login: 'cannotGetUserRole', body: 'cannotGetUserRole', permSelf: 'cannotGetUserRole' } //isAdmin 非 y 亦非 n 者屬反查結果不合法
                for (let isAdmin of [undefined, 'Y', true]) {
                    assert.deepEqual(await probe({ ...CT, isAdmin }), bad, `isAdmin=${isAdmin}`)
                }
                for (let id of ['App:key-x', ' app:key-x', 'app', 'xapp:key-x']) { //近似而非此前綴者屬一般身分
                    assert.deepEqual(await probe({ ...CT, id }), { ...ctExpect('none', ''), sync: { userId: id } }, id)
                }
            })

            for (let same of ['email', 'name', 'id', 'srcKey']) {
                for (let role of Object.keys(ROLES)) {
                    it(`AID-002 [${mb}] 使用者表有同 ${same} 之列(${role}): 系統服務用途之全部結果與無該列時相同`, async function() {
                        await be.ipc('raw', { table: 'users', op: 'insert', rows: [rowOf(AS, same, role)] })
                        assert.deepEqual(await probe(AS), AS_ALL)
                    })

                    it(`AID-012 [${mb}] 對照: id 不以 'app:' 開頭者, 使用者表有同 ${same} 之列(${role}) → 在表者以該列為準, 不在表者依反查結果`, async function() {
                        await be.ipc('raw', { table: 'users', op: 'insert', rows: [rowOf(CT, same, role)] })
                        assert.deepEqual(await probe(CT), ctExpect(same, role))
                    })
                }
            }

            it(`AID-003 [${mb}] email、name 未給、為 null、空字串、'no email', 或與某系統管理者、停用者之列相同: 系統服務用途之全部結果相同`, async function() {
                await be.ipc('raw', { table: 'users', op: 'insert', rows: [{ ...rowOf(AS, 'email', 'disabled'), email: 'no email', name: 'no email' }] })
                let { id, isAdmin, isApp } = AS
                for (let more of [{}, { email: null, name: null }, { email: '', name: '' }, { email: 'no email', name: 'no email' }, { email: 'admin@example.com', name: 'admin' }, { email: 5, name: {} }]) {
                    assert.deepEqual(await probe({ id, isAdmin, isApp, ...more }), AS_ALL, JSON.stringify(more))
                }
            })

            it(`AID-004 [${mb}] 等級不足者拒 userNotAdmin 而不改走使用者流程: 表中有以對應鍵與主鍵皆對得到之系統管理者列亦然, 不呼叫 verifyClientUser`, async function() {
                await be.ipc('raw', { table: 'users', op: 'insert', rows: [{ ...rowOf(AS, 'id', 'admin'), email: AS.email, name: AS.name }] })
                let NO = { login: 'userNotAdmin', body: 'userNotAdmin', ...DENY, permSelf: 'cannotGetUserFromPerm' }
                //isAdmin y 而 isApp 非 y: 後台與資料通道拒, 應用系統路由通過
                for (let isApp of [undefined, 'n', 'Y', true, null]) {
                    assert.deepEqual(await probe({ ...AS, isApp }), { ...NO, permOther: 'ok', sync: { userId: AS.id } }, `isApp=${isApp}`)
                }
                //isAdmin 非 y: 皆拒
                for (let isAdmin of [undefined, 'n', 'Y', true, null]) {
                    assert.deepEqual(await probe({ ...AS, isAdmin }), { ...NO, permOther: 'userNotAdmin', sync: 'userNotAdmin' }, `isAdmin=${isAdmin}`)
                }
                await be.ipc('counts', { reset: true })
                for (let u of [AS, { ...AS, isApp: 'n' }, { ...AS, isAdmin: 'n' }]) {
                    await getJson(urlOf('/api/getUserByToken', u))
                    await be.rpc('getWebInfor', [], tokenOf(u))
                    await getJson(urlOf('/api/getPerm', u))
                }
                assert.equal((await be.ipc('counts', { reset: true })).verifyClient, 0, '不呼叫 verifyClientUser')
            })

            it(`AID-005 [${mb}] 一律經部署方 verifyAppUser: 否決者 userNoPermission(等級不足者亦先回此鍵); 後台登入檢查、資料通道不讀使用者表, 該表讀取失敗仍通過`, async function() {
                await be.ipc('set', { kp: { verifyApp: 'false' } })
                for (let u of [AS, { ...AS, isApp: 'n' }, { ...AS, isAdmin: 'n' }]) {
                    let r = await probe(u)
                    assert.deepEqual(r, { login: 'userNoPermission', body: 'userNoPermission', ...DENY, permOther: 'userNoPermission', sync: 'userNoPermission', permSelf: 'cannotGetUserFromPerm' })
                }
                await be.ipc('set', { kp: NORMAL })
                for (let call of [() => getJson(urlOf('/api/getUserByToken', AS)), () => be.rpc('getWebInfor', [], tokenOf(AS)), () => post(AS, 'grups', [])]) {
                    await be.ipc('counts', { reset: true })
                    await be.ipc('set', { kp: { usersSelectFailAt: 1 } })
                    let r = await call()
                    await be.ipc('set', { kp: NORMAL })
                    let c = await be.ipc('counts', { reset: true })
                    assert.equal(c.usersSelect, 0, '未讀使用者表')
                    assert.ok(c.verifyApp >= 1, '經 verifyAppUser')
                    assert.notEqual(r.msg, 'anUnexpectedErrorOccurred', JSON.stringify(r).slice(0, 200))
                }
                //對照: 一般身分於同一故障被拒
                await be.ipc('counts', { reset: true })
                await be.ipc('set', { kp: { usersSelectFailAt: 1 } })
                assert.equal((await be.rpc('getWebInfor', [], 'sys')).state, 'error')
            })

            it(`AID-013 [${mb}] 系統服務用途被拒之紀錄: 各入口記事件名、固定鍵與入口, 不含反查所得之 email、name`, async function() {
                let login = (u) => getJson(urlOf('/api/getUserByToken', u))
                let body = (u) => be.rpc('getWebInfor', [], 'sys', tokenOf(u))
                let permOther = (u) => getJson(urlOf('/api/getPermUserInfor', u, '&userId=id-for-peter'))
                let sync = (u) => post(u, 'grups', [])
                let eAdmin = 'getAndVerifyAdminUser-error'
                let eApp = 'getAndVerifyAppUser-error'
                let noApp = { ...AS, isApp: 'n' }
                let noAdmin = { ...AS, isAdmin: 'n' }
                for (let [verifyApp, call, u, want] of [
                    ['normal', login, noApp, { event: eAdmin, msg: 'userNotAdmin', from: 'getUserByToken' }],
                    ['normal', body, noApp, { event: eAdmin, msg: 'userNotAdmin', from: 'main' }],
                    ['normal', permOther, noAdmin, { event: eApp, msg: 'userNotAdmin', from: 'getPermUserInfor' }],
                    ['normal', sync, noAdmin, { event: eApp, msg: 'userNotAdmin', from: 'syncAndReplaceTabs' }],
                    ['false', login, AS, { event: eAdmin, msg: 'userNoPermission', from: 'getUserByToken' }],
                    ['false', body, AS, { event: eAdmin, msg: 'userNoPermission', from: 'main' }],
                    ['false', permOther, AS, { event: eApp, msg: 'userNoPermission', from: 'getPermUserInfor' }],
                    ['normal', (v) => getJson(urlOf('/api/getPerm', v)), AS, { event: 'getTokenUser-error', msg: 'cannotGetUserFromPerm', mappingBy: mb }],
                ]) {
                    await be.ipc('set', { kp: { verifyApp } })
                    let n0 = be.readLog().length
                    await call(u)
                    let { line } = await be.waitLog((o) => Object.keys(want).every((k) => o[k] === want[k]), n0)
                    assert.ok(!JSON.stringify(line).includes(AS.name), '不含 email、name')
                }
            })

            it(`AID-006 [${mb}] 後台存檔新增主鍵以 'app:' 開頭之使用者: 整批拒收 saveRowFieldInvalid、零寫入, srLog 記原因與列號而不記該值; 近似而非此前綴者照收`, async function() {
                let rows = (await be.ipc('rows', { table: 'users' })).sort((a, b) => a.order - b.order)
                let s0 = JSON.stringify(rows)
                let mk = (id, k) => ({ ...rowOf(AS, 'id', 'general'), id, email: `aid6-${k}@example.com`, name: `aid6-${k}` })
                let snap = async () => JSON.stringify((await be.ipc('rows', { table: 'users' })).sort((a, b) => a.order - b.order))
                for (let id of ['app:k1', 'app:', 'app:id-for-admin']) {
                    let n0 = be.readLog().length
                    let r = await be.rpc('updateUsers', [[...rows, mk('u-row', 0), mk(id, 1)]], 'sys')
                    assert.deepEqual(r, { state: 'error', msg: 'saveRowFieldInvalid' }, id)
                    assert.equal(await snap(), s0, `${id}: 零寫入(同批之其他列亦不寫)`)
                    let { line } = await be.waitLog((o) => o.event === 'updateTabItems-ckKey-error', n0)
                    assert.deepEqual({ reason: line.reason, key: line.key, row: line.row }, { reason: 'idReserved', key: 'id', row: rows.length + 1 })
                    assert.ok(!JSON.stringify(line).includes(id), '不記該值')
                }
                let ids = ['App:k1', ' app:k1', 'xapp:k1', 'app-k1']
                let r = await be.rpc('updateUsers', [[...rows, ...ids.map((id, k) => mk(id, k))]], 'sys')
                assert.equal(r.state, 'success', JSON.stringify(r))
                await be.ipc('raw', { table: 'users', op: 'del', rows: ids.map((id) => ({ id })) })
            })

            it(`AID-007 [${mb}] 庫內既有之 'app:' 主鍵列: 不自動刪除; 原樣送回、改其他欄、刪除皆可; 同批另新增此類列者仍整批拒收`, async function() {
                await be.ipc('raw', { table: 'users', op: 'insert', rows: [{ ...rowOf(AS, 'id', 'general'), email: 'legacy@example.com' }] })
                let read = async () => (await be.ipc('rows', { table: 'users' })).sort((a, b) => a.order - b.order)
                let rows = await read()
                assert.equal((await be.rpc('updateUsers', [rows], 'sys')).state, 'success', '原樣送回')
                assert.ok((await read()).some((r) => r.id === AS.id), '不自動刪除')
                rows = (await read()).map((r) => (r.id === AS.id ? { ...r, description: 'changed' } : r))
                assert.equal((await be.rpc('updateUsers', [rows], 'sys')).state, 'success', '改其他欄')
                assert.equal((await read()).find((r) => r.id === AS.id).description, 'changed')
                rows = await read()
                assert.deepEqual(await be.rpc('updateUsers', [[...rows, { ...rowOf(AS, 'id', 'general'), id: 'app:new', email: 'new@example.com' }]], 'sys'), { state: 'error', msg: 'saveRowFieldInvalid' })
                assert.equal(JSON.stringify(await read()), JSON.stringify(rows), '零寫入')
                assert.equal((await be.rpc('updateUsers', [rows.filter((r) => r.id !== AS.id)], 'sys')).state, 'success', '刪除')
                assert.ok(!(await read()).some((r) => r.id === AS.id))
            })

            it(`AID-008 [${mb}] 外部同步 users: srcKey 以 'app:' 開頭者整批拒收 srcKeyInvalid, 帶 id 者照舊 idNotAllowed, 皆零寫入; 其他表之 srcKey 不受此限`, async function() {
                let snap = async () => JSON.stringify((await be.ipc('rows', { table: 'users' })).sort((a, b) => (a.id < b.id ? -1 : 1)))
                let s0 = await snap()
                let mk = (srcKey, k) => ({ srcKey, order: k, name: `aid8-${k}`, email: `aid8-${k}@example.com`, description: '', cgrups: '{}', isAdmin: 'n', isActive: 'y' })
                let n0 = be.readLog().length
                assert.deepEqual(await post(CT, 'users', [mk('ok-1', 0), mk('app:k1', 1)], 'extSrc'), { state: 'error', msg: 'srcKeyInvalid' })
                let { line } = await be.waitLog((o) => o.msg === 'srcKeyInvalid', n0)
                assert.deepEqual({ reason: line.reason, row: line.row, field: line.field }, { reason: 'srcKeyReserved', row: 1, field: 'srcKey' })
                assert.deepEqual(await post(CT, 'users', [{ ...mk('ok-1', 0), id: 'app:k1' }], 'extSrc'), { state: 'error', msg: 'idNotAllowed' })
                assert.equal(await snap(), s0, '零寫入')
                assert.equal((await post(CT, 'users', [mk('ok-1', 0), mk('App:k1', 1)], 'extSrc')).state, 'success', '近似而非此前綴者照收')
                assert.equal((await post(CT, 'grups', [{ srcKey: 'app:g1', order: 0, name: 'aid8-g', description: '', cpemis: '{}' }])).state, 'success', '其他表')
                await be.ipc('raw', { table: 'grups', op: 'del', rows: (await be.ipc('rows', { table: 'grups' })).filter((v) => v.from === 'aidSync') })
            })

            if (mb !== 'id') {
                for (let role of Object.keys(ROLES)) {
                    it(`AID-009 [${mb}] 庫內既有 'app:' 主鍵列(${role}), 使用者以對應鍵對應到它: 全部入口皆拒 cannotGetUserFromPerm、零寫入, 記原因; 同 id 之系統服務用途照常`, async function() {
                        const GU = { id: 'sso-gu', name: 'key-gu', email: 'key-gu@example.com', isAdmin: 'y' }
                        const KEY = 'cannotGetUserFromPerm'
                        const NO = { login: KEY, body: KEY, ...DENY, permOther: KEY, sync: KEY, permSelf: KEY }
                        await be.ipc('raw', { table: 'users', op: 'insert', rows: [{ ...rowOf(AS, 'id', role), email: GU.email, name: GU.name }] })
                        let n0 = be.readLog().length
                        assert.deepEqual(await probe(GU), NO)
                        if (role !== 'disabled') { //停用之列於對應時即不計入, 原因為查無
                            let { line } = await be.waitLog((o) => o.event === 'getTokenUser-error', n0)
                            assert.deepEqual({ msg: line.msg, reason: line.reason, mappingBy: line.mappingBy }, { msg: KEY, reason: 'idReserved', mappingBy: mb })
                        }
                        assert.deepEqual(await probe(AS), AS_ALL, '同 id 之系統服務用途')
                        assert.deepEqual(await probe(GU), NO, '系統服務用途通過之後')
                    })
                }
            }
        })
    }
})
