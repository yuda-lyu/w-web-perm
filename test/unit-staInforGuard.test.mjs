//後台統計之防護(server/procStaInfor.mjs、server/staLogs/; 規則帳本 R-STA-GUARD-01; spec/設計要點與取捨.md ADR-054)
//
//規格句:
//  SG-1 worker 逾時而未回者即終止並拒絕(固定訊息), 其後同參數之查詢重新執行; 正常結束者不留計時器
//  SG-2 時間單位於入快取鍵之前先正規化為 'day' 或 'hr': 非 'day' 者一律與 'hr' 為同一查詢
//  SG-3 掃描失敗之原因記 srLog warn(只有錯誤類別與代碼), 前端得到之固定鍵不變; 未給 srLog 者照常
//  SG-4 單檔讀取失敗之錯誤值不論為何物, 皆轉為文字記於該檔, 不使其餘檔案之掃描中斷
//
//輸入空間: worker {停滯, 正常} × 入口 {runWorker, staLogs, staTable}; timeInterval {'hr', 'day', 其他 8 種含 Symbol 與物件}; 失敗 × 函數 2 × srLog {有, 無, 無 warn};
//  錯誤值 {null, undefined, 無原型物件, 字串, Error} × 掃描 2. 刻意不測: 正式時限 10 分鐘之實際等待(以靜態案釘住其值)
//跑法: npx mocha test/unit-staInforGuard.test.mjs --timeout 60000
import assert from 'assert/strict'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import proc from '../server/procStaInfor.mjs'
import { runWorker, staLogs, staTable } from '../server/staLogs/staLogsCore.callWorker.mjs'
import { scanFiles, scanTableFiles, clearCache, staLogs as staLogsCore } from '../server/staLogs/staLogsCore.mjs'

const projRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const fpHang = path.join(projRoot, 'test', 'staLogs-golden', 'hangWorker.mjs')
const fdTmp = path.join(projRoot, 'test', '_tmp', 'unit-staInforGuard')
const TIMEOUT = 'staLogs worker timeout'

let nRes = (type) => process.getActiveResourcesInfo().filter((s) => s === type).length
let turn = () => new Promise((resolve) => setImmediate(resolve))


describe('unit-staInforGuard (後台統計之防護, R-STA-GUARD-01)', function() {
    this.timeout(20000)

    before(function() {
        fs.rmSync(fdTmp, { recursive: true, force: true })
        fs.mkdirSync(path.join(fdTmp, 'logs'), { recursive: true })
        fs.writeFileSync(path.join(fdTmp, 'logs', 'a.log'), `${JSON.stringify({ level: 30, time: Date.now() - 1000, event: 'evA' })}\n`)
        fs.writeFileSync(path.join(fdTmp, 'not-a-dir.log'), 'x')
    })

    after(function() {
        fs.rmSync(fdTmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
        let fdParent = path.join(projRoot, 'test', '_tmp')
        if (fs.existsSync(fdParent) && fs.readdirSync(fdParent).length === 0) {
            fs.rmdirSync(fdParent)
        }
    })

    it('STG-001 runWorker: worker 停滯者於時限後拒絕固定訊息並終止該 worker', async function() {
        await turn()
        let nPort0 = nRes('MessagePort')
        let pm = runWorker({ kind: 'scan', files: [], tStartMs: 0, fmt: 'YYYY-MM-DDTHH' }, fpHang, 300)
        await assert.rejects(pm, { message: TIMEOUT })
        //worker 終止後其通訊埠關閉(未終止者會使行程不結束)
        while (nRes('MessagePort') > nPort0) {
            await new Promise((resolve) => setTimeout(resolve, 20))
        }
    })

    it('STG-002 runWorker: 正常結束者不留計時器, 其結果不受時限影響', async function() {
        await turn()
        let n0 = nRes('Timeout')
        let r = await runWorker({ kind: 'table', files: [], nowMs: Date.now() })
        assert.deepEqual(r, { kp: {}, errors: [] })
        assert.ok(nRes('Timeout') <= n0, `前 ${n0} 後 ${nRes('Timeout')}`) //n0 可能含前一案尚未到期之計時器, 其間到期者只會使個數減少
    })

    it('STG-003 staLogs、staTable: 停滯之 worker 逾時後拒絕, 其後同參數之查詢重新執行而成功', async function() {
        clearCache()
        let fdLog = path.join(fdTmp, 'logs')
        let timeNow = Date.now()
        await assert.rejects(staLogs(7, 'hr', { fdLog, timeNow, wk: { fpWk: fpHang, timeoutMs: 300 } }), { message: TIMEOUT })
        let r = await staLogs(7, 'hr', { fdLog, timeNow })
        assert.equal(r.rs.reduce((n, v) => n + (v.data.evA || 0), 0), 1)
        await assert.rejects(staTable({ fdLog, timeNow, wk: { fpWk: fpHang, timeoutMs: 300 } }), { message: TIMEOUT })
        let t = await staTable({ fdLog, timeNow })
        assert.match(JSON.stringify(t), /"evA"/)
        //兩個入口所給之 worker 檔確實被採用(不存在者即拒絕), 上列之逾時才是出自停滯之 worker, 而非正式 worker 啟動較久
        clearCache()
        let wk = { fpWk: path.join(fdTmp, 'no-such-worker.mjs') }
        let isNoModule = (err) => /MODULE_NOT_FOUND$/.test(err.code)
        await assert.rejects(staLogs(7, 'hr', { fdLog, timeNow, wk }), isNoModule)
        await assert.rejects(staTable({ fdLog, timeNow, wk }), isNoModule)
    })

    it('STG-010 staLogs(經 worker): 天數與時間單位原樣交給掃描核心, 結果同主執行緒之直接執行', async function() {
        let opt = { fdLog: path.join(fdTmp, 'logs'), timeNow: Date.now() }
        let seen = []
        for (let [nDay, ti] of [[2, 'day'], [3, 'day'], [2, 'hr']]) {
            clearCache()
            let viaWorker = (await staLogs(nDay, ti, opt)).rs
            clearCache()
            assert.deepEqual(viaWorker, (await staLogsCore(nDay, ti, opt)).rs, `${nDay} ${ti}`)
            seen.push(viaWorker.length)
        }
        assert.equal(new Set(seen).size, 3, `前提: 三種參數之桶數不同, 實得 ${seen.join(', ')}`)
    })

    it('STG-004 正式時限為 10 分鐘, 且兩個入口(scan、table)皆經 runWorker', function() {
        let code = fs.readFileSync(path.join(projRoot, 'server', 'staLogs', 'staLogsCore.callWorker.mjs'), 'utf8')
        assert.match(code, /let WORKER_TIMEOUT_MS = 10 \* 60 \* 1000\n/)
        assert.match(code, /function runWorker\(param, fpWk = '', timeoutMs = WORKER_TIMEOUT_MS\)/)
        assert.equal(code.match(/new Worker\(/g).length, 1)
    })

    it('STG-005 時間單位: 非 day 者(含空字串、大寫、數字、物件、Symbol)與 hr 為同一查詢, day 為另一查詢', async function() {
        let psi = proc({ mock: true })
        let hr = await psi.getStaEvent('u', 7, 'hr')
        let day = await psi.getStaEvent('u', 7, 'day')
        assert.equal(hr.length, 48)
        assert.equal(day.length, 7)
        for (let v of ['', 'DAY', 'hour', 'x'.repeat(100), 1, null, {}, Symbol('day')]) {
            let r = await psi.getStaEvent('u', 7, v)
            assert.deepEqual(r, hr, String(typeof v))
        }
        assert.deepEqual(await psi.getStaEvent('u', 7), hr, '未給者為 hr')
    })

    it('STG-006 快取鍵之數目不隨呼叫端任意給之時間單位增加: 鍵與查詢皆取正規化後之值', function() {
        let code = fs.readFileSync(path.join(projRoot, 'server', 'procStaInfor.mjs'), 'utf8')
        assert.match(code, /let ti = normTimeInterval\(timeInterval\)/)
        assert.match(code, /let cacheKey = `\$\{nDay\}:\$\{ti\}`/)
        assert.match(code, /inputs: \[nDay, ti\]/)
        //兩處快取之設定: 30 秒, 自取得結果起算, 重取失敗不回舊值(失敗須讓前端得固定鍵)
        assert.equal(code.match(/ timeExpired: 30 \* 1000, timeFrom: 'end', useCacheWhenError: false \}\)/g).length, 2)
        assert.equal(code.match(/\.getProxy\(/g).length, 2)
    })

    for (let [fn, event, key] of [['getStaEvent', 'getStaEvent-scan-fail', 'cannotGetStaEvent'], ['getStaEventTable', 'getStaEventTable-scan-fail', 'cannotGetStaEventTable']]) {
        it(`STG-007 ${fn} 掃描失敗: 拒絕 ${key}(不變), 並記一筆 warn ${event}(只有類別與代碼); 未給 srLog 或其無 warn 者照常`, async function() {
            let fdLog = path.join(fdTmp, 'not-a-dir.log')
            let logs = []
            let srLog = { warn: (o) => logs.push(o) }
            let isKey = (err) => err === key
            await assert.rejects(proc({ fdLog, srLog })[fn]('u'), isKey)
            let mine = logs.filter((o) => o.event === event)
            assert.equal(mine.length, 1)
            assert.deepEqual(Object.keys(mine[0]).sort(), ['err', 'event'])
            assert.match(mine[0].err, /^\(Error( [A-Z0-9_]+)?\)$/) //該次失敗之錯誤為 Error; 未把錯誤交給摘要函數者會是別的類別
            for (let s of [null, {}, { warn: 1 }]) {
                await assert.rejects(proc({ fdLog, srLog: s })[fn]('u'), isKey)
            }
        })
    }

    for (let [label, err, want] of [['null', null, ''], ['undefined', undefined, ''], ['無原型物件', Object.create(null), '{}'], ['字串', 'abc', 'abc'], ['Error', new Error('abc'), 'abc']]) {
        it(`STG-008 單檔讀取時拋出 ${label}: 該檔記為失敗(文字 ${JSON.stringify(want)}), 其餘檔案照常掃描`, async function() {
            let bad = { name: 'bad.log' }
            Object.defineProperty(bad, 'path', {
                get() {
                    throw err
                },
            })
            let good = { name: 'a.log', path: path.join(fdTmp, 'logs', 'a.log') }
            let rs = await scanFiles([bad, good], 0, 'YYYY-MM-DDTHH')
            assert.deepEqual(rs[0], { name: 'bad.log', ok: false, err: want })
            assert.equal(rs[1].ok, true)
            let t = await scanTableFiles([bad, good], Date.now())
            assert.deepEqual(t.errors, [{ name: 'bad.log', err: want }])
            assert.equal(t.kp.evA.last1Day, 1)
        })
    }

    it('STG-009 worker 端回報錯誤亦經同一轉文字函數', function() {
        let code = fs.readFileSync(path.join(projRoot, 'server', 'staLogs', 'staLogsCore.shellWorker.mjs'), 'utf8')
        assert.match(code, /payload: getErrorMessage\(err\),/)
        assert.ok(!/\.message\b/.test(code), '不自行讀取錯誤之 message')
    })

})
