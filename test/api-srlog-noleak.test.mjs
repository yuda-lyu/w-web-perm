//api-srlog-noleak.test.mjs — perm 後端寫入 srLog 之內容(跨套件規格〈診斷輸出與遮罩〉D6; 規則帳本 R-LOG-01、ADR-053; pl207)
//
//與 w-web-sso 同名同規則之測試(test/api-srlog-noleak.test.mjs): 以含時間戳之唯一合成值打真後端, 待 w-syslog 落檔後讀本次後端之 srLog 檔, 斷言合成值不出現、可原文者原文落檔.
//寫法差異(原因): sso 之同名測試打專案共用之開發後端(startServersOnce、settings.json 之 logFd), 本套件之後端依賴 LMDB 資料夾, 且需注入「資料庫錯誤原文含欄位值與連線字串」之故障,
//  故改由子行程(test/tools/srLogChild.mjs; 真 WWebPerm／w-serv-orm／w-serv-webdata／srLog 落檔)起獨立後端: 資料庫與 log 皆在 test/_tmp/api-srlog-noleak/, 不寫專案之 ./logs 與開發資料庫.
//對象(server/WWebPerm.mjs, 經真 HTTP 觸發):
//  - 資料通道 verifyConn: referer 只記 origin + pathname、origin 只記 origin、ip 取 x-forwarded-for 第 1 個(原文, 單行化並限長 256)
//  - HTTP 路由 /syncAndReplaceTabs 之 keyTable(請求參數, 於驗證 keyTable 白名單時記): 換行與雙向覆寫字元換成空白或 ?, 限長 256 並接 ...
//  - HTTP 路由 /api/getPerm 之重複 token 參數(?token=a&token=b, Hapi 給陣列): 陣列不入 srLog
//  - 資料庫錯誤(訊息回顯連線字串、裸密碼與資料值): verifyConn-error 之 msg、api/getPerm-error／updateTargets-error／updateTabItems-readBack-error 之 err 皆為 getDiagBriefErr 摘要, 無原文
//  - 已知使用者之事件: userId 原文(統計與稽核依此), 事件名與時間欄位齊全(後台統計只依 event 與 time)
//跑法(需測試鎖): node <主控根>/tools/quiet-run.mjs --lock --name pl207 -- npx mocha test/api-srlog-noleak.test.mjs --timeout 120000
import fs from 'fs'
import path from 'path'
import assert from 'assert'
import { spawn, execSync } from 'child_process'
import { fileURLToPath } from 'url'
import obj2u8arr from 'wsemi/src/obj2u8arr.mjs'
import u8arr2obj from 'wsemi/src/u8arr2obj.mjs'

const A = assert.strict
const projRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const fdTmp = path.join(projRoot, 'test', '_tmp', 'api-srlog-noleak')
const fdDb = path.join(fdTmp, 'db')
const fdLog = path.join(fdTmp, 'logs')
const fdFault = path.join(fdTmp, 'fault')
const PORT = 8563 //專屬本檔(≥8000, 不隨機; 登記於 test/tools/e2ePorts.mjs 之 OTHER_TEST_PORTS)
const BASE = `http://127.0.0.1:${PORT}`
const USER = 'permuser'
const PW = 'Zx9kQ2mLp7'
const URL_CRED = `mongodb://${USER}:${PW}@db.example.com:27017/wperm`
const MARK = 'ENGINE-FAILED-MARK'

const stamp = Date.now()
const LEAK = `leak.${stamp}@example.com` //資料庫錯誤訊息內之資料值(信箱)
const TOKEN = `sys-SYNTH-TOKEN-${stamp}-aaaa` //連線閘之有效權杖(以 sys- 起頭, 子行程視為系統管理者)
const QTOK = `sys-SYNTH-QTOK-${stamp}-bbbb` ///api/getPerm 之 query 權杖
const ARR1 = `sys-SYNTH-ARR1-${stamp}-cccc`
const ARR2 = `sys-SYNTH-ARR2-${stamp}-dddd`
const FTOK = `sys-SYNTH-FAULT-${stamp}-eeee` //連線閘故障案之權杖
const REF = `SYNTH-REF-${stamp}-aaaa`
const REFPATH = `SYNTH-REFPATH-${stamp}` //referer 之唯一 pathname(以此精確取出該次 verifyConn 之紀錄)
const ORGTK = `SYNTH-ORGTK-${stamp}-ffff`
const REF2 = `SYNTH-REF2-${stamp}-gggg`
const REF3 = `SYNTH-REF3-${stamp}-hhhh`
const ORG_URL = `https://user:pw@app-${stamp}.example.com:8443/a/b?token=${ORGTK}` //使用端自填之 Origin: 含帳密、路徑與 query(標準 Origin 不含, 但請求端可任填)
const ORG_LONG = `https://${'h'.repeat(300)}.example.com` //解析後之 origin 仍超過 256 字元: 須限長 256 並接 ...
const XFF_LONG = 'z'.repeat(400) //過長之 x-forwarded-for 第 1 個元素
const EVIL_KT = `evil\n{"event":"FORGED-LINE","level":60}\u{202E}z${'k'.repeat(400)}` //keyTable: 換行、偽造紀錄行、雙向覆寫字元、過長

let sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))


//readLogLines: logFd 下各檔之 JSON 行(srLog 經 w-syslog 非同步落檔); 回 { objs, text }
function readLogLines() {
    let objs = []
    let text = ''
    if (fs.existsSync(fdLog)) {
        for (let fn of fs.readdirSync(fdLog).sort()) {
            let fp = path.join(fdLog, fn)
            if (!fs.statSync(fp).isFile()) {
                continue
            }
            let t = fs.readFileSync(fp, 'utf8')
            text += t
            for (let ln of t.split(/\r?\n/)) {
                if (ln === '') {
                    continue
                }
                try {
                    objs.push(JSON.parse(ln))
                }
                catch (e) {}
            }
        }
    }
    return { objs, text }
}

//waitLog: 輪詢至 srLog 檔出現符合 pred 之行(動作之後才呼叫; 逾時拋錯並列已見事件)
async function waitLog(pred, label, ms = 20000) {
    let tEnd = Date.now() + ms
    let r = readLogLines()
    while (Date.now() < tEnd) {
        r = readLogLines()
        let o = r.objs.find(pred)
        if (o) {
            return { ...r, o }
        }
        await sleep(150)
    }
    throw new Error(`${label}: ${ms} ms 內 srLog 未見預期之行; 實得事件 ${JSON.stringify(r.objs.map((o) => o.event || o.msg)).slice(0, 600)}`)
}

//fault: 開關子行程之故障標記檔(存在即故障)
let fault = (name, on) => {
    let fp = path.join(fdFault, name)
    if (on) {
        fs.writeFileSync(fp, '1')
    }
    else {
        fs.rmSync(fp, { force: true })
    }
}

//callMain: 直打資料通道 POST /api/main(w-converhp 協定, 同 test/tools/api-setup.mjs callRpc); headers 為額外標頭; 回解碼後之回應物件
async function callMain(func, args, token, headers = {}) {
    let r = await fetch(`${BASE}/api/main`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/octet-stream', ...headers },
        body: Buffer.from(obj2u8arr({ func, input: { __sysInputArgs__: args, __sysToken__: token } })),
    })
    let u8a = new Uint8Array(await r.arrayBuffer())
    return u8arr2obj(u8a)
}

//BRIEF: getDiagBriefErr 摘要之形狀 '(型別 代碼)'
let RE_BRIEF = /^\((Error|TypeError|string|object)( [A-Za-z0-9_]+)?\)$/


describe('api-srlog-noleak (perm srLog 內容依 D6: 請求端字串單行化限長、陣列不入檔、資料庫錯誤只寫摘要、已知使用者原文; 真後端, R-LOG-01)', function() {
    this.timeout(180000)

    let child = null
    let objs = []
    let text = ''

    before(async function() {
        for (let i = 0; i < 20; i++) { //上一輪之子行程若尚持有 lmdb 檔(Windows EBUSY)則重試
            try {
                fs.rmSync(fdTmp, { recursive: true, force: true })
                break
            }
            catch (e) {
                await sleep(300)
            }
        }
        fs.mkdirSync(fdDb, { recursive: true })
        fs.mkdirSync(fdLog, { recursive: true })
        fs.mkdirSync(fdFault, { recursive: true })
        let params = JSON.stringify({ dir: fdDb, logFd: fdLog, port: PORT, faultDir: fdFault, url: URL_CRED, pw: PW, leak: LEAK })
        child = spawn(process.execPath, [path.join(projRoot, 'test', 'tools', 'srLogChild.mjs'), params], { cwd: projRoot, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
        let st = { out: '', ready: false, exited: false }
        let onData = (d) => {
            st.out += String(d)
            if (st.out.includes('READY')) {
                st.ready = true
            }
        }
        child.stdout.on('data', onData)
        child.stderr.on('data', onData)
        child.on('exit', () => {
            st.exited = true
        })
        let tEnd = Date.now() + 90000
        while (!st.ready && !st.exited && Date.now() < tEnd) {
            await sleep(200)
        }
        A.ok(st.ready, `子行程未輸出 READY(exited=${st.exited}); 輸出尾段: ${st.out.slice(-800)}`)
        let up = false
        while (!up && Date.now() < tEnd) {
            try {
                await fetch(`${BASE}/`)
                up = true
            }
            catch (e) {
                await sleep(200)
            }
        }
        A.ok(up, `後端 port ${PORT} 未就緒`)

        //(1) 資料庫故障先於任何成功之寫入(子行程於首次寫入後 targets.select-after-write 才生效)
        //  a. 連線閘反查 users 表失敗 → verifyConn-error 之 msg
        fault('users.select', true)
        await callMain('targets.select', [], FTOK)
        await waitLog((x) => x.event === 'verifyConn-error' && x.msg !== 'tokenNoPermission', 'fault-a verifyConn-error')
        fault('users.select', false)
        //  b. GET /api/getPerm 取權限樹時 targets 表讀取失敗 → api/getPerm-error 之 err
        fault('targets.select', true)
        await fetch(`${BASE}/api/getPerm?token=${QTOK}`).then((r) => r.json())
        await waitLog((x) => x.event === 'api/getPerm-error' && typeof x.err === 'string', 'fault-b api/getPerm-error')
        //  c. 資料通道 updateTargets 於表鎖內讀庫失敗 → updateTargets-error 之 err
        await callMain('updateTargets', [[{ id: '專案A/頁1/區塊1', order: 1, description: 'd' }], {}], TOKEN)
        await waitLog((x) => x.event === 'updateTargets-error' && typeof x.err === 'string', 'fault-c updateTargets-error')
        fault('targets.select', false)
        //  d. 寫入成功但讀回(returnRows)失敗 → updateTabItems-readBack-error 之 err
        let got = await callMain('targets.select', [], TOKEN)
        let rows = got && got.success && got.success.output && got.success.output.msg
        A.ok(Array.isArray(rows) && rows.length > 0, `前提: 取得 targets 全部列, 實得 ${JSON.stringify(got).slice(0, 300)}`)
        rows = JSON.parse(JSON.stringify(rows))
        rows[0].description = `${rows[0].description || ''}-srlog`
        fault('targets.select-after-write', true)
        await callMain('updateTargets', [rows, { returnRows: true }], TOKEN)
        await waitLog((x) => x.event === 'updateTabItems-readBack-error' && typeof x.err === 'string', 'fault-d readBack-error')
        fault('targets.select-after-write', false)

        //(2) 連線閘之請求標頭(成功之連線): referer 之完整網址、Origin 含帳密與權杖、過長之 pathname 與主機名、x-forwarded-for
        await callMain('targets.select', [], TOKEN, { 'Referer': `${BASE}/${REFPATH}/?view=x&token=${REF}` })
        await callMain('targets.select', [], TOKEN, { 'Origin': ORG_URL, 'Referer': `${BASE}/${REFPATH}-b/page?view=x&token=${REF2}` })
        await callMain('targets.select', [], TOKEN, { 'Referer': `${BASE}/${REFPATH}-c/${'p'.repeat(400)}/z?token=${REF3}` })
        await callMain('targets.select', [], TOKEN, { 'Origin': ORG_LONG, 'Referer': `${BASE}/${REFPATH}-d/` })
        await callMain('targets.select', [], TOKEN, { 'X-Forwarded-For': '10.9.8.7, 10.1.1.1', 'Referer': `${BASE}/${REFPATH}-e/` })
        await callMain('targets.select', [], TOKEN, { 'X-Forwarded-For': XFF_LONG, 'Referer': `${BASE}/${REFPATH}-f/` })

        //(3) 重複 token 參數(Hapi 解析為陣列)與 keyTable(請求參數, 含換行與雙向覆寫字元)
        await fetch(`${BASE}/api/getPerm?token=${ARR1}&token=${ARR2}`).catch(() => {})
        await fetch(`${BASE}/syncAndReplaceTabs?token=app-sys&keyTable=${encodeURIComponent(EVIL_KT)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => {})

        //(4) 已知使用者之成功事件(統計與稽核依 userId): /api/getPerm 與資料通道 updateTargets
        await fetch(`${BASE}/api/getPerm?token=${QTOK}`).then((r) => r.json())

        //等 w-syslog 落檔(以最後一個事件為同步點再多等其 flush)
        await waitLog((x) => x.event === 'api/getPerm-success', 'getPerm-success')
        await waitLog((x) => x.event === 'api/syncAndReplaceTabs-error' && x.msg === 'invalidKeyTable', 'syncAndReplaceTabs-error')
        //請求標頭各站點(連線閘之 verifyConn)之最後一筆(過長之 x-forwarded-for 截斷後以 ... 結尾)為同步點, 再留短暫餘裕(w-syslog 為單一寫入佇列, 先寫入者先落檔)
        await waitLog((x) => x.event === 'verifyConn' && typeof x.ip === 'string' && x.ip.endsWith('...'), 'verifyConn-ip-long')
        await sleep(300)
        let r = readLogLines()
        objs = r.objs
        text = r.text
    })

    after(async function() {
        if (child && child.pid) {
            try {
                execSync(`taskkill /F /T /PID ${child.pid}`, { stdio: 'ignore', windowsHide: true })
            }
            catch (e) {}
        }
        for (let i = 0; i < 20; i++) {
            try {
                fs.rmSync(fdTmp, { recursive: true, force: true })
                break
            }
            catch (e) {
                await sleep(300)
            }
        }
        let fdParent = path.join(projRoot, 'test', '_tmp')
        if (fs.existsSync(fdParent) && fs.readdirSync(fdParent).length === 0) {
            fs.rmdirSync(fdParent)
        }
    })

    let verifyConns = () => objs.filter((o) => o.event === 'verifyConn')

    it('LOG-001-referer: verifyConn 之 referer 只記 origin + pathname, 不含 query 之權杖(以該次請求之唯一 pathname 精確取出該筆紀錄, 欄位值逐字比對)', function() {
        A.equal(text.includes(REF), false, 'srLog 不得含 referer 之權杖')
        let hit = verifyConns().filter((o) => typeof o.referer === 'string' && o.referer.includes(REFPATH) && !o.referer.includes(`${REFPATH}-`))
        A.equal(hit.length, 1, `應恰有一筆 referer 含 ${REFPATH} 之 verifyConn 紀錄`)
        A.equal(hit[0].referer, `${BASE}/${REFPATH}/`, 'referer 為 origin + pathname')
        A.equal(hit[0].origin, '', '該請求未帶 Origin 標頭, origin 為空字串')
        A.ok(typeof hit[0].ip === 'string' && hit[0].ip.length > 0, '同筆紀錄帶來源 IP')
    })

    it('LOG-002-origin-referer-exact: origin 只留 origin(去帳密、路徑、query 權杖), referer 為 origin + pathname, 過長之 pathname 與主機名限長 256 字元並接 ...; 完整權杖皆不入 log', function() {
        for (let x of [ORGTK, REF2, REF3, 'user:pw']) {
            A.equal(text.includes(x), false, `srLog 不得含 ${x}`)
        }
        let rs = verifyConns()
        let b = rs.filter((o) => typeof o.referer === 'string' && o.referer.includes(`${REFPATH}-b/`))
        A.equal(b.length, 1)
        A.equal(b[0].origin, `https://app-${stamp}.example.com:8443`, 'origin 為解析後之 origin(去帳密、路徑與 query)')
        A.equal(b[0].referer, `${BASE}/${REFPATH}-b/page`)
        let c = rs.filter((o) => typeof o.referer === 'string' && o.referer.includes(`${REFPATH}-c/`))
        A.equal(c.length, 1)
        let full = `${BASE}/${REFPATH}-c/${'p'.repeat(400)}/z`
        A.ok(full.length > 256, '前提: 完整 referer 超過 256 字元')
        A.equal(c[0].referer, `${full.slice(0, 256)}...`, 'referer 過長時限長 256 字元並接 ...')
        let d = rs.filter((o) => typeof o.referer === 'string' && o.referer.includes(`${REFPATH}-d/`))
        A.equal(d.length, 1)
        A.ok(ORG_LONG.length > 256, '前提: 完整 origin 超過 256 字元')
        A.equal(d[0].origin, `${ORG_LONG.slice(0, 256)}...`, 'origin 過長時限長 256 字元並接 ...')
    })

    it('LOG-003-ip: 來源 IP 原文(x-forwarded-for 取第 1 個); 請求端自填之過長值限長 256 字元並接 ...; 未帶標頭者為連線位址', function() {
        let rs = verifyConns()
        let e = rs.filter((o) => typeof o.referer === 'string' && o.referer.includes(`${REFPATH}-e/`))
        A.equal(e.length, 1)
        A.equal(e[0].ip, '10.9.8.7', 'IP 原文')
        let f = rs.filter((o) => typeof o.referer === 'string' && o.referer.includes(`${REFPATH}-f/`))
        A.equal(f.length, 1)
        A.equal(f[0].ip, `${XFF_LONG.slice(0, 256)}...`)
        let plain = rs.filter((o) => typeof o.referer === 'string' && o.referer.includes(`${REFPATH}-d/`))[0]
        A.ok(/^(::ffff:)?127\.0\.0\.1$|^::1$/.test(plain.ip), `未帶 x-forwarded-for 者為連線位址, 實得 ${plain.ip}`)
    })

    it('LOG-004-keyTable-evil: /syncAndReplaceTabs 之 keyTable(請求參數, 含換行、偽造紀錄行、雙向覆寫字元、過長)落檔為單行, 換行換空白、雙向字元換 ?, 限長 256 並接 ...; 不產生偽造之紀錄', function() {
        A.equal(objs.some((o) => o.event === 'FORGED-LINE' || o.level === 60), false, '請求端字串不得偽造出另一筆紀錄')
        let hit = objs.filter((o) => o.event === 'api/syncAndReplaceTabs-error' && o.msg === 'invalidKeyTable')
        A.equal(hit.length, 1)
        let kt = hit[0].keyTable
        A.ok(typeof kt === 'string' && kt.startsWith('evil {"event":"FORGED-LINE","level":60}?z'), `單行化: 換行→空白、雙向字元→?, 實得 ${String(kt).slice(0, 60)}`)
        A.ok(kt.length <= 259 && kt.endsWith('...'), `限長 256 並接 ..., 實得長度 ${kt.length}`)
        A.equal(/[\u202E]/.test(text), false, 'log 檔不含雙向覆寫字元')
    })

    it('LOG-005-array-token: 重複 token 參數(?token=a&token=b, 陣列)不入 srLog(只記固定結果鍵 tokenNoPermission)', function() {
        A.equal(text.includes(ARR1), false, 'srLog 不得含陣列 token 之第 1 個元素')
        A.equal(text.includes(ARR2), false, 'srLog 不得含陣列 token 之第 2 個元素')
        A.ok(objs.some((o) => o.event === 'api/getPerm-error' && o.msg === 'tokenNoPermission'), '陣列 token 之請求應有 api/getPerm-error 紀錄(確認該站點確實被觸發)')
    })

    it('LOG-006-db-error-brief: 資料庫錯誤(訊息回顯連線字串、裸密碼、信箱與資料值)之各站點只寫摘要: verifyConn-error 之 msg、api/getPerm-error、updateTargets-error、updateTabItems-readBack-error 之 err; 全文無原文與連線憑證', function() {
        let vc = objs.filter((o) => o.event === 'verifyConn-error' && o.msg !== 'tokenNoPermission')
        A.equal(vc.length, 1, JSON.stringify(vc))
        A.ok(RE_BRIEF.test(vc[0].msg), `verifyConn-error 之 msg 為摘要, 實得 ${vc[0].msg}`)
        A.equal(vc[0].msg, '(Error 11000)', '白名單內之資料庫代碼(LOG_ERR_OPT.codes)須保留於摘要')
        let g = objs.filter((o) => o.event === 'api/getPerm-error' && typeof o.err === 'string')
        A.equal(g.length, 1)
        A.equal(g[0].msg, 'anUnexpectedErrorOccurred')
        A.ok(RE_BRIEF.test(g[0].err), `api/getPerm-error 之 err 為摘要, 實得 ${g[0].err}`)
        A.equal(g[0].err, '(Error 11000)', 'api/getPerm-error 之 err 須保留白名單資料庫代碼')
        let u = objs.filter((o) => o.event === 'updateTargets-error' && typeof o.err === 'string')
        A.equal(u.length, 1)
        A.equal(u[0].msg, 'saveWriteFail', 'msg 為固定語系鍵')
        A.ok(RE_BRIEF.test(u[0].err), `updateTargets-error 之 err 為摘要, 實得 ${u[0].err}`)
        A.equal(u[0].err, '(Error 11000)', 'updateTargets-error 之 err 須保留白名單資料庫代碼')
        let rb = objs.filter((o) => o.event === 'updateTabItems-readBack-error')
        A.equal(rb.length, 1)
        A.equal(rb[0].msg, 'getDataError')
        A.ok(RE_BRIEF.test(rb[0].err), `readBack 之 err 為摘要, 實得 ${rb[0].err}`)
        A.equal(rb[0].err, '(Error 11000)', 'readBack 之 err 須保留白名單資料庫代碼')
        for (let s of [PW, `${USER}:${PW}`, URL_CRED, LEAK, MARK, 'mongodb://', 'duplicate key']) {
            A.equal(text.includes(s), false, `srLog 全文不得含 ${s}`)
        }
        A.ok(objs.every((o) => !('raw' in o) && !('rawRestore' in o)), '不再有 raw／rawRestore 鍵')
    })

    it('LOG-007-known-user-events: 已知使用者之事件: userId 為使用者主鍵原文(統計與稽核依此), 事件名與 time 齊全; 完整權杖不入 log', function() {
        let s = objs.filter((o) => o.event === 'api/getPerm-success')
        A.equal(s.length, 1)
        A.equal(s[0].userId, 'id-for-admin', 'userId 為 perm users 表內之主鍵原文')
        A.equal(s[0].level, 30)
        for (let t of [TOKEN, QTOK, FTOK]) {
            A.equal(text.includes(t), false, `完整權杖不得入 log: ${t.slice(0, 12)}...`)
        }
        A.ok(verifyConns().every((o) => o.ok === true && typeof o.apiType === 'string'), 'verifyConn 成功紀錄帶 ok 與 apiType')
        //後台統計依 event 與 time 計數(R-STA-01): 每筆紀錄皆為單行 JSON 且二者齊全
        A.ok(objs.length >= 10, `前提(前六案共產生十餘筆紀錄, 此處只確認日誌非空洞): 紀錄筆數, 實得 ${objs.length}`)
        A.ok(objs.every((o) => typeof o.event === 'string' && o.event !== '' && typeof o.time === 'number'), '每筆紀錄皆有 event 與 time')
        A.equal(text.split(/\r?\n/).filter((l) => l !== '').length, objs.length, '每筆紀錄恰為一行 JSON(無被請求端字串拆成多行者)')
    })

})
