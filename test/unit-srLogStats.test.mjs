//後台統計(server/staLogs/)不受 srLog 內容改為 D6 遮罩之影響: 新舊 log 混存時仍依 event 正確計數(跨套件規格〈診斷輸出與遮罩〉D6; 規則帳本 R-LOG-01、R-LOG-02; ADR-053; pl207)
//
//統計只依每行之 event(字串)與 time(毫秒)計數(staLogsCore: 任何帶 event 字串之行皆計入, 不看其他鍵), 本次改動不新增、不更名、不刪任何 event; 只改其他鍵(raw／rawRestore→err／errRestore 摘要; 移除 value)
//述語(ST-*):
//  ST-001 同一目錄混存「舊格式行(含 raw、rawRestore、value 鍵)」與「新格式行(真 srLog 由真 procCore 流程寫出, 含 err 摘要)」→ 各 event 之計數＝兩種行各自筆數之和, 與其他鍵之有無與內容無關
//  ST-002 新格式行之 event 集合與舊格式相同事件之名稱一致(未更名): 舊行與新行以同一組 event 名稱計數於同一個統計桶集合
//  ST-004 logInterval 只收 'hr'、'day': 'hr' 每小時一檔, 'day' 每日一檔, 未給與其他值皆同 'hr'; 給了而無效者於 debug 開啟時提示一次且不帶輸入值(R-OPT-01)
//  ST-005 未給 log 資料夾者, 寫入(srLog)與統計(procStaInfor、staLogsCore)皆用工作目錄下之 logs(R-OPT-01)
//  ST-003 新行之每個鍵皆不影響統計輸出: 只改變非 event／time 之鍵(換成舊鍵、增刪鍵)後, 統計輸出逐位元相同
//受測: server/staLogs/staLogsCore.mjs(staLogs)、server/srLog.mjs(真 srLog)、server/procCore.mjs(寫新行之真實流程)
//與 unit-staEvent-golden 分工: golden 以既有 fixture 深比較舊格式輸出, 本檔守「新格式行與舊格式行混存」.
//跑法: npx mocha test/unit-srLogStats.test.mjs --reporter list --timeout 120000
import './staLogs-golden/setTz.mjs' //桶標籤依本地時區; 須於 dayjs 首次使用前 import
import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import ot from 'dayjs'
import cacheSt from 'wsemi/src/cacheSt.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import ds from '../src/schema/index.mjs'
import proc from '../server/procCore.mjs'
import createLockSave from '../server/lockSave.mjs'
import srLogInit from '../server/srLog.mjs'
import procSta from '../server/procStaInfor.mjs'
import { staLogs, staTable } from '../server/staLogs/staLogsCore.mjs'
import { autoDecl } from './tools/declHelper.mjs'
import { mkTable, mkCore } from './tools/unitOrm.mjs'


const A = assert.strict
const dirTest = path.dirname(fileURLToPath(import.meta.url))
const fdRoot = path.join(dirTest, '_tmp', 'unit-srLogStats') //測試中介資料一律落 test/_tmp/<案名>/, 測完即刪

const PH = '{新增}'
const T0 = '2026-01-01T00:00:00.000+08:00'
const AUDIT = { userId: 'id-seed', timeCreate: T0, userIdUpdate: 'id-seed', timeUpdate: T0 }
const HOUR = 3600 * 1000


describe('unit-srLogStats (新舊 log 混存時後台統計仍依 event 正確計數, R-LOG-02)', function() {

    this.timeout(120000)

    let seq = 0

    before(function() {
        fs.rmSync(fdRoot, { recursive: true, force: true })
        fs.mkdirSync(fdRoot, { recursive: true })
    })

    after(function() {
        fs.rmSync(fdRoot, { recursive: true, force: true })
    })

    //writeNew: 真 procCore 流程經真 srLog 寫入 dir; 流程: users 重複 email 被拒(ckKey-error、updateUsers-error)、targets 新增成功(updateTargets-success)、targets 讀取失敗(updateTargets-error)
    async function writeNew(dir) {
        let srLog = srLogInit({ logFd: dir, logInterval: 'hr' })
        let mk = (table, o) => ({ ...ds[table].funNew(), ...AUDIT, ...o })
        let woItems = {
            users: mkTable([mk('users', { id: 'id-u1', order: 1, name: 'a', email: 'dup.one@example.com', cgrups: '{}', isAdmin: 'n', isActive: 'y', from: '' })]),
            grups: mkTable([]),
            pemis: mkTable([]),
            targets: mkTable([mk('targets', { id: 'T1', order: 1, description: 'd1', from: '' })]),
        }
        let nu = (table, o) => ({ ...ds[table].funNew(), userId: PH, timeCreate: PH, userIdUpdate: PH, timeUpdate: PH, _isNew: true, ...o })
        let cst = cacheSt()
        try {
            let core = mkCore(ds, woItems)
            let pc = autoDecl(proc(woItems, core.procOrm, { srLog, ...core.lock, lockSave: createLockSave(cst) }), woItems)
            let rowsU = (await woItems.users.select()).concat([nu('users', { name: 'b', email: 'dup.one@example.com', cgrups: '{}' })])
            await pc.updateUsers('id-admin', rowsU).catch(() => 0)
            await pc.updateTargets('id-admin', (await woItems.targets.select()).concat([nu('targets', { id: 'T2', description: 'd2' })])).catch(() => 0)
            woItems.targets.select = async () => {
                throw new Error('read failed { email: "dup.one@example.com" }')
            }
            let core2 = mkCore(ds, woItems)
            let pc2 = autoDecl(proc(woItems, core2.procOrm, { srLog, ...core2.lock, lockSave: createLockSave(cst) }), woItems)
            await pc2.updateTargets('id-admin', [mk('targets', { id: 'T1', order: 1 })]).catch(() => 0)
        }
        finally {
            cst.clear()
            await srLog.clear()
        }
    }

    //舊格式行: 2026-12-15 前之寫法(帶 raw／rawRestore 原文與 value 值), 事件名同新格式
    let oldLines = (t) => [
        { level: 50, event: 'updateTabItems-ckKey-error', keyTable: 'users', key: 'email', msg: 'saveRowFieldDuplicate', reason: 'emailDuplicate', row: 3, value: 'old.leak@example.com' },
        { level: 50, event: 'updateTabItems-ckKey-error', keyTable: 'pemis', key: 'name', msg: 'nameDuplicate', row: 1, value: '舊值' },
        { level: 50, event: 'updateUsers-error', userId: 'id-admin', msg: 'saveRowFieldDuplicate' },
        { level: 50, event: 'updateTargets-error', userId: 'id-admin', msg: 'getDataError', raw: 'E11000 duplicate key { email: "old.leak@example.com" }' },
        { level: 50, event: 'refCascade-restore-error', keyTable: 'grups', holder: 'users', nHolders: 1, raw: 'failed id[u1]', rawRestore: 'restore failed id[u1]', userId: 'id-admin' },
        { level: 30, event: 'updateTargets-success', userId: 'id-admin' },
    ].map((o, k) => JSON.stringify({ time: t + k, pid: 1, hostname: 'old', ...o }))

    let readNew = (dir) => fs.readdirSync(dir).filter((f) => f.endsWith('.log')).sort().map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('').split(/\r?\n/).filter((s) => s !== '').map((s) => JSON.parse(s))

    let countBy = (rs) => {
        let kp = {}
        for (let r of rs) {
            for (let [k, v] of Object.entries(r.data)) {
                if (k !== 'count') {
                    kp[k] = (kp[k] || 0) + v
                }
            }
        }
        return kp
    }
    let total = (rs) => rs.reduce((a, r) => a + r.data.count, 0)

    //mkDir: 全新之 log 夾, 含新格式行(真 srLog)與前 2 小時之舊格式行
    async function mkDir() {
        seq += 1
        let dir = path.join(fdRoot, `c${seq}`)
        fs.mkdirSync(dir, { recursive: true })
        await writeNew(dir)
        return dir
    }

    it('ST-001 新舊格式行混存於同一目錄: 各 event 計數＝舊行與新行筆數之和(與 raw、rawRestore、value、err 等其他鍵無關), 總筆數相符', async function() {
        let dir = await mkDir()
        let news = readNew(dir)
        A.ok(news.length >= 4, `新行應至少 4 筆, 實得 ${news.length}`)
        let now = Date.now() //同一案內所有取時點共用一個時刻(免跨整點使桶標籤不同)
        let tOld = now - 2 * HOUR
        fs.writeFileSync(path.join(dir, `${ot(tOld).format('YYYY-MM-DDTHH')}.log`), oldLines(tOld).join('\n') + '\n', 'utf8')
        let r = await staLogs(7, 'hr', { fdLog: dir, timeNow: now, useCache: false })
        let want = {}
        for (let o of [...news, ...oldLines(tOld).map((s) => JSON.parse(s))]) {
            want[o.event] = (want[o.event] || 0) + 1
        }
        A.deepEqual(countBy(r.rs), want)
        A.equal(total(r.rs), news.length + 6)
        //混存確實有兩種格式: 新行無 raw／rawRestore／value, 且帶 err 摘要
        A.ok(news.every((o) => !('raw' in o) && !('rawRestore' in o) && !('value' in o)))
        A.ok(news.some((o) => typeof o.err === 'string'), '新行應有 err 摘要')
    })

    it('ST-002 新行之 event 名稱與舊行同名者合併計數於同一事件(未更名): updateTabItems-ckKey-error、updateUsers-error、updateTargets-error、updateTargets-success', async function() {
        let dir = await mkDir()
        let news = readNew(dir)
        let names = new Set(news.map((o) => o.event))
        for (let ev of ['updateTabItems-ckKey-error', 'updateUsers-error', 'updateTargets-success', 'updateTargets-error']) {
            A.ok(names.has(ev), `新行應有 ${ev}, 實得 ${[...names]}`)
        }
        let now = Date.now()
        let tOld = now - 2 * HOUR
        fs.writeFileSync(path.join(dir, `${ot(tOld).format('YYYY-MM-DDTHH')}.log`), oldLines(tOld).join('\n') + '\n', 'utf8')
        let r = await staLogs(7, 'hr', { fdLog: dir, timeNow: now, useCache: false })
        let c = countBy(r.rs)
        let nNew = (ev) => news.filter((o) => o.event === ev).length
        A.equal(c['updateTabItems-ckKey-error'], nNew('updateTabItems-ckKey-error') + 2)
        A.equal(c['updateUsers-error'], nNew('updateUsers-error') + 1)
        A.equal(c['updateTargets-error'], nNew('updateTargets-error') + 1)
        A.equal(c['updateTargets-success'], nNew('updateTargets-success') + 1)
        A.equal(c['refCascade-restore-error'], 1, '只有舊行者仍計入')
    })

    it('ST-003 只改變非 event／time 之鍵(換成舊鍵、增刪鍵、改值)後, 統計輸出逐位元相同', async function() {
        let dir = await mkDir()
        let now = Date.now() + 1000 //兩次取樣共用同一個 timeNow(免跨整點使時間桶不同)
        let sample = async () => JSON.stringify({
            hr: await staLogs(7, 'hr', { fdLog: dir, timeNow: now, useCache: false }),
            day: await staLogs(7, 'day', { fdLog: dir, timeNow: now, useCache: false }),
            table: await staTable({ fdLog: dir, timeNow: now }),
        })
        let before = await sample()
        //前提: 三種統計皆確實讀入測資(輸出非空洞), 且下方確實改寫了至少一行
        let b = JSON.parse(before)
        let nNews = readNew(dir).length
        A.ok(nNews >= 4, `前提: 新行至少 4 筆, 實得 ${nNews}`)
        A.equal(total(b.hr.rs), nNews, '事件圖(hr)之總計數等於寫入筆數')
        A.equal(total(b.day.rs), nNews, '事件圖(day)之總計數等於寫入筆數')
        A.ok(JSON.stringify(b.table).includes('updateTargets-success'), '事件表(staTable)含寫入之事件')
        let nRewritten = 0
        //把每個新行改寫為舊鍵形狀: err→raw、加 value、加 rawRestore、刪 userId
        for (let f of fs.readdirSync(dir).filter((s) => s.endsWith('.log'))) {
            let fp = path.join(dir, f)
            let lines = fs.readFileSync(fp, 'utf8').split(/\r?\n/).filter((s) => s !== '').map((s) => {
                let o = JSON.parse(s)
                o.raw = 'ORIGINAL TEXT'
                o.rawRestore = 'ORIGINAL RESTORE'
                o.value = 'a@b.c'
                delete o.err
                delete o.userId
                nRewritten += 1
                return JSON.stringify(o)
            })
            fs.writeFileSync(fp, lines.join('\n') + '\n', 'utf8')
        }
        A.equal(nRewritten, nNews, '每個新行皆已改寫')
        let after = await sample()
        A.equal(after, before, '事件圖(hr、day)與事件表(staTable)之輸出皆與改寫前逐位元相同')
    })

    it('ST-004 logInterval 只收 hr、day: 未給與其他值皆為每小時一檔, 給了而無效者提示一次且不帶輸入值', async function() {
        for (let [v, isHr, isWarn] of [[undefined, true, false], [null, true, false], ['hr', true, false], ['day', false, false], ['leak-week', true, true], ['', true, true], [1, true, true]]) {
            let dir = path.join(fdRoot, `i${++seq}`)
            fs.mkdirSync(dir, { recursive: true })
            getOptReader.resetWarned()
            let warns = []
            let srLog = srLogInit({ logFd: dir, logInterval: v, debug: true, funLog: (...args) => warns.push(args) })
            srLog.info({ event: 'e-interval' })
            await srLog.clear()
            let fs1 = fs.readdirSync(dir).filter((f) => f.endsWith('.log'))
            A.equal(fs1.length, 1, `${String(v)}`)
            A.equal(/^\d{4}-\d{2}-\d{2}T\d{2}\.log$/.test(fs1[0]), isHr, `${String(v)}: ${fs1[0]}`)
            A.equal(/^\d{4}-\d{2}-\d{2}\.log$/.test(fs1[0]), !isHr, `${String(v)}: ${fs1[0]}`)
            A.deepEqual(warns.map((args) => args[0]), isWarn ? [`[w-web-perm] invalid opt.logInterval: must be one of 'hr', 'day', using default 'hr'`] : [], `${String(v)}`)
            A.ok(!JSON.stringify(warns).includes('leak-'))
        }
    })

    it('ST-005 未給 log 資料夾: 寫入與統計皆用工作目錄下之 logs, 統計得剛寫入之事件', async function() {
        let dir = path.join(fdRoot, `d${++seq}`)
        fs.mkdirSync(dir, { recursive: true })
        let cwd = process.cwd()
        let r = null
        try {
            process.chdir(dir)
            let srLog = srLogInit({})
            srLog.info({ event: 'e-default' })
            await srLog.clear()
            let sta = procSta({})
            r = {
                event: await sta.getStaEvent('id-admin', 1, 'hr'),
                table: await sta.getStaEventTable('id-admin'),
                coreEvent: (await staLogs(1, 'hr', {})).rs,
                coreTable: (await staTable({})).rs,
            }
        }
        finally {
            process.chdir(cwd)
        }
        A.deepEqual(fs.readdirSync(dir), ['logs'])
        A.equal(fs.readdirSync(path.join(dir, 'logs')).filter((f) => f.endsWith('.log')).length, 1)
        A.deepEqual([countBy(r.event), countBy(r.coreEvent)], [{ 'e-default': 1 }, { 'e-default': 1 }])
        A.deepEqual([r.table, r.coreTable].map((rs) => rs.map((v) => [v.event, v.last1Day])), [[['e-default', 1]], [['e-default', 1]]])
    })

})
