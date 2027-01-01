//staLogsCore (staEvent / staEventTable) golden / 快取 / 併發 / 失敗路徑 單元測試 (鏡像 w-web-sso test/unit-staLogs-golden.test.mjs)
//  fixture: test/staLogs-golden/logs/ (由 test/staLogs-golden/gen-expected.mjs fixture 確定性產生, 173 檔)
//  expected: test/staLogs-golden/expected.json —— 以「改造前」實作 (test/staLogs-golden/legacy/staEvent.mjs / staEventTable.mjs, 原碼留存) 在假時鐘
//            FIXED=1788150896789 (2026-08-31 12:34:56.789 +08:00) 下產出, 為本測試之真理來源
//            (唯一加工: staEvent hr / day 剔除晚於現在所屬桶之未來時間桶, 見 gen-expected.mjs dropFuture 與 GOLD-001; 規則另由 test/unit-staLogs-futureBucket.test.mjs 守護)
//  重產方式: node test/staLogs-golden/gen-expected.mjs fixture; node --import ./test/staLogs-golden/fakeDate.mjs test/staLogs-golden/gen-expected.mjs expected
import './staLogs-golden/setTz.mjs'
import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import ot from 'dayjs'
import staEvent from '../server/staLogs/staEvent.mjs'
import staEventTable from '../server/staLogs/staEventTable.mjs'
import staEventWk from '../server/staLogs/staEvent.callWorker.mjs'
import staEventTableWk from '../server/staLogs/staEventTable.callWorker.mjs'
import { staLogs, scanFiles, genPlan, clearCache, getCacheSize } from '../server/staLogs/staLogsCore.mjs'
import { runWorker, staLogs as staLogsWk } from '../server/staLogs/staLogsCore.callWorker.mjs'
import srLogInit from '../server/srLog.mjs'


let __dirname = path.dirname(fileURLToPath(import.meta.url))
let fdGolden = path.resolve(__dirname, 'staLogs-golden')
let fdLog = path.join(fdGolden, 'logs')
//暫存落點用 test/_tmp/ 而非專案 ./tmp/：後者為 AI 代理暫存區, 隨時可能被整個清除
let fdTmpRoot = path.resolve(__dirname, '_tmp')
let fdCopy = path.join(fdTmpRoot, 'golden-copy')
let fdTmp = path.join(fdTmpRoot, 'golden-tmp')

let FIXED = 1788150896789

let expected = JSON.parse(fs.readFileSync(path.join(fdGolden, 'expected.json'), 'utf8'))

function sumKey(rs, key) {
    return rs.reduce((a, r) => a + (r.data[key] || 0), 0)
}

function copyDir(src, dst) {
    fs.rmSync(dst, { recursive: true, force: true })
    fs.mkdirSync(dst, { recursive: true })
    for (let fn of fs.readdirSync(src)) {
        fs.copyFileSync(path.join(src, fn), path.join(dst, fn))
    }
}

function makeSpy() {
    let calls = []
    let fn = async (files, tStartMs, fmt) => {
        calls.push(files.map((f) => f.name))
        return scanFiles(files, tStartMs, fmt)
    }
    return { calls, fn }
}


describe('unit-staEvent-golden', function() {
    this.timeout(300000)

    before(function() {
        assert.strict.equal(new Date().getTimezoneOffset(), -480, '本測試需於 Asia/Taipei 時區執行 (setTz.mjs 已設 TZ)')
        clearCache()
    })

    after(function() {
        fs.rmSync(fdCopy, { recursive: true, force: true })
        fs.rmSync(fdTmp, { recursive: true, force: true })
        //測完不留臨時資料夾: _tmp 已空才移除 (其他測試檔可能仍在用, 故不強制遞迴刪)
        try { if (fs.readdirSync(fdTmpRoot).length === 0) { fs.rmdirSync(fdTmpRoot) } } catch (e) {}
        clearCache()
    })


    //GOLD-001: staEvent hr / day 與舊實作 expected 深比較 (含邊界檔、外溢行、ISO 字串 time、垃圾 time、未來時間桶、day 檔、非 ISO 檔名)
    //  expected 與舊實作輸出之唯一差異: 晚於現在所屬桶之未來時間桶不輸出 (R-STA-FUTURE-01, ADR-048; 由 gen-expected.mjs 之 dropFuture 於產出時剔除): hr 2 列 (2026-08-31T13 future-30m、2026-09-01T13 future-1d)、day 1 列 (2026-09-01 future-1d)
    it('GOLD-001-staEvent-hr-day-deep-equal-legacy-expected', async function() {
        clearCache()
        let hr = await staEvent(7, 'hr', { fdLog, timeNow: FIXED })
        let day = await staEvent(7, 'day', { fdLog, timeNow: FIXED })
        assert.deepStrictEqual(hr, expected.hr)
        assert.deepStrictEqual(day, expected.day)
        assert.strict.equal(sumKey(hr, 'boundary-plus1'), 1)
        assert.strict.equal(sumKey(hr, 'boundary-eq'), 0)
        assert.strict.equal(sumKey(hr, 'iso-string-time'), 1)
        assert.strict.equal(sumKey(hr, 'garbage-time'), 0)
        //FB-1: 未來時間桶不輸出; future-30m (現在 +30 分, 13:04) 於 hr 屬 13 時桶 → 0, 於 day 仍屬現在所屬日桶 → 1; future-1d (隔日 13:00) 於 hr / day 皆為未來桶 → 0
        assert.strict.equal(sumKey(hr, 'future-30m'), 0)
        assert.strict.equal(sumKey(day, 'future-30m'), 1)
        assert.strict.equal(sumKey(hr, 'future-1d'), 0)
        assert.strict.equal(sumKey(day, 'future-1d'), 0)
        //FB-4: 最末列為現在所屬桶
        assert.strict.equal(hr[hr.length - 1].time, '2026-08-31T12')
        assert.strict.equal(day[day.length - 1].time, '2026-08-31')
    })


    //GOLD-002: staEventTable 與 expected 深比較 (各窗為剛好 N 小時, 見 gen-expected.mjs 之 genTable; 窗邊界前後 1 秒與恰滿者三列只計未滿者 1 列; 未來 30 分鐘 dh 取整為 0 仍計入之原語意)
    it('GOLD-002-staEventTable-deep-equal-legacy-expected', async function() {
        let table = await staEventTable({ fdLog, timeNow: FIXED })
        assert.deepStrictEqual(table, expected.table)
        let w24 = table.find((r) => r.event === 'win-24h')
        assert.deepStrictEqual(w24, { event: 'win-24h', last1Day: 1, last8Hour: 0, last4Hour: 0, last1Hour: 0 })
        let w1 = table.find((r) => r.event === 'win-1h')
        assert.deepStrictEqual(w1, { event: 'win-1h', last1Day: 3, last8Hour: 3, last4Hour: 3, last1Hour: 1 })
        let f30 = table.find((r) => r.event === 'future-30m')
        assert.deepStrictEqual(f30, { event: 'future-30m', last1Day: 1, last8Hour: 1, last4Hour: 1, last1Hour: 1 })
    })


    //GOLD-003: staEvent 無 time 之行不計入 (刻意差異); staEventTable 無 time 視為 now 計入 (原語意維持)
    it('GOLD-003-line-without-time', async function() {
        fs.rmSync(fdTmp, { recursive: true, force: true })
        fs.mkdirSync(fdTmp, { recursive: true })
        let t = ot(FIXED).subtract(3, 'hour')
        let lines = [
            JSON.stringify({ level: 30, event: 'no-time' }),
            JSON.stringify({ level: 30, time: t.valueOf(), event: 'has-time' }),
        ]
        fs.writeFileSync(path.join(fdTmp, ot(FIXED).format('YYYY-MM-DDTHH') + '.log'), lines.join('\n') + '\n')
        let rs = await staEvent(7, 'hr', { fdLog: fdTmp, timeNow: FIXED })
        assert.strict.equal(sumKey(rs, 'no-time'), 0)
        assert.strict.equal(sumKey(rs, 'has-time'), 1)
        let table = await staEventTable({ fdLog: fdTmp, timeNow: FIXED })
        let nt = table.find((r) => r.event === 'no-time')
        assert.deepStrictEqual(nt, { event: 'no-time', last1Day: 1, last8Hour: 1, last4Hour: 1, last1Hour: 1 })
    })


    //GOLD-004: timeInterval 非法值一律視同 'hr'
    it('GOLD-004-invalid-timeInterval-treated-as-hr', async function() {
        let plan = genPlan(7, 'xx', { fdLog, timeNow: FIXED })
        assert.strict.equal(plan.fmt, 'YYYY-MM-DDTHH')
        assert.strict.equal(plan.unit, 'hour')
        let rs = await staEvent(7, 'xx', { fdLog, timeNow: FIXED })
        assert.deepStrictEqual(rs, expected.hr)
    })


    //GOLD-010: 第二次 (同 now, 檔案未變) 只重掃邊界檔; hr/day 快取分開
    it('GOLD-010-second-call-rescans-only-boundary-file', async function() {
        clearCache()
        let spy = makeSpy()
        let opt = { fdLog, timeNow: FIXED, scanFiles: spy.fn }
        let r1 = await staLogs(7, 'hr', opt)
        let r2 = await staLogs(7, 'hr', opt)
        assert.strict.equal(spy.calls[0].length, r1.stat.nFiles)
        assert.strict.equal(r1.stat.nFiles, 171)
        assert.deepStrictEqual(spy.calls[1], ['2026-08-24T12.log'])
        assert.deepStrictEqual(r2.rs, expected.hr)
        let d = await staEvent(7, 'day', opt)
        assert.deepStrictEqual(d, expected.day)
        assert.strict.equal(getCacheSize(fdLog, 'hr'), 171)
        assert.strict.equal(getCacheSize(fdLog, 'day'), 173)
    })


    //GOLD-011: 封閉檔被補寫 → 重掃; 窗前進 → 只重掃新邊界檔且快取路徑 = 無快取全掃; 刪檔 → 淘汰
    it('GOLD-011-modified-window-advance-deleted', async function() {
        copyDir(fdLog, fdCopy)
        clearCache()
        let spy = makeSpy()
        let opt = { fdLog: fdCopy, timeNow: FIXED, scanFiles: spy.fn }
        let r1 = await staLogs(7, 'hr', opt)
        fs.appendFileSync(path.join(fdCopy, '2026-08-27T03.log'), JSON.stringify({ level: 30, time: ot('2026-08-27T03:30:00').valueOf(), event: 'appended' }) + '\n')
        let r2 = await staLogs(7, 'hr', opt)
        assert.ok(spy.calls[1].includes('2026-08-27T03.log'))
        assert.strict.equal(sumKey(r2.rs, 'appended'), 1)
        assert.strict.equal(sumKey(r2.rs, 'count'), sumKey(r1.rs, 'count') + 1)

        let now2 = FIXED + 2 * 3600000
        let rCached = await staLogs(7, 'hr', { fdLog: fdCopy, timeNow: now2, scanFiles: spy.fn })
        let rFresh = await staLogs(7, 'hr', { fdLog: fdCopy, timeNow: now2, useCache: false })
        assert.deepStrictEqual(spy.calls[2], ['2026-08-24T14.log'])
        assert.deepStrictEqual(rCached.rs, rFresh.rs)

        let n1 = getCacheSize(fdCopy, 'hr')
        fs.rmSync(path.join(fdCopy, '2026-08-25T00.log'))
        let r3 = await staLogs(7, 'hr', { fdLog: fdCopy, timeNow: now2 })
        let r3f = await staLogs(7, 'hr', { fdLog: fdCopy, timeNow: now2, useCache: false })
        assert.strict.equal(getCacheSize(fdCopy, 'hr'), n1 - 1)
        assert.deepStrictEqual(r3.rs, r3f.rs)
    })


    //GOLD-012: 併發共用同一 promise, 只掃一趟
    it('GOLD-012-concurrent-calls-single-flight', async function() {
        clearCache()
        let spy = makeSpy()
        let opt = { fdLog, timeNow: FIXED, scanFiles: spy.fn }
        let p1 = staLogs(7, 'hr', opt)
        let p2 = staLogs(7, 'hr', opt)
        assert.strict.equal(p1, p2)
        await Promise.all([p1, p2])
        assert.strict.equal(spy.calls.length, 1)
    })


    //GOLD-020: 子資料夾略過; 單檔錯誤略過不整體失敗、srLog.warn、不入快取
    it('GOLD-020-subfolder-and-single-file-error', async function() {
        copyDir(fdLog, fdCopy)
        fs.mkdirSync(path.join(fdCopy, 'sub'))
        fs.writeFileSync(path.join(fdCopy, 'sub', '2026-08-28T01.log'), JSON.stringify({ level: 30, time: ot('2026-08-28T01:10:00').valueOf(), event: 'in-sub' }) + '\n')
        clearCache()
        let rs = await staEvent(7, 'hr', { fdLog: fdCopy, timeNow: FIXED })
        assert.deepStrictEqual(rs, expected.hr)
        let table = await staEventTable({ fdLog: fdCopy, timeNow: FIXED })
        assert.deepStrictEqual(table, expected.table)

        let warns = []
        let srLog = { warn: (o) => warns.push(o) }
        let badName = '2026-08-25T00.log'
        let scanFilesBad = async (files, tStartMs, fmt) => {
            let fs2 = files.map((f) => (f.name === badName ? { ...f, path: path.join(fdCopy, 'not-exist.log') } : f))
            return scanFiles(fs2, tStartMs, fmt)
        }
        clearCache()
        let r = await staLogs(7, 'hr', { fdLog: fdCopy, timeNow: FIXED, scanFiles: scanFilesBad, srLog })
        assert.strict.equal(r.stat.errors.length, 1)
        assert.strict.equal(warns[0].key, 'staLogsFileSkipped')
        assert.strict.equal(r.rs.length, expected.hr.length)
        assert.strict.equal(getCacheSize(fdCopy, 'hr'), 170)
    })


    //WORKER-001: worker 版 (procStaInfor 實際使用路徑) 輸出等於 expected
    it('WORKER-001-callWorker-outputs-deep-equal-expected', async function() {
        clearCache()
        let [hr, table] = await Promise.all([
            staEventWk(7, 'hr', { fdLog, timeNow: FIXED }),
            staEventTableWk({ fdLog, timeNow: FIXED }),
        ])
        assert.deepStrictEqual(hr, expected.hr)
        assert.deepStrictEqual(table, expected.table)
        let hr2 = await staEventWk(7, 'hr', { fdLog, timeNow: FIXED })
        assert.deepStrictEqual(hr2, expected.hr)
    })


    //SRLOG-001: logNumKeep opt-in
    it('SRLOG-001-logNumKeep-opt-in', async function() {
        fs.rmSync(fdTmp, { recursive: true, force: true })
        fs.mkdirSync(fdTmp, { recursive: true })
        assert.throws(() => srLogInit({ logFd: fdTmp, logInterval: 'hr', logNumKeep: 'abc' }), /logNumKeep/)
        for (let fn of ['2000-01-01T00.log', '2000-01-01T01.log', '2000-01-01T02.log', '2000-01-01T03.log']) {
            fs.writeFileSync(path.join(fdTmp, fn), '')
        }
        let srLog = srLogInit({ logFd: fdTmp, logInterval: 'hr', logNumKeep: 2 })
        srLog.cleanLogs()
        let left = fs.readdirSync(fdTmp).filter((fn) => fn.startsWith('2000-01-01T'))
        assert.deepStrictEqual(left.sort(), ['2000-01-01T02.log', '2000-01-01T03.log'])
        await srLog.clear()
        let srLog2 = srLogInit({ logFd: fdTmp, logInterval: 'hr' })
        await srLog2.clear()
    })


    //GOLD-030: 檔級快取跨 timeLength: 先以較小 timeLength 查詢 (窄窗, 檔內有行被窗過濾), 再以較大 timeLength 查詢, 結果須與清快取後直接查詢全等
    //  述語對應 ADR-021 修正紀錄 P1: 沿用須同時滿足「彙總完整 (minTimeMs > scanTStartMs)」與「整檔在新窗內」
    it('GOLD-030-cache-not-reused-when-timeLength-widens', async function() {
        fs.rmSync(fdTmp, { recursive: true, force: true })
        fs.mkdirSync(fdTmp, { recursive: true })
        //同一檔 (非 ISO 檔名, 不被檔名層窗過濾) 內含 20 天前 5 筆 oldEvent 與 2 天前 3 筆 newEvent
        let lines = []
        for (let i = 0; i < 5; i++) {
            lines.push(JSON.stringify({ level: 30, time: ot(FIXED).subtract(20, 'day').valueOf() + i * 1000, event: 'oldEvent' }))
        }
        for (let i = 0; i < 3; i++) {
            lines.push(JSON.stringify({ level: 30, time: ot(FIXED).subtract(2, 'day').valueOf() + i * 1000, event: 'newEvent' }))
        }
        fs.writeFileSync(path.join(fdTmp, 'mixed.log'), lines.join('\n') + '\n')
        clearCache()
        let r7 = await staLogs(7, 'hr', { fdLog: fdTmp, timeNow: FIXED })
        assert.strict.equal(sumKey(r7.rs, 'oldEvent'), 0)
        assert.strict.equal(sumKey(r7.rs, 'newEvent'), 3)
        assert.strict.equal(r7.stat.nScanned, 1)
        //窗變寬: 該檔 minTimeMs (20 天前) > 30 天窗起點, 但掃描時曾被 7 天窗過濾 → 不得沿用, 須重掃
        let r30 = await staLogs(30, 'hr', { fdLog: fdTmp, timeNow: FIXED })
        let r30f = await staLogs(30, 'hr', { fdLog: fdTmp, timeNow: FIXED, useCache: false })
        assert.strict.equal(r30.stat.nScanned, 1, '窗變寬時不得沿用窄窗彙總')
        assert.strict.equal(sumKey(r30.rs, 'oldEvent'), 5)
        assert.strict.equal(sumKey(r30.rs, 'newEvent'), 3)
        assert.deepStrictEqual(r30.rs, r30f.rs)
        //窗變寬後彙總完整 → 同窗可沿用; 再變窄時該檔含窗外行 (整檔不在新窗內) → 仍須重掃, 結果與首次窄窗查詢全等
        let r30b = await staLogs(30, 'hr', { fdLog: fdTmp, timeNow: FIXED })
        assert.strict.equal(r30b.stat.nCached, 1)
        assert.deepStrictEqual(r30b.rs, r30f.rs)
        let r7b = await staLogs(7, 'hr', { fdLog: fdTmp, timeNow: FIXED })
        assert.strict.equal(r7b.stat.nScanned, 1, '窗變窄且檔含窗外行時不得沿用寬窗彙總')
        assert.deepStrictEqual(r7b.rs, r7.rs)
    })


    //WORKER-002: worker 未回傳訊息即退出 → promise 須 reject (非 pending), 且同 key 之後續呼叫可正常重試
    //  述語對應 ADR-021 修正紀錄 P2
    it('WORKER-002-worker-exit-without-message-rejects-and-retry-ok', async function() {
        let fpExit = path.join(fdGolden, 'exitWorker.mjs')
        let settled = false
        let pm = runWorker({ kind: 'scan', files: [], tStartMs: 0, fmt: 'YYYY-MM-DDTHH' }, fpExit)
            .then(() => {
                settled = 'resolved'
            }, (err) => {
                settled = String(err.message)
            })
        await Promise.race([pm, new Promise((resolve) => setTimeout(resolve, 3000))])
        assert.ok(settled && settled !== 'resolved', `worker exit 後 promise 須 reject, 實際: ${settled}`)
        assert.match(settled, /exited without result, code=0/)
        //single-flight 釋放: 同參數呼叫改走正常 worker 可正常取得結果
        clearCache()
        let scanFilesExit = () => runWorker({ kind: 'scan', files: [], tStartMs: 0, fmt: 'YYYY-MM-DDTHH' }, fpExit)
        let bad = await staLogs(7, 'hr', { fdLog, timeNow: FIXED, scanFiles: scanFilesExit }).then(() => 'resolved', (err) => String(err.message))
        assert.match(bad, /exited without result/)
        let ok = await staLogsWk(7, 'hr', { fdLog, timeNow: FIXED })
        assert.deepStrictEqual(ok.rs, expected.hr, '同 key 於 reject 後重試須正常')
    })

})
