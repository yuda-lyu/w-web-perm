//golden fixture / expected 產生器 (perm; 與 fixture 同目錄留存, 使 expected.json 之真理來源可重產)
//  node test/staLogs-golden/gen-expected.mjs fixture
//      → 產 test/staLogs-golden/logs/*.log (確定性, seeded PRNG; 173 檔)
//  node --import ./test/staLogs-golden/fakeDate.mjs test/staLogs-golden/gen-expected.mjs expected
//      → 以「改造前實作」(./legacy/staEvent.mjs, ./legacy/staEventTable.mjs, 即 ADR-021 之前之原碼) 於假時鐘產 expected.json
//FIXED now = 1788150896789 = 2026-08-31 12:34:56.789 (+08:00); tStart(7d) = 2026-08-24 12:34:56.789
//擴充 fixture 時: 改本檔 → 依序重跑 fixture 與 expected → 跑 test/unit-staEvent-golden.test.mjs; expected 永遠由 legacy 產出, 不得手改。
//  唯一加工: staEvent hr / day 於產出時剔除「晚於現在所屬桶」之未來時間桶 (dropFuture; R-STA-FUTURE-01, ADR-048, Gitea #57); table 以撥快 1 小時之假時鐘跑 legacy, 使各窗為剛好 N 小時 (genTable). legacy 檔本身不動.
import './setTz.mjs'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import ot from 'dayjs'

let mode = process.argv[2] || 'fixture'
let fdRoot = path.dirname(fileURLToPath(import.meta.url)) //產物落在本目錄 (fixture 資產, 非使用者工作路徑輸出)
let fdLog = path.join(fdRoot, 'logs')

let FIXED = 1788150896789
let T_START = FIXED - 7 * 86400000

function prng(seed) {
    let a = seed >>> 0
    return function() {
        a = (a + 0x6D2B79F5) >>> 0
        let t = a
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}
let rnd = prng(20260901)
let pick = (arr) => arr[Math.floor(rnd() * arr.length)]

let events = ['verifyConn', 'updateTargets-success', 'checkUser-error', 'api/getPerm-success', 'getWebInfor-success', 'api/syncAndReplaceTabs-success', 'kpfun-getUsersList']

function line(timeMs, ev) {
    return JSON.stringify({ level: 30, time: timeMs, pid: 123, hostname: 'h', event: ev })
}

function genFixture() {
    fs.rmSync(fdLog, { recursive: true, force: true })
    fs.mkdirSync(fdLog, { recursive: true })

    let tOut = ot(FIXED).subtract(7, 'day').startOf('hour').subtract(2, 'hour') //窗外 2 檔
    let tEnd = ot(FIXED).startOf('hour')
    let nFiles = 0
    let nLines = 0
    for (let t = tOut; !t.isAfter(tEnd); t = t.add(1, 'hour')) {
        let name = t.format('YYYY-MM-DDTHH') + '.log'
        let lines = []
        let n = 8 + Math.floor(rnd() * 13)
        let times = []
        for (let i = 0; i < n; i++) {
            times.push(t.valueOf() + Math.floor(rnd() * 3600000))
        }
        times.sort((a, b) => a - b)
        for (let tm of times) {
            //10% 無 event 之行 (不計入)
            if (rnd() < 0.1) {
                lines.push(JSON.stringify({ level: 30, time: tm, pid: 123, hostname: 'h', msg: 'no event' }))
            }
            else {
                lines.push(line(tm, pick(events)))
            }
        }

        //邊界檔: 恰等 tStart (不計) / +1 ms (計) / -1 ms (不計)
        if (t.format('YYYY-MM-DDTHH') === ot(T_START).format('YYYY-MM-DDTHH')) {
            lines.push(line(T_START, 'boundary-eq'))
            lines.push(line(T_START + 1, 'boundary-plus1'))
            lines.push(line(T_START - 1, 'boundary-minus1'))
        }

        //邊界檔之下一檔: 前置 3 行緩衝外溢 (time 屬前一小時)
        if (t.format('YYYY-MM-DDTHH') === ot(T_START).add(1, 'hour').format('YYYY-MM-DDTHH')) {
            let tPrevEnd = t.valueOf() - 1
            lines.unshift(line(tPrevEnd - 400, 'spill-a'), line(tPrevEnd - 200, 'spill-b'), line(tPrevEnd, 'spill-c'))
        }

        //某封閉檔: 垃圾行 / ISO 字串 time / time 為垃圾
        if (name === '2026-08-26T05.log') {
            lines.push('{"level":30,"time":1787')
            lines.push('')
            lines.push('plain text line')
            lines.push(JSON.stringify({ level: 30, time: ot(t.valueOf() + 600000).format(), event: 'iso-string-time' }))
            lines.push(JSON.stringify({ level: 30, time: 'garbage', event: 'garbage-time' }))
        }

        //近 25 小時之檔: 加入距 now 恰 1h/4h/8h/24h 前後 1 秒之行 (staEventTable 窗邊界)
        for (let h of [1, 4, 8, 24]) {
            let tb = FIXED - h * 3600000
            for (let d of [-1000, 0, 1000]) {
                let tm = tb + d
                if (tm >= t.valueOf() && tm < t.valueOf() + 3600000) {
                    lines.push(line(tm, `win-${h}h`))
                }
            }
        }

        //當前小時檔: 加一行未來時間 (時鐘偏移): legacy staEvent 聯集多一桶 (現行輸出不含晚於現在所屬桶者, 見 dropFuture; future-30m 於 day 仍屬現在所屬日桶而計入); staEventTable 未來 30 分鐘 dh 取整為 0 仍計入 (原語意)
        if (t.valueOf() === tEnd.valueOf()) {
            lines.push(line(FIXED + 30 * 60000, 'future-30m'))
            lines.push(line(ot(FIXED).add(1, 'day').startOf('hour').add(1, 'hour').valueOf(), 'future-1d'))
        }

        fs.writeFileSync(path.join(fdLog, name), lines.join('\n') + '\n')
        nFiles++
        nLines += lines.length
    }

    //day 粒度檔名
    if (true) {
        let tDay = ot('2026-08-30T00:00:00')
        let lines = []
        for (let i = 0; i < 12; i++) {
            lines.push(line(tDay.valueOf() + Math.floor(rnd() * 86400000), pick(events)))
        }
        fs.writeFileSync(path.join(fdLog, '2026-08-30.log'), lines.join('\n') + '\n')
        nFiles++
        nLines += lines.length
    }

    //非 ISO 檔名 (fail-open 保留)
    if (true) {
        let lines = [
            line(ot('2026-08-29T08:15:00').valueOf(), 'notes-event'),
            'this is not json',
            '',
            line(ot('2026-08-31T11:16:00').valueOf(), 'notes-event'),
        ]
        fs.writeFileSync(path.join(fdLog, 'notes.txt.log'), lines.join('\n') + '\n')
        nFiles++
        nLines += lines.length
    }

    console.log('fixture done', { fdLog, nFiles, nLines })
}

//R-STA-FUTURE-01 (ADR-048, Gitea #57): staEvent 之輸出以「現在所屬桶」為上界, 晚於它之未來時間桶不輸出; 改造前實作 (legacy) 無此上界,
//  故 legacy 輸出須先剔除標籤晚於「假時鐘現在」所屬桶之列, 其餘一律原樣 (不手改任何值). 上界標籤由假時鐘之 ot(FIXED) 取, 與被測碼之判定獨立 (被測碼取 kpTime 最末桶)
//  被剔除之列印出供審閱 (本 fixture 之 future-30m 於 hr 屬 13 時桶、future-1d 屬 09-01 桶)
function dropFuture(rs, fmt) {
    let labelNow = ot(FIXED).format(fmt)
    let kept = rs.filter((v) => !(v.time > labelNow))
    for (let v of rs) {
        if (v.time > labelNow) {
            console.log('dropFuture', fmt, JSON.stringify(v))
        }
    }
    return kept
}

//近 N 小時之窗為往前推剛好 N 小時(spec 流程_統計資訊事件展示.md〈事件統計表之計算〉); 改造前實作 (legacy) 以「取整後之經過小時數 <= N」判定, 每窗多算一小時.
//  取整後 <= N 等同經過時間 < N+1 小時, 故把假時鐘撥快恰 1 小時再跑 legacy, 即得「經過時間 < N 小時」之計數(legacy 檔不動、不手改任何值, 與被測碼之判定獨立).
//  僅「晚於現在 1～2 小時」之列兩者不同(撥快後計入, 被測碼不計), 本 fixture 沒有該種列.
async function genTable(staEventTable) {
    globalThis.fakeDateShiftMs = 3600000
    try {
        return await staEventTable({ fdLog })
    }
    finally {
        globalThis.fakeDateShiftMs = 0
    }
}

async function genExpected() {
    if (Date.now() !== FIXED) {
        throw new Error('expected 須於假時鐘下產出: node --import ./test/staLogs-golden/fakeDate.mjs test/staLogs-golden/gen-expected.mjs expected')
    }
    let staEvent = (await import('./legacy/staEvent.mjs')).default
    let staEventTable = (await import('./legacy/staEventTable.mjs')).default
    console.log('now(fake)', Date.now(), ot().format())
    let hr = dropFuture(await staEvent(7, 'hr', { fdLog }), 'YYYY-MM-DDTHH')
    let day = dropFuture(await staEvent(7, 'day', { fdLog }), 'YYYY-MM-DD')
    let table = await genTable(staEventTable)
    let fp = path.join(fdRoot, 'expected.json')
    fs.writeFileSync(fp, JSON.stringify({ hr, day, table }, null, 2))
    console.log('expected done', fp, { hr: hr.length, day: day.length, table: table.length })
}

if (mode === 'fixture') {
    genFixture()
}
else if (mode === 'expected') {
    await genExpected()
}
else {
    throw new Error(`invalid mode[${mode}], use fixture | expected`)
}
