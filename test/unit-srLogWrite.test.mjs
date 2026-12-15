//server 日誌(srLog)內容之實際落檔斷言: 以真的 srLog(server/srLog.mjs → w-syslog)寫入暫存夾, 再讀檔斷言(跨套件規格〈診斷輸出與遮罩〉D6; 規則帳本 R-LOG-01、ADR-053; pl207)
//
//與其他單元測試之分工: 各模組之單元測試以替身 srLog 驗「寫了哪些鍵、值為何」; 本檔驗「真的寫進檔案之文字」——含 JSON 單行、換行與雙向字元不得製造偽造紀錄、各資料值不得出現在檔案任何位置.
//D6 表之 6 列各至少一案(對照見各案標題之 [D6-n]):
//  [D6-1] 帳號、使用者主鍵(userId)、事件名、結果鍵 → 原文(來自請求端者單行化並限長)     SW-001、SW-008、SW-009
//  [D6-2] 重複列與無效列之值(含 id、name、email 欄)→ 不寫, 只寫欄位名、列號                SW-002、SW-003、SW-004、SW-005
//  [D6-3] 後端與資料庫之錯誤原文(err.message、raw、rawRestore)→ getDiagBriefErr 摘要        SW-006、SW-007、SW-010、SW-011
//  [D6-4] 信箱、姓名、群組名、權限名等欄位內容 → 不寫(只寫欄名、列號、筆數)                  SW-002、SW-003、SW-012(並由 afterEach 對全部案之檔案文字統一掃描)
//  [D6-5] 資料列主鍵(使用者 id 除外; 含 holder 之列主鍵)→ 不寫; holder 為固定表名可寫         SW-004、SW-011
//  [D6-6] 權杖 → 不入 srLog(請求來源字串中之權杖樣式經 maskDiagText 遮蔽, 陣列只給形狀)       SW-009、SW-013
//請求參數含換行與雙向覆寫字元、?token=a&token=b 之陣列(後者於真後端見 api-srlog-noleak)見 SW-008、SW-009、SW-013.
//
//受測: server/srLog.mjs(init 回真 srLog)、server/procCore.mjs、server/syncCore.mjs、server/dataChannel.mjs、server/routeResult.mjs、server/cascadeWrite.mjs
//替身: test/tools/unitOrm.mjs 之 mkTable／mkCore(真 WServOrm 包住替身資料表); srLog 為真(寫入 test/_tmp/unit-srLogWrite/, 測完即刪)
//跑法: npx mocha test/unit-srLogWrite.test.mjs --reporter list --timeout 120000
import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import cacheSt from 'wsemi/src/cacheSt.mjs'
import ds from '../src/schema/index.mjs'
import proc from '../server/procCore.mjs'
import syncCore from '../server/syncCore.mjs'
import createLockSave from '../server/lockSave.mjs'
import createRouteResult from '../server/routeResult.mjs'
import srLogInit, { logResKey } from '../server/srLog.mjs'
import { writeWithCascade } from '../server/cascadeWrite.mjs'
import { createAuthorizeExec, wrapOperOrm } from '../server/dataChannel.mjs'
import { planRefChanges } from '../src/js/refCascade.mjs'
import { staLogs, staTable, clearCache } from '../server/staLogs/staLogsCore.mjs'
import { autoDecl } from './tools/declHelper.mjs'
import { mkTable, mkCore } from './tools/unitOrm.mjs'


const A = assert.strict
const dirTest = path.dirname(fileURLToPath(import.meta.url))
const fdRoot = path.join(dirTest, '_tmp', 'unit-srLogWrite') //測試中介資料一律落 test/_tmp/<案名>/, 測完即刪

const PH = '{新增}' //前端新列之稽核欄位佔位字
const T0 = '2026-01-01T00:00:00.000+08:00'
const AUDIT = { userId: 'id-seed', timeCreate: T0, userIdUpdate: 'id-seed', timeUpdate: T0 }
const ADMIN = 'id-admin' //操作者之使用者主鍵(D6: 可原文)
const APP = 'id-for-application' //外部應用之使用者 id
const J = (o) => JSON.stringify(o)
const OR = { mode: 'OR', isActive: 'y' }

//資料值之哨兵: 凡出現在本檔任一案所寫入之 log 檔文字者即違反 D6(afterEach 對每案統一掃描; 各案另有針對性斷言)
const SECRETS = [
    'seed.one@example.com', 'newbie@example.com', 'example.com',
    '權限洩漏名稱', '群組洩漏名A', '群組洩漏名B', '姓名洩漏者', 'GRP-seed-name', 'PEMIS-seed-name',
    '專案洩漏', 'pk-dup-PRIVATE-77', 'holder-row-PK-77', 'holder-leak',
    'leak@example.com', '洩漏姓名', 'mongodb://', 'p%40ss', 'E11000', 'SECRET', 'demo@example.test',
    'a1b2c3d4e5f60718293a4b5c6d7e8f90',
]

//BIDI: 雙向覆寫與隔離字元(U+202A~U+202E、U+2066~U+2069)與格式字元; 寫入後不得原樣出現於 log 檔
const BIDI = ['\u{202A}', '\u{202B}', '\u{202C}', '\u{202D}', '\u{202E}', '\u{2066}', '\u{2067}', '\u{2068}', '\u{2069}', '\u{200B}', '\u{FEFF}']
const RE_BIDI = new RegExp(`[${BIDI.join('')}]`)


describe('unit-srLogWrite (srLog 實際落檔之內容斷言, D6, R-LOG-01)', function() {

    this.timeout(120000)

    let seq = 0
    let envs = []

    before(function() {
        fs.rmSync(fdRoot, { recursive: true, force: true })
        fs.mkdirSync(fdRoot, { recursive: true })
    })

    after(function() {
        fs.rmSync(fdRoot, { recursive: true, force: true })
    })

    afterEach(async function() {
        for (let e of envs) {
            e.cst.clear() //停止 cacheSt 之 TTL 偵測 timer, 避免 mocha 不結束
            let r = await e.log.read() //任何案寫下之 log 檔文字, 皆不得含資料值之哨兵、雙向字元與換行造成之偽造行
            for (let s of SECRETS) {
                A.equal(r.text.includes(s), false, `log 檔不得含資料值[${s}]`)
            }
            A.equal(RE_BIDI.test(r.text), false, 'log 檔不得含雙向覆寫與格式字元')
            A.equal(r.lines.length, r.logs.length, '每筆紀錄恰為一行 JSON')
            A.ok(r.logs.every((o) => typeof o.event === 'string' && o.event !== ''), '每筆紀錄皆有 event(統計依 event 與 time 計數, R-STA-01)')
            A.ok(r.logs.every((o) => typeof o.time === 'number'), '每筆紀錄皆有 time')
        }
        envs = []
    })

    //mkLog: 真 srLog 寫入全新之暫存夾; read() 結束寫入並讀回全部紀錄(結束後不可再寫)
    function mkLog() {
        seq += 1
        let dir = path.join(fdRoot, `c${seq}`)
        fs.mkdirSync(dir, { recursive: true })
        let srLog = srLogInit({ logFd: dir, logInterval: 'hr' })
        let cache = null
        let log = {
            srLog,
            dir,
            async read() {
                if (cache === null) {
                    await srLog.clear()
                    let text = fs.readdirSync(dir).filter((f) => f.endsWith('.log')).sort().map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('')
                    let lines = text.split(/\r?\n/).filter((s) => s !== '')
                    cache = { text, lines, logs: lines.map((s) => JSON.parse(s)) }
                }
                return cache
            },
        }
        return log
    }

    let mkRow = (table, o) => ({ ...ds[table].funNew(), ...AUDIT, ...o })

    //newRow: 模擬清單頁 addItem 之新列(稽核欄位為佔位字、transient _isNew)
    let newRow = (table, o = {}) => {
        let r = ds[table].funNew()
        r.userId = PH
        r.timeCreate = PH
        r.userIdUpdate = PH
        r.timeUpdate = PH
        r._isNew = true
        return { ...r, ...o }
    }

    //seeds: 四表各一列; 值皆為哨兵(SECRETS)之一, 凡寫入 log 即被 afterEach 抓到
    let seeds = () => ({
        users: [mkRow('users', { id: 'id-u1', order: 1, name: '姓名洩漏者', email: 'seed.one@example.com', cgrups: '{}', isAdmin: 'n', isActive: 'y', from: '' })],
        grups: [mkRow('grups', { id: 'id-g1', order: 1, name: 'GRP-seed-name', cpemis: '{}', from: '' })],
        pemis: [mkRow('pemis', { id: 'id-p1', order: 1, name: 'PEMIS-seed-name', crules: '{}', from: '' })],
        targets: [mkRow('targets', { id: '專案洩漏/頁1/區塊1', order: 1, description: 'd1', from: '' })],
    })

    //mkEnv: 真 srLog＋真 WServOrm 包住替身資料表＋真 procCore／syncCore; hook(woItems) 供注入故障(須於建 core 之前改替身表)
    function mkEnv(hook = null) {
        let sd = seeds()
        let woItems = {}
        for (let t of Object.keys(sd)) {
            woItems[t] = mkTable(sd[t])
        }
        if (hook) {
            hook(woItems)
        }
        let log = mkLog()
        let cst = cacheSt()
        let core = mkCore(ds, woItems)
        let pc = autoDecl(proc(woItems, core.procOrm, { srLog: log.srLog, ...core.lock, lockSave: createLockSave(cst) }), woItems)
        let sc = syncCore({ woItems, procOrm: core.procOrm, lockTabs: core.withTabLocks, srLog: log.srLog, mappingBy: 'id', cascadeRename: true })
        let env = { woItems, log, cst, core, pc, sc }
        envs.push(env)
        return env
    }

    let run = async (fn) => {
        try {
            return { ok: true, v: await fn() }
        }
        catch (err) {
            return { ok: false, v: err }
        }
    }

    let rowsOf = async (woItems, table) => (await woItems[table].select()).sort((a, b) => a.order - b.order)
    let evs = (logs, event) => logs.filter((o) => o.event === event)


    // ===== [D6-1] 帳號／使用者主鍵／事件名／結果鍵 → 原文 =====

    it('SW-001 [D6-1] 事件名、結果鍵(msg)與操作者主鍵(userId)原文落檔; 成功與失敗皆是單行 JSON(level 30／50)', async function() {
        let env = mkEnv()
        //失敗: users 新列 email 與既有列相同
        let r1 = await run(async () => env.pc.updateUsers(ADMIN, [...(await rowsOf(env.woItems, 'users')), newRow('users', { name: 'n2', email: 'seed.one@example.com', cgrups: '{}' })]))
        A.equal(r1.ok, false)
        //成功: targets 新增一列(其 id 為資源名稱, 不得寫入)
        let r2 = await run(async () => env.pc.updateTargets(ADMIN, [...(await rowsOf(env.woItems, 'targets')), newRow('targets', { id: '專案洩漏/頁2/區塊9', description: 'd2' })]))
        A.equal(r2.ok, true, `實得 ${String(r2.v)}`)
        let { logs } = await env.log.read()
        let ck = evs(logs, 'updateTabItems-ckKey-error')
        A.equal(ck.length, 1)
        A.equal(ck[0].level, 50)
        A.equal(ck[0].msg, 'saveRowFieldDuplicate', '結果鍵原文')
        A.equal(ck[0].keyTable, 'users', '表名原文(固定集合)')
        let er = evs(logs, 'updateUsers-error')
        A.equal(er.length, 1)
        A.equal(er[0].userId, ADMIN, '使用者主鍵原文')
        A.equal(er[0].msg, 'saveRowFieldDuplicate')
        let ok = evs(logs, 'updateTargets-success')
        A.equal(ok.length, 1)
        A.equal(ok[0].level, 30)
        A.equal(ok[0].userId, ADMIN)
    })


    // ===== [D6-2][D6-4][D6-5] 重複列與無效列之值不寫 =====

    it('SW-002 [D6-2][D6-4] users: 新列 email(信箱樣式)與既有列重複 → ckKey-error 只寫欄位名(key)與列號(row, 整數), 不寫 value 與信箱', async function() {
        let env = mkEnv()
        let r = await run(async () => env.pc.updateUsers(ADMIN, [...(await rowsOf(env.woItems, 'users')), newRow('users', { name: 'n2', email: 'seed.one@example.com', cgrups: '{}' })]))
        A.deepEqual(r, { ok: false, v: 'saveRowFieldDuplicate' })
        let { logs } = await env.log.read()
        let ck = evs(logs, 'updateTabItems-ckKey-error')[0]
        A.equal(ck.key, 'email')
        A.equal(ck.reason, 'emailDuplicate')
        A.ok(Number.isInteger(ck.row) && ck.row === 1, `row 為列號(新列在第 2 列, 索引 1), 實得 ${ck.row}`)
        A.equal('value' in ck, false, '不得有 value 鍵')
        A.deepEqual(Object.keys(ck).sort(), ['event', 'hostname', 'key', 'keyTable', 'level', 'msg', 'pid', 'reason', 'row', 'time'])
    })

    it('SW-003 [D6-2][D6-4] pemis／grups: 新列 name(姓名與中文名稱)與既有列重複 → nameDuplicate 只寫欄位名與列號, 不寫名稱', async function() {
        for (let [table, nameSeed, fn] of [['pemis', '權限洩漏名稱', 'updatePemis'], ['grups', '群組洩漏名A', 'updateGrups']]) {
            let env = mkEnv((wo) => {
                //把種子列改名為中文名稱, 使重複之值為姓名樣式
                let row = wo[table].get(table === 'pemis' ? 'id-p1' : 'id-g1')
                wo[table] = mkTable([{ ...row, name: nameSeed }])
            })
            let r = await run(async () => env.pc[fn](ADMIN, [...(await rowsOf(env.woItems, table)), newRow(table, { name: nameSeed })]))
            A.deepEqual(r, { ok: false, v: 'nameDuplicate' }, table)
            let { logs, text } = await env.log.read()
            let ck = evs(logs, 'updateTabItems-ckKey-error')[0]
            A.equal(ck.key, 'name')
            A.equal(ck.msg, 'nameDuplicate')
            A.equal(ck.keyTable, table)
            A.ok(Number.isInteger(ck.row) && ck.row === 1)
            A.equal('value' in ck, false)
            A.equal(text.includes(nameSeed), false, `${table}: log 檔不得含名稱`)
        }
    })

    it('SW-004 [D6-2][D6-5] 重複之主鍵值(pemis／grups／users 之 id、targets 之 id＝標的名稱)不寫; 只寫 key=id 與列號', async function() {
        for (let [table, fn, nm] of [['pemis', 'updatePemis', 'N'], ['grups', 'updateGrups', 'N'], ['users', 'updateUsers', 'N']]) {
            let env = mkEnv()
            let dupId = 'pk-dup-PRIVATE-77'
            let extra = (k) => (table === 'users') ? { name: `${nm}${k}`, email: `n${k}@x.test`, cgrups: '{}' } : { name: `${nm}${k}` }
            let rows = [...(await rowsOf(env.woItems, table)), newRow(table, { id: dupId, ...extra(1) }), newRow(table, { id: dupId, ...extra(2) })]
            let r = await run(() => env.pc[fn](ADMIN, rows))
            A.deepEqual(r, { ok: false, v: 'saveRowFieldDuplicate' }, table)
            let { logs } = await env.log.read()
            let ck = evs(logs, 'updateTabItems-ckKey-error')[0]
            A.equal(ck.key, 'id', table)
            A.equal(ck.msg, 'saveRowFieldDuplicate')
            A.ok(Number.isInteger(ck.row) && ck.row >= 0)
            A.equal('value' in ck, false)
        }
        //targets: id 即標的名稱(專案/頁/區塊), 屬資源名稱, 不寫
        let env = mkEnv()
        let nameT = '專案洩漏/頁1/區塊1'
        let r = await run(async () => env.pc.updateTargets(ADMIN, [mkRow('targets', { id: nameT, order: 1 }), mkRow('targets', { id: nameT, order: 2 })]))
        A.deepEqual(r, { ok: false, v: 'saveRowFieldDuplicate' })
        let { logs, text } = await env.log.read()
        let ck = evs(logs, 'updateTabItems-ckKey-error')[0]
        A.equal(ck.key, 'id')
        A.equal(ck.keyTable, 'targets')
        A.equal(text.includes('專案洩漏'), false)
    })

    it('SW-005 [D6-2] 無效列(空名稱、非字串 email)→ saveRowFieldInvalid 只寫欄位名與列號, 不寫值', async function() {
        let env = mkEnv()
        let r1 = await run(async () => env.pc.updatePemis(ADMIN, [...(await rowsOf(env.woItems, 'pemis')), newRow('pemis', { name: '' })]))
        A.deepEqual(r1, { ok: false, v: 'saveRowFieldInvalid' })
        let r2 = await run(async () => env.pc.updateUsers(ADMIN, [...(await rowsOf(env.woItems, 'users')), newRow('users', { name: 'n2', email: 42, cgrups: '{}' })]))
        A.deepEqual(r2, { ok: false, v: 'saveRowFieldInvalid' })
        let { logs } = await env.log.read()
        let cks = evs(logs, 'updateTabItems-ckKey-error')
        A.equal(cks.length, 2)
        A.deepEqual(cks.map((o) => [o.keyTable, o.key, o.msg]), [['pemis', 'name', 'saveRowFieldInvalid'], ['users', 'email', 'saveRowFieldInvalid']])
        A.ok(cks.every((o) => Number.isInteger(o.row) && !('value' in o)))
    })


    // ===== [D6-3] 後端與資料庫之錯誤原文不寫, 只寫 getDiagBriefErr 摘要 =====

    it('SW-006 [D6-3] 資料庫錯誤訊息含欄位值與連線字串(Error、字串、帶 code) → updateTargets-error 之 err 為摘要, 不含信箱、姓名、連線字串; 無 raw 鍵', async function() {
        //[錯誤, 預期之 err 摘要]: 白名單內之資料庫代碼(LOG_ERR_OPT.codes)須保留(拿掉 codes 者 Error 11000 會退為 Error), 字串與無代碼之 Error 只給類別
        let errs = [
            [Object.assign(new Error('E11000 duplicate key error collection: db.users index: email_1 dup key: { email: "leak@example.com", name: "洩漏姓名" }'), { code: 11000 }), '(Error 11000)'],
            [new Error('connect ECONNREFUSED mongodb://admin:p%40ss@10.1.2.3:27017/permdb'), '(Error)'],
            ['MongoServerError: failed to read { email: "leak@example.com" } SECRET', '(string)'],
        ]
        for (let [e, brief] of errs) {
            let env = mkEnv((wo) => {
                wo.targets.select = async () => {
                    throw e
                }
            })
            let r = await run(() => env.pc.updateTargets(ADMIN, [mkRow('targets', { id: '專案洩漏/頁1/區塊1', order: 1 })]))
            A.equal(r.ok, false)
            let { logs } = await env.log.read()
            let er = evs(logs, 'updateTargets-error')
            A.equal(er.length, 1, `實得事件 ${logs.map((o) => o.event)}`)
            A.equal(er[0].userId, ADMIN)
            A.ok(typeof er[0].msg === 'string' && /^[A-Za-z]+$/.test(er[0].msg), `msg 為結果鍵, 實得 ${er[0].msg}`)
            A.equal(er[0].err, brief, `err 為 getDiagBriefErr 摘要, 實得 ${er[0].err}`)
            A.ok(['raw', 'rawRestore', 'message'].every((k) => !(k in er[0])), '無 raw 類鍵')
        }
    })

    it('SW-007 [D6-3] 寫入後讀回失敗(資料庫錯誤含欄位值)→ updateTabItems-readBack-error 之 err 為摘要', async function() {
        let failRead = false
        let env = mkEnv((wo) => {
            let ins = wo.targets.insert
            let sel = wo.targets.select
            wo.targets.insert = async (d) => {
                let r = await ins(d)
                failRead = true //新增完成之後之讀取(returnRows 之讀回)失敗
                return r
            }
            wo.targets.select = async (f) => {
                if (failRead) {
                    throw new Error('read failed { email: "leak@example.com" } SECRET')
                }
                return sel(f)
            }
        })
        let r = await run(async () => env.pc.updateTargets(ADMIN, [...(await rowsOf(env.woItems, 'targets')), newRow('targets', { id: '專案洩漏/頁2/區塊9', description: 'd2' })], { returnRows: true }))
        A.equal(r.ok, true, `讀回失敗不影響寫入結果, 實得 ${String(r.v)}`)
        let { logs } = await env.log.read()
        let rb = evs(logs, 'updateTabItems-readBack-error')
        A.equal(rb.length, 1, `實得事件 ${logs.map((o) => o.event)}`)
        A.equal(rb[0].err, '(Error)')
        A.equal(rb[0].msg, 'getDataError')
        A.equal(rb[0].userId, ADMIN)
    })


    // ===== [D6-1][D6-6] 請求端參數: 單行化、限長、陣列只給形狀、權杖樣式遮蔽 =====

    it('SW-008 [D6-1] 外部匯入之來源名稱(from)含換行與雙向覆寫字元 → 落檔為單行、字元換成空白或 ?; 超過 256 字元截斷接 ...; 不產生偽造之紀錄行', async function() {
        let evil = `appX\n{"event":"FORGED-LINE","level":60}\u{202E}z${'y'.repeat(400)}`
        let env = mkEnv()
        //失敗路徑(整批拒收): 同批兩列同名
        let r1 = await run(() => env.sc.syncAndReplaceTabs(APP, { from: evil, rows: [{ srcKey: 'k1', name: '群組洩漏名A', description: 'd', cpemis: '{}' }, { srcKey: 'k2', name: '群組洩漏名A', description: 'd', cpemis: '{}' }] }, 'grups'))
        A.deepEqual(r1, { ok: false, v: 'invalidRows' })
        //成功路徑
        let r2 = await run(() => env.sc.syncAndReplaceTabs(APP, { from: evil, rows: [{ srcKey: 'k1', name: '群組洩漏名A', description: 'd', cpemis: '{}' }] }, 'grups'))
        A.equal(r2.ok, true, `實得 ${J(r2.v)}`)
        let { logs, lines } = await env.log.read()
        A.equal(logs.some((o) => o.event === 'FORGED-LINE' || o.level === 60), false, '請求端字串不得偽造出另一筆紀錄')
        A.equal(lines.length, logs.length)
        let er = evs(logs, 'syncAndReplaceTabs-error')[0]
        let df = evs(logs, 'syncAndReplaceTabs-diff')[0]
        for (let o of [er, df]) {
            A.ok(typeof o.from === 'string' && o.from.startsWith('appX {"event":"FORGED-LINE"'), `換行換成空白(單行化), 實得 ${o.from.slice(0, 40)}`)
            A.ok(o.from.includes('?z'), '雙向覆寫字元換成 ?')
            A.ok(o.from.length <= 259 && o.from.endsWith('...'), `限長 256 並接 ..., 實得長度 ${o.from.length}`)
        }
        A.equal(er.reason, 'nameDuplicate')
        A.equal(er.field, 'name')
        A.ok(Number.isInteger(er.row))
        A.equal(df.userId, APP, '外部應用之使用者主鍵原文')
        A.equal(df.nAdd, 1)
        //來源名稱為非字串(陣列): 只寫 invalidFrom, 不寫值
        let env2 = mkEnv()
        let r3 = await run(() => env2.sc.syncAndReplaceTabs(APP, { from: ['SECRET-FROM'], rows: [] }, 'grups'))
        A.deepEqual(r3, { ok: false, v: 'invalidFrom' })
        let l3 = (await env2.log.read()).logs
        A.equal(evs(l3, 'syncAndReplaceTabs-error')[0].msg, 'invalidFrom')
        A.equal('from' in evs(l3, 'syncAndReplaceTabs-error')[0], false)
    })

    it('SW-009 [D6-1][D6-6] 資料通道之 userId、tableName、methodName 來自請求本文: 字串單行化並限長, 陣列與物件只給形狀(權杖陣列不入檔)', async function() {
        let log = mkLog()
        envs.push({ log, cst: { clear() {} } })
        let evil = 'a\nFORGED\u{202E}b'
        let ax = createAuthorizeExec({ srLog: log.srLog })
        ax({ userId: ['tok-A-SECRET', 'tok-B-SECRET'], tableName: evil, methodName: 'x'.repeat(400), input: [] }) //?token=a&token=b 形狀之陣列
        ax({ userId: ADMIN, tableName: { k: 'SECRET-T' }, methodName: 'save', input: [] }) //非 select 即拒絕並記錄(select 且有 userId 者放行、不記)
        let f = wrapOperOrm(async () => {
            throw new Error('SECRET: failed { email: "leak@example.com" }')
        }, { srLog: log.srLog })
        await f(ADMIN, evil, 'select').then(() => 0, () => 0)
        let { logs, text } = await log.read()
        let a1 = logs[0]
        A.equal(a1.event, 'authorizeExec')
        A.equal(a1.userId, '(array, length=2)', '陣列只給形狀')
        A.equal(a1.tableName, 'a FORGED?b')
        A.ok(a1.methodName.length <= 259 && a1.methodName.endsWith('...'))
        A.equal(logs[1].tableName, '(keys: k)')
        A.equal(logs[1].userId, ADMIN, '使用者主鍵原文')
        let oe = evs(logs, 'operOrm-error')[0]
        A.equal(oe.userId, ADMIN)
        A.equal(oe.tableName, 'a FORGED?b')
        A.equal(oe.err, '(Error)')
        A.equal(oe.msg, 'anUnexpectedErrorOccurred')
        A.equal(text.includes('tok-A-SECRET') || text.includes('tok-B-SECRET'), false)
    })

    it('SW-013 [D6-6] 請求來源字串中之權杖樣式(Bearer、token=)經 maskDiagText 遮蔽; 權杖本身不入 srLog', async function() {
        let env = mkEnv()
        let tok = 'a1b2c3d4e5f60718293a4b5c6d7e8f90'
        let r = await run(() => env.sc.syncAndReplaceTabs(APP, { from: `Bearer ${tok} token=${tok}`, rows: [{ srcKey: 'k1', name: 'N1', description: 'd', cpemis: '{}' }, { srcKey: 'k2', name: 'N1', description: 'd', cpemis: '{}' }] }, 'grups'))
        A.equal(r.ok, false)
        let { logs } = await env.log.read()
        A.equal(evs(logs, 'syncAndReplaceTabs-error')[0].from, 'Bearer *** token=***')
    })


    // ===== [D6-3] 路由與引用連帶 =====

    it('SW-010 [D6-3] hapi 路由失敗(Error 含信箱與資料庫位址)→ 回固定鍵; log 之 err 只有 (Error)', async function() {
        let log = mkLog()
        envs.push({ log, cst: { clear() {} } })
        let rr = createRouteResult({ srLog: log.srLog })
        let r = rr({ state: 'error', msg: new Error('E11000 { email: "leak@example.com" } mongodb://u:p%40ss@h/db SECRET') }, 'api/getPerm-error')
        A.deepEqual(r, { state: 'error', msg: 'anUnexpectedErrorOccurred' })
        let { logs } = await log.read()
        A.equal(logs.length, 1)
        A.equal(logs[0].event, 'api/getPerm-error')
        A.equal(logs[0].err, '(Error)')
        A.equal(logs[0].msg, 'anUnexpectedErrorOccurred')
    })

    it('SW-011 [D6-3][D6-5] 引用連帶補償失敗: err／errRestore 為摘要, holder(固定表名)原文, 引用端列主鍵與其信箱不寫', async function() {
        let log = mkLog()
        envs.push({ log, cst: { clear() {} } })
        let holdersOld = [{ id: 'holder-row-PK-77', cgrups: J({ A: OR }), userIdUpdate: 'u0', timeUpdate: 't0', email: 'holder-leak@x.test', from: '' }]
        let plan = planRefChanges({ keyTable: 'grups', rowsOld: [{ id: 'g1', name: 'A' }], rowsNew: [{ id: 'g1', name: 'B' }], holdersOld })
        let woItems = {
            [plan.holder]: {
                save: async () => Promise.reject(new Error('restore failed: id[holder-row-PK-77] holder-leak@x.test')),
            },
        }
        let procOrm = async () => Promise.reject(new Error('failed to save data: id[holder-row-PK-77] holder-leak@x.test'))
        let r = await run(() => writeWithCascade({ plan, holdersOld, woItems, procOrm, userId: ADMIN, srLog: log.srLog, writeMain: async () => 'MAIN' }))
        A.deepEqual(r, { ok: false, v: 'saveCascadePartial' })
        let { logs } = await log.read()
        let lg = evs(logs, 'refCascade-restore-error')[0]
        A.equal(lg.holder, 'users', 'holder 為固定之表名, 可原文')
        A.equal(lg.keyTable, 'grups')
        A.equal(lg.userId, ADMIN)
        A.equal(lg.nHolders, 1)
        A.equal(lg.err, '(Error)')
        A.equal(lg.errRestore, '(Error)')
        A.ok(['raw', 'rawRestore'].every((k) => !(k in lg)))
    })

    it('SW-014 [D6-3] 結果鍵之形狀檢查(logResKey): key 形狀之字串照記; 含信箱、姓名、引號、等號、斜線、換行、超長之字串與 Error、非字串只給摘要', function() {
        //key 形狀(語系 key 與本套件固定詞彙): 英數字起頭, 以英數字或 _ . : - [ ] 結尾(不得為空白), 其間容 _ . : - [ ] 與空白, 至多 128 字元
        A.equal(logResKey('anUnexpectedErrorOccurred'), 'anUnexpectedErrorOccurred')
        A.equal(logResKey('a.b:c-d_e [f]'), 'a.b:c-d_e [f]')
        A.equal(logResKey('x'.repeat(128)), 'x'.repeat(128), '128 字元為上限, 含')
        //上游以字串 reject 夾帶之資料(信箱、姓名、資料庫訊息、值)不是 key
        let notKeys = ['leak@example.com', '姓名洩漏者', 'E11000 { email: "x" }', 'a=b', 'x'.repeat(129), ' lead', 'trail ', '', 'line1\nline2', 'a/b']
        for (let s of notKeys) {
            A.equal(logResKey(s), '(string)', `非 key 形狀之字串只給摘要: ${JSON.stringify(s).slice(0, 30)}`)
        }
        A.equal(logResKey(new Error('leak@example.com')), '(Error)')
        A.equal(logResKey(null), '(null)')
        A.equal(logResKey(undefined), '(undefined)')
        A.equal(logResKey(42), '(number)')
        A.equal(logResKey({ email: 'leak@example.com' }), '(object)')
        A.equal(logResKey(['leak@example.com']), '(object)')
    })

    it('SW-015 [D6-3] 外部匯入寫入失敗(資料庫錯誤含欄位值與連線字串)→ 外部應用收固定鍵 saveWriteFail; syncAndReplaceTabs-error 之 err 為摘要, 無 raw 鍵', async function() {
        let nInsert = 0
        let env = mkEnv((wo) => {
            wo.users.insert = async () => {
                nInsert += 1
                throw Object.assign(new Error('E11000 duplicate key { email: "leak@example.com", name: "洩漏姓名" } mongodb://u:p%40ss@h/db SECRET'), { code: 11000 })
            }
        })
        let r = await run(() => env.sc.syncAndReplaceTabs(APP, { from: 'appX', rows: [{ srcKey: 'u-1', name: '洩漏姓名', email: 'leak@example.com', description: 'd', cgrups: '{}', isAdmin: 'n', isActive: 'y' }] }, 'users'))
        A.equal(r.ok, false)
        A.equal(r.v, 'saveWriteFail', `外部應用收固定鍵, 實得 ${String(r.v)}`)
        let { logs } = await env.log.read()
        let er = evs(logs, 'syncAndReplaceTabs-error')
        A.equal(er.length, 1, `實得事件 ${logs.map((o) => o.event)}`)
        A.equal(er[0].msg, 'saveWriteFail')
        A.equal(er[0].keyTable, 'users')
        A.equal(er[0].from, 'appX')
        A.ok(nInsert >= 1, '前提: 注入故障之 insert 確實被呼叫(寫入失敗由它而來)')
        //寫入層(cascadeWrite)已把資料庫錯誤收斂為固定鍵字串再拋出, 本站點收到之 err 為該字串 → 摘要精確為 (string)(不得是訊息原文, 亦不得多出其他欄)
        A.equal(er[0].err, '(string)', `err 為 getDiagBriefErr 摘要, 實得 ${er[0].err}`)
        A.ok(['raw', 'rawRestore', 'message'].every((k) => !(k in er[0])), '無 raw 類鍵')
    })

    it('SW-016 [D6-2] 統計掃描跳過檔案之警告(fun-staLogs): 輪替檔名原文; log 資料夾內他人放入之檔名(含信箱)寫 (other); 不帶讀檔錯誤文字', async function() {
        let FIXED = 1788150896789 //2026-08-31 12:34:56 +08:00(同 unit-staEvent-golden)
        let log = mkLog()
        envs.push({ log, cst: { clear() {} } })
        let fdLog = path.join(fdRoot, 'sta-skip')
        fs.mkdirSync(fdLog, { recursive: true })
        let ln = JSON.stringify({ level: 30, time: FIXED - 3600000, event: 'e1' }) + '\n'
        //[檔名, 寫入 srLog 之名稱]: 輪替檔名(月 01～12、日 01～31、時 00～23)原文; 其餘(含信箱、不可能之日期或小時、大小寫變體、前後空白)皆為 (other)
        let names = [
            ['2026-08-31T11.log', '2026-08-31T11.log'],
            ['2026-08-30.log', '2026-08-30.log'],
            ['demo@example.test.log', '(other)'],
            ['2026-08-31T99.log', '(other)'],
            ['2026-13-01.log', '(other)'],
            ['2026-08-31T10.LOG', '(other)'], //副檔名大小寫變體(與上列為不同檔: 小時不同, Windows 檔名不分大小寫故不與 T11.log 同名)
            [' 2026-08-31T11.log', '(other)'],
        ]
        for (let [n] of names) {
            fs.writeFileSync(path.join(fdLog, n), ln) //非輪替檔名: listFiles 對非預期檔名 fail-open 保留掃描
        }
        let want = new Map(names)
        let scanFiles = async (files) => files.map((f) => ({ name: f.name, ok: false, err: 'read failed leak@example.com' }))
        let scanTableFiles = async (files) => ({ kp: {}, errors: files.map((f) => ({ name: f.name, err: 'read failed leak@example.com' })) })
        clearCache()
        let r1 = await staLogs(7, 'hr', { fdLog, timeNow: FIXED, scanFiles, srLog: log.srLog, useCache: false })
        A.deepEqual(r1.stat.errors.map((e) => e.name).sort(), [...want.keys()].sort(), '全部檔皆被略過; 回給呼叫端之 errors 仍為原檔名(不受影響)')
        await staTable({ fdLog, timeNow: FIXED, scanTableFiles, srLog: log.srLog })
        let { logs } = await log.read()
        let ws = evs(logs, 'fun-staLogs')
        A.equal(ws.length, names.length * 2, `staLogs 與 staTable 各一筆/檔, 實得事件 ${logs.map((o) => o.event)}`)
        A.ok(ws.every((o) => o.key === 'staLogsFileSkipped' && o.level === 40 && !('err' in o)), '固定鍵、警告級、不帶 err')
        //兩條路徑各自驗(前 N 筆為 staLogs、後 N 筆為 staTable; 各路徑之名稱多重集合須等於預期)
        let expectNames = names.map(([, w]) => w).sort()
        A.deepEqual(ws.slice(0, names.length).map((o) => o.name).sort(), expectNames, 'staLogs 路徑之 name')
        A.deepEqual(ws.slice(names.length).map((o) => o.name).sort(), expectNames, 'staTable 路徑之 name')
        clearCache()
    })


    // ===== [D6-4] 欄位內容(信箱、姓名、群組名、權限名)不寫 =====

    it('SW-012 [D6-4] 成功路徑(後台整表寫入與外部匯入)之 log 只含計數、表名、使用者主鍵與固定詞彙, 不含信箱、姓名、群組名、權限名', async function() {
        let env = mkEnv()
        let r1 = await run(async () => env.pc.updateGrups(ADMIN, [...(await rowsOf(env.woItems, 'grups')), newRow('grups', { name: '群組洩漏名B', cpemis: '{}' })]))
        A.equal(r1.ok, true, `實得 ${String(r1.v)}`)
        let r2 = await run(() => env.sc.syncAndReplaceTabs(APP, { from: 'appX', rows: [{ srcKey: 'u-1', name: '姓名洩漏者', email: 'newbie@example.com', description: 'd', cgrups: '{}', isAdmin: 'n', isActive: 'y' }] }, 'users'))
        A.equal(r2.ok, true, `實得 ${J(r2.v)}`)
        let { logs } = await env.log.read()
        A.deepEqual(evs(logs, 'updateGrups-success').map((o) => Object.keys(o).filter((k) => !['level', 'time', 'pid', 'hostname'].includes(k)).sort()), [['event', 'userId']])
        let df = evs(logs, 'syncAndReplaceTabs-diff')[0]
        A.deepEqual(Object.keys(df).filter((k) => !['level', 'time', 'pid', 'hostname'].includes(k)).sort(), ['event', 'from', 'keyTable', 'nAdd', 'nDel', 'nMigrate', 'nSame', 'nUpdate', 'userId'], '只有事件、來源名稱、表名、使用者主鍵與各項計數')
        A.equal(df.from, 'appX')
        A.equal(df.keyTable, 'users')
        A.equal(df.userId, APP)
    })

})
