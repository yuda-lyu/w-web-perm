//統計(staEvent／staEventTable)之計數容器與 opt.timeNow 之範圍(規則帳本 R-KEY-01、R-STA-FUTURE-01)
//
//述語:
//  SK-1 日誌之 event 為任意字串(含 constructor、toString、__proto__、hasOwnProperty 等原型鍵名): 各自計數, 不致被當成既有資料而略過、累加成字串或改動內建物件;
//  SK-2 各桶之 count 為該桶全部事件之總數(保留字): event 恰為 count 者計入總數, 不覆寫總數, 不另列;
//  SK-3 event 為空字串或非字串者不計(同改前);
//  SK-4 主執行緒與 worker 兩條路徑、首次掃描與檔級快取沿用之結果相同;
//  SK-5 staEventTable 之 opt.timeNow 與 staEvent 同一範圍(1970～2100 之有限毫秒), 範圍外者視為未給而取現在時刻.
//跑法: npx mocha test/unit-staLogs-eventKeys.test.mjs --timeout 60000
import assert from 'assert/strict'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import ot from 'dayjs'
import { staLogs, staTable, clearCache } from '../server/staLogs/staLogsCore.mjs'
import { staLogs as staLogsWk, staTable as staTableWk } from '../server/staLogs/staLogsCore.callWorker.mjs'


const fdTmp = path.join(path.dirname(fileURLToPath(import.meta.url)), '_tmp', 'staLogs-eventKeys')

//各事件名與筆數(各不相同, 搬錯即不符; 用陣列對, 因物件字面值之 __proto__ 只設原型而不成為鍵)
const KEYS = [['count', 3], ['constructor', 4], ['__proto__', 5], ['toString', 6], ['hasOwnProperty', 7], ['length', 8], ['plain-success', 9]]
const TOTAL = 42


describe('unit-staLogs-eventKeys', function() {
    this.timeout(60000)

    let now = ot('2026-08-31T12:30:00').valueOf()
    let label = '2026-08-31T12'
    let fdKeys = path.join(fdTmp, 'keys')

    before(function() {
        fs.rmSync(fdTmp, { recursive: true, force: true })
        fs.mkdirSync(fdKeys, { recursive: true })
        let ls = []
        for (let [event, n] of KEYS) {
            for (let i = 0; i < n; i++) {
                ls.push(`{"time":${now - 60000},"event":${JSON.stringify(event)}}`)
            }
        }
        for (let ev of ['""', 'null', '5', '{"a":1}']) { //SK-3
            ls.push(`{"time":${now - 60000},"event":${ev}}`)
        }
        fs.writeFileSync(path.join(fdKeys, `${label}.log`), ls.join('\n') + '\n')
        clearCache()
    })

    after(function() {
        clearCache()
        fs.rmSync(fdTmp, { recursive: true, force: true })
        let fdParent = path.dirname(fdTmp)
        if (fs.existsSync(fdParent) && fs.readdirSync(fdParent).length === 0) {
            fs.rmdirSync(fdParent)
        }
    })

    let protoBefore = Object.getOwnPropertyNames(Object.prototype).join()
    let ctorBefore = Object.getOwnPropertyNames(Object).join()
    afterEach(function() {
        assert.equal(Object.getOwnPropertyNames(Object.prototype).join(), protoBefore, '不得改動 Object.prototype')
        assert.equal(Object.getOwnPropertyNames(Object).join(), ctorBefore, '不得改動 Object')
    })

    //checkSta: 只有一個桶有資料, 其內容恰為總數與各事件之筆數(count 不另列)
    let checkSta = (rs) => {
        let hit = rs.filter((r) => Object.keys(r.data).length > 1)
        assert.equal(hit.length, 1)
        assert.equal(hit[0].time, label)
        let want = KEYS.map(([k, n]) => (k === 'count' ? [k, TOTAL] : [k, n]))
        assert.deepEqual(Object.entries(hit[0].data).sort(), want.sort())
    }

    it('SK-001 staEvent: 主執行緒(首次掃描、檔級快取沿用)與 worker 之結果皆為各事件自己之筆數, count 為總數', async function() {
        let opt = { fdLog: fdKeys, timeNow: now }
        let r1 = await staLogs(1, 'hr', opt)
        assert.equal(r1.stat.nScanned, 1)
        checkSta(r1.rs)
        let r2 = await staLogs(1, 'hr', opt)
        assert.equal(r2.stat.nCached, 1, '第二次沿用檔級快取')
        checkSta(r2.rs)
        clearCache()
        checkSta((await staLogsWk(1, 'hr', opt)).rs)
    })

    it('SK-002 staEventTable: 主執行緒與 worker 皆每事件一列, 四窗為其筆數(event 為 count 者亦照列, 該表無總數欄)', async function() {
        for (let f of [staTable, staTableWk]) {
            let { rs, stat } = await f({ fdLog: fdKeys, timeNow: now })
            assert.deepEqual(stat.errors, [])
            let want = KEYS.map(([event, n]) => ({ event, last1Day: n, last8Hour: n, last4Hour: n, last1Hour: n })).sort((a, b) => b.last1Day - a.last1Day)
            assert.deepEqual(rs, want)
        }
    })

    it('SK-003 staEventTable 之 timeNow 為 NaN、±Infinity、負數、超過 2100 年、非數字 → 視為未給而取現在時刻; 範圍內者(含兩端)照用', async function() {
        let fd = path.join(fdTmp, 'now')
        fs.mkdirSync(fd, { recursive: true })
        let t = Date.now()
        fs.writeFileSync(path.join(fd, `${ot(t).format('YYYY-MM-DDTHH')}.log`), `{"time":${t},"event":"e-now"}\n`)
        let want = [{ event: 'e-now', last1Day: 1, last8Hour: 1, last4Hour: 1, last1Hour: 1 }]
        for (let v of [undefined, null, NaN, Infinity, -Infinity, -1, 4102444800001, 8.64e15, 1e300, String(now), new Date(now), {}]) {
            assert.deepEqual((await staTable({ fdLog: fd, timeNow: v })).rs, want, `timeNow ${String(v)}`)
        }
        for (let v of [0, now, 4102444800000]) {
            assert.deepEqual((await staTable({ fdLog: fd, timeNow: v })).rs, [], `timeNow ${v} 應照用(該時刻前一日內無紀錄)`)
        }
    })

})
