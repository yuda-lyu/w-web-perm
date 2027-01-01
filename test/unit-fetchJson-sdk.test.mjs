//src/fetchJson.mjs 與四個呼叫端(getPerm / getPermUserInfor / perm.conn / provideTabs)在「連不上 / 非 2xx / 非 JSON / 正常 envelope」下之語意
//(2026-09-07 axios → 內建 fetch 改寫; 述語對齊 tmp/axios-to-fetch.md 差異表):
//  連不上 或 非 2xx → getPerm/getPermUserInfor reject 'cannotGetUserByUrl'; 非 JSON → 'cannotGetUserDataByUrl'; envelope state≠success → 'cannotGetUserDataByUrl'
//  perm.conn: 連不上/非 2xx/非 JSON → reject { kind, status, message }; envelope error → reject msg
//  provideTabs: 同 perm.conn 之 reject 型別; envelope success → resolve msg
//以 node 內建 http 起本機臨時伺服器模擬各回應, 不依賴專案後端(純單元層)。
import assert from 'assert'
import fs from 'fs'
import http from 'http'
import path from 'path'
import { fileURLToPath, pathToFileURL } from 'url'
import fetchJson from '../src/fetchJson.mjs'
import getPerm from '../src/getPerm.mjs'
import getPermUserInfor from '../src/getPermUserInfor.mjs'
import perm from '../src/perm.mjs'
import provideTabs from '../server/provideTabs.mjs'


let server = null
let base = ''
let lastReq = null

//路由: /ok → 200 envelope success; /err → 200 envelope error; /notjson → 200 非 JSON; /http500 → 500; /echo → 回傳收到之 body 供 POST 驗證
function startServer() {
    return new Promise((resolve) => {
        server = http.createServer((req, res) => {
            let chunks = []
            req.on('data', (d) => chunks.push(d))
            req.on('end', () => {
                lastReq = { url: req.url, method: req.method, headers: req.headers, body: Buffer.concat(chunks).toString('utf8') }
                let u = new URL(req.url, 'http://x')
                if (u.pathname === '/ok') {
                    res.writeHead(200, { 'Content-Type': 'application/json' })
                    res.end(JSON.stringify({ state: 'success', msg: { user: { id: 'u1' }, rules: [{ name: 'A', isActive: 'y' }] } }))
                }
                else if (u.pathname === '/err') {
                    res.writeHead(200, { 'Content-Type': 'application/json' })
                    res.end(JSON.stringify({ state: 'error', msg: 'someErrKey' }))
                }
                else if (u.pathname === '/notjson') {
                    res.writeHead(200, { 'Content-Type': 'text/html' })
                    res.end('<html>login page</html>')
                }
                else if (u.pathname === '/http500') {
                    res.writeHead(500, { 'Content-Type': 'application/json' })
                    res.end(JSON.stringify({ state: 'error', msg: 'boom' }))
                }
                else if (u.pathname === '/echo') {
                    res.writeHead(200, { 'Content-Type': 'application/json' })
                    res.end(JSON.stringify({ state: 'success', msg: 'echoed' }))
                }
                else {
                    res.writeHead(404)
                    res.end('nf')
                }
            })
        })
        server.listen(0, '127.0.0.1', () => {
            base = `http://127.0.0.1:${server.address().port}`
            resolve()
        })
    })
}


describe('unit-fetchJson-sdk', function() {
    this.timeout(30000)

    before(async function() {
        await startServer()
    })

    after(function(done) {
        server.close(() => done())
    })


    //fetchJson 本體
    it('FJ-001-fetchJson-success-resolves-json', async function() {
        let r = await fetchJson(`${base}/ok`)
        assert.strict.equal(r.state, 'success')
    })
    it('FJ-002-fetchJson-non-2xx-rejects-request', async function() {
        await assert.rejects(() => fetchJson(`${base}/http500`), (e) => e.kind === 'request' && e.status === 500)
    })
    it('FJ-003-fetchJson-not-json-rejects-parse', async function() {
        await assert.rejects(() => fetchJson(`${base}/notjson`), (e) => e.kind === 'parse' && e.status === 200)
    })
    it('FJ-004-fetchJson-unreachable-rejects-request', async function() {
        await assert.rejects(() => fetchJson('http://127.0.0.1:1/x'), (e) => e.kind === 'request' && e.status === 0)
    })
    it('FJ-017 fetch 之錯誤值讀取即拋錯(存取器拋錯、已撤銷之 Proxy、巢狀 cause 亦然)者, 仍 reject { kind, status, message }, 且不含所拋例外之內容', async function() {
        let boom = () => {
            throw new Error('SECRET-IN-GETTER')
        }
        let getter = (k, more = {}) => Object.defineProperty({ ...more }, k, { get: boom, enumerable: true })
        let revoked = () => {
            let r = Proxy.revocable({}, {})
            r.revoke()
            return r.proxy
        }
        let cases = [
            ['name 拋錯', getter('name', { code: 'ECONNRESET' }), 'Error ECONNRESET'],
            ['code 拋錯', getter('code', { name: 'TypeError' }), 'TypeError'],
            ['code 拋錯而 cause.code 有值', getter('code', { name: 'TypeError', cause: { code: 'ECONNREFUSED' } }), 'TypeError ECONNREFUSED'],
            ['cause 拋錯', getter('cause', { name: 'TypeError', code: 'ECONNRESET' }), 'TypeError ECONNRESET'],
            ['cause.code 拋錯', { name: 'TypeError', cause: getter('code') }, 'TypeError'],
            ['cause 為已撤銷之 Proxy', { name: 'TypeError', cause: revoked() }, 'TypeError'],
            ['本身為已撤銷之 Proxy', revoked(), 'Error'],
            ['undefined', undefined, 'Error'],
        ]
        let fetchOrig = globalThis.fetch
        try {
            for (let [title, err, want] of cases) {
                globalThis.fetch = () => Promise.reject(err)
                let got = await fetchJson('http://127.0.0.1:1/x').then(() => ['resolved'], (e) => ['rejected', e])
                assert.strict.equal(got[0], 'rejected', title)
                assert.strict.deepEqual(Object.keys(got[1]).sort(), ['kind', 'message', 'status'], title)
                assert.strict.deepEqual([got[1].kind, got[1].status], ['request', 0], title)
                assert.strict.ok(got[1].message.includes(want), `${title}: ${got[1].message}`)
                assert.strict.ok(!got[1].message.includes('SECRET'), title)
            }
        }
        finally {
            globalThis.fetch = fetchOrig
        }
    })

    //getPerm: 對齊 axios 時期 reject key
    it('FJ-010-getPerm-keys', async function() {
        let ur = await getPerm(`${base}/ok?token={token}`, 'tk')
        assert.strict.equal(ur.user.id, 'u1')
        assert.strict.ok(lastReq.url.endsWith('?token=tk'), 'token 應原樣替入 query')
        await assert.rejects(() => getPerm(`${base}/http500?token={token}`, 'tk'), (e) => e === 'cannotGetUserByUrl')
        await assert.rejects(() => getPerm('http://127.0.0.1:1/x?token={token}', 'tk'), (e) => e === 'cannotGetUserByUrl')
        await assert.rejects(() => getPerm(`${base}/notjson?token={token}`, 'tk'), (e) => e === 'cannotGetUserDataByUrl')
        await assert.rejects(() => getPerm(`${base}/err?token={token}`, 'tk'), (e) => e === 'cannotGetUserDataByUrl')
    })

    //getPermUserInfor: 同上, 且 {token-for-application} 之大括號經 encodeURIComponent 代入(2026-09-25 起, ADR-023; 原為原樣送出), 伺服端解出之值不變
    it('FJ-011-getPermUserInfor-keys-and-brace-token', async function() {
        let ur = await getPermUserInfor(`${base}/ok?token={sysToken}&userId={userId}`, '{token-for-application}', 'id-x')
        assert.strict.equal(ur.user.id, 'u1')
        assert.strict.ok(lastReq.url.includes('token=%7Btoken-for-application%7D&userId=id-x'), `大括號 token 應經編碼, 實得 ${lastReq.url}`)
        assert.strict.equal(new URL(lastReq.url, 'http://x').searchParams.get('token'), '{token-for-application}', '伺服端解出之 token 應等於原值')
        await assert.rejects(() => getPermUserInfor(`${base}/http500?token={sysToken}&userId={userId}`, 't', 'u'), (e) => e === 'cannotGetUserByUrl')
        await assert.rejects(() => getPermUserInfor(`${base}/notjson?token={sysToken}&userId={userId}`, 't', 'u'), (e) => e === 'cannotGetUserDataByUrl')
        await assert.rejects(() => getPermUserInfor(`${base}/err?token={sysToken}&userId={userId}`, 't', 'u'), (e) => e === 'cannotGetUserDataByUrl')
    })

    //是否失敗以旗標判斷, 不以錯誤值之真假判斷: 取得函數以 null 等假值 reject 者仍為取得失敗, 不得繼續讀取不存在之結果而回另一個鍵
    //fetchJson 現只以物件 reject, 故以逐字複本加替身(只換 fetchJson.mjs)造出此情形; 複本在 test/_tmp/fetchJsonSdk/, 用畢刪除
    it('FJ-014 取得函數以假值(null、undefined、空字串、0、false)reject → getPerm、getPermUserInfor 仍 reject cannotGetUserByUrl', async function() {
        let projRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
        let fd = path.join(projRoot, 'test', '_tmp', 'fetchJsonSdk')
        fs.rmSync(fd, { recursive: true, force: true })
        fs.mkdirSync(fd, { recursive: true })
        try {
            for (let fn of ['getPerm.mjs', 'getPermUserInfor.mjs']) {
                fs.copyFileSync(path.join(projRoot, 'src', fn), path.join(fd, fn))
            }
            fs.writeFileSync(path.join(fd, 'fetchJson.mjs'), 'export default async () => Promise.reject(globalThis.__fjRejectValue)\n', 'utf8')
            let { default: getPermT } = await import(pathToFileURL(path.join(fd, 'getPerm.mjs')).href)
            let { default: getPermUserInforT } = await import(pathToFileURL(path.join(fd, 'getPermUserInfor.mjs')).href)
            for (let v of [null, undefined, '', 0, false, { kind: 'request' }]) {
                globalThis.__fjRejectValue = v
                await assert.rejects(() => getPermT('http://127.0.0.1/x?token={token}', 'tk'), (e) => e === 'cannotGetUserByUrl', `getPerm: ${JSON.stringify(v)}`)
                await assert.rejects(() => getPermUserInforT('http://127.0.0.1/x?token={sysToken}&userId={userId}', 't', 'u'), (e) => e === 'cannotGetUserByUrl', `getPermUserInfor: ${JSON.stringify(v)}`)
            }
        }
        finally {
            delete globalThis.__fjRejectValue
            fs.rmSync(fd, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
        }
    })

    //perm.conn: 成功 resolve envelope msg 並可 active(); 失敗 reject 型別
    it('FJ-012-perm-conn', async function() {
        let p = perm()
        let d = await p.conn(`${base}/ok?token=tk`)
        assert.strict.equal(d.user.id, 'u1')
        assert.strict.equal(p.active('A'), 'y')
        assert.strict.equal(p.active('Z'), 'n')
        let p2 = perm()
        await assert.rejects(() => p2.conn(`${base}/err?token=tk`), (e) => e === 'someErrKey')
        let p3 = perm()
        await assert.rejects(() => p3.conn(`${base}/http500?token=tk`), (e) => e && e.kind === 'request' && e.status === 500)
        let p4 = perm()
        await assert.rejects(() => p4.conn(`${base}/notjson?token=tk`), (e) => e && e.kind === 'parse')
    })

    //provideTabs: POST JSON body 與 header, 成功 resolve msg, 失敗 reject
    it('FJ-013-provideTabs-post', async function() {
        let rows = [{ id: 'x1', order: 1, name: 'n', description: 'd', from: 'f', cpemis: '{}', extra: 'dropped' }]
        let r = await provideTabs(`${base}/echo?keyTable=grups&token=tk`, 'grups', 'f', rows)
        assert.strict.equal(r, 'echoed')
        assert.strict.equal(lastReq.method, 'POST')
        assert.strict.ok(String(lastReq.headers['content-type']).startsWith('application/json'), 'Content-Type 應為 application/json')
        let sent = JSON.parse(lastReq.body)
        assert.strict.equal(sent.from, 'f')
        assert.strict.equal(sent.rows.length, 1)
        assert.strict.equal(sent.rows[0].extra, undefined, 'ltdtpick 應剔除非 schema 欄位')
        await assert.rejects(() => provideTabs(`${base}/err?keyTable=grups&token=tk`, 'grups', 'f', rows), (e) => e === 'someErrKey')
        await assert.rejects(() => provideTabs(`${base}/http500?keyTable=grups&token=tk`, 'grups', 'f', rows), (e) => e && e.kind === 'request' && e.status === 500)
        await assert.rejects(() => provideTabs(`${base}/echo`, 'nope', 'f', rows), (e) => e === 'invalidKeyTable')
    })

    //provideTabs 之引數於入口檢核: 無效者以固定鍵 reject(不同步拋錯), 不送出請求; 鍵名同伺服端對同一情形之回覆(invalidFrom、invalidRows)
    it('FJ-015-provideTabs-invalid-args', async function() {
        let url = `${base}/echo?keyTable=grups&token=tk`
        let rows = [{ srcKey: 'k1', name: 'n' }]
        let cases = [
            ...[undefined, null, '', 5, {}, 'ftp://127.0.0.1/x', 'http:///x', 'javascript:1', 'a b', new URL(url)].map((v) => [[v, 'grups', 'f', rows], 'invalidUrl']),
            ...[undefined, null, '', 5, {}, ['f']].map((v) => [[url, 'grups', v, rows], 'invalidFrom']),
            ...[undefined, null, '', 'x', 5, {}, [], { length: 1, 0: rows[0] }].map((v) => [[url, 'grups', 'f', v], 'invalidRows']),
            ...[undefined, null, '', 5, {}, 'nope', '__proto__', 'constructor'].map((v) => [[url, v, 'f', rows], 'invalidKeyTable']),
        ]
        lastReq = null
        for (let [args, key] of cases) {
            let r = null
            assert.doesNotThrow(() => {
                r = provideTabs(...args)
            })
            assert.strict.equal(await r.then(() => 'resolved', (e) => e), key, JSON.stringify(args.map(String)))
        }
        assert.strict.equal(lastReq, null, '無效者不得送出請求')
        //對照: 有效者照送
        assert.strict.equal(await provideTabs(url, 'grups', 'f', rows), 'echoed')
        assert.strict.deepEqual(JSON.parse(lastReq.body), { from: 'f', rows })
    })

    //瀏覽器端可給同源之相對網址: 檢核通過而原樣交給 fetch(node 之 fetch 不收相對網址, 故以替身記錄)
    it('FJ-016-provideTabs-relative-url', async function() {
        let rows = [{ srcKey: 'k1', name: 'n' }]
        let urls = ['/syncAndReplaceTabs?keyTable=grups&token=tk', './syncAndReplaceTabs', 'sub/syncAndReplaceTabs?x=1']
        let got = []
        let fetchOri = globalThis.fetch
        globalThis.fetch = async (url) => {
            got.push(url)
            return new Response(JSON.stringify({ state: 'success', msg: 'stub' }), { status: 200 })
        }
        try {
            for (let url of urls) {
                assert.strict.equal(await provideTabs(url, 'grups', 'f', rows), 'stub', url)
            }
        }
        finally {
            globalThis.fetch = fetchOri
        }
        assert.strict.deepEqual(got, urls)
    })

})
