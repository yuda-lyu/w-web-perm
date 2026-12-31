//外部應用 SDK src/perm.mjs 之 conn(url, { permSuccess, permError }) 之落定與回呼(規則帳本 R-SDK-CALLBACK-01)
//
//述語:
//  CN-1 回傳之 Promise 只依連線結果落定: 連線成功即 resolve, 失敗即 reject 該失敗原因; 使用端回呼之同步拋錯、回傳之 Promise(或 thenable)被拒皆不影響落定;
//  CN-2 permSuccess 出錯時不呼叫 permError(連線並未失敗), 其後 isInit／active 等照常可用;
//  CN-3 回呼出錯各輸出一則固定文字之診斷(只含錯誤類別, 不含錯誤訊息與連線資料), 且不留下未處理之拒絕;
//  CN-4 兩回呼皆在 Promise 落定之前呼叫; 不等回呼回傳之 Promise 完成;
//  CN-5 未給或非函數之回呼視為未給.
//以 node 內建 http 起本機臨時伺服器, 不依賴專案後端(純單元層).
//跑法: npx mocha --no-parallel test/unit-perm-conn.test.mjs --timeout 60000
import assert from 'assert/strict'
import http from 'http'
import perm from '../src/perm.mjs'


const SECRET = 'leak@example.com'
const DATA = { user: { id: 'u1', email: SECRET }, rules: [{ name: 'A', isActive: 'y' }] }


//KINDS: 回呼之行為 × 診斷輸出之錯誤類別(false 為不應有診斷輸出)
const KINDS = {
    '正常返回': [() => 'x', false],
    '同步拋 Error': [() => {
        throw new Error(SECRET)
    }, 'Error'],
    '同步拋字串': [() => {
        throw SECRET
    }, 'string'],
    '同步拋 undefined': [() => {
        throw undefined
    }, 'undefined'],
    '回傳被拒之 Promise': [() => Promise.reject(new Error(SECRET)), 'Error'],
    'async 函數拋錯': [async () => {
        await Promise.resolve()
        throw new Error(SECRET)
    }, 'Error'],
    '回傳會拒絕之 thenable': [() => ({ then: (ok, no) => no(SECRET) }), 'string'],
    '回傳 then 讀取即拋錯之物件': [() => Object.defineProperty({}, 'then', { get: () => {
        throw new Error(SECRET)
    } }), false],
    '回傳成功之 Promise': [async () => 'x', false],
    '回傳永不落定之 Promise': [() => new Promise(() => {}), false],
}


describe('unit-perm-conn (conn 之落定只依連線結果; R-SDK-CALLBACK-01)', function() {
    this.timeout(5000)

    let server = null
    let base = ''
    let logs = []
    let unhandled = []
    let onUnhandled = (err) => unhandled.push(err)
    let log0 = console.log

    before(async function() {
        server = http.createServer((req, res) => {
            res.writeHead(200, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify(req.url.startsWith('/ok') ? { state: 'success', msg: DATA } : { state: 'error', msg: 'someErrKey' }))
        })
        await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
        base = `http://127.0.0.1:${server.address().port}`
    })

    after(function(done) {
        server.close(() => done())
    })

    beforeEach(function() {
        logs = []
        unhandled = []
        process.on('unhandledRejection', onUnhandled)
        console.log = (...a) => logs.push(a)
    })

    afterEach(function() {
        console.log = log0
        process.off('unhandledRejection', onUnhandled)
    })

    //run: 連線一次, 回 { settled, order, p }; 之後等兩輪 macrotask 使未處理之拒絕得以浮現
    let run = async (path, opt) => {
        let p = perm()
        let order = []
        let wrap = (name, f) => (typeof f !== 'function' ? f : (v) => {
            order.push([name, v])
            return f(v)
        })
        let settled = await p.conn(`${base}/${path}?token=tk`, { permSuccess: wrap('success', opt.permSuccess), permError: wrap('error', opt.permError) })
            .then((v) => ['resolve', v], (e) => ['reject', e])
        order.push(['settled'])
        for (let i = 0; i < 2; i++) {
            await new Promise((resolve) => setTimeout(resolve, 5))
        }
        return { settled, order, p }
    }

    for (let [title, [fn, errType]] of Object.entries(KINDS)) {

        it(`CN-001 連線成功 × permSuccess ${title} → resolve 連線資料, 不呼叫 permError, 其後可查權限${errType ? '; 一則固定診斷' : ''}`, async function() {
            let r = await run('ok', { permSuccess: fn, permError: () => {} })
            assert.deepEqual(r.settled, ['resolve', DATA])
            assert.deepEqual(r.order, [['success', DATA], ['settled']]) //CN-2、CN-4
            assert.deepEqual([r.p.isInit(), r.p.active('A'), r.p.active('B')], [true, 'y', 'n'])
            assert.deepEqual(unhandled, [])
            assert.deepEqual(logs, errType ? [['perm.conn permSuccess error', { errType }]] : [])
            assert.ok(!JSON.stringify(logs).includes(SECRET), '診斷不含錯誤訊息與連線資料')
        })

        it(`CN-002 連線失敗 × permError ${title} → reject 連線之失敗原因, 不呼叫 permSuccess${errType ? '; 一則固定診斷' : ''}`, async function() {
            let r = await run('err', { permSuccess: () => {}, permError: fn })
            assert.deepEqual(r.settled, ['reject', 'someErrKey'])
            assert.deepEqual(r.order, [['error', 'someErrKey'], ['settled']])
            assert.equal(r.p.isInit(), false)
            assert.deepEqual(unhandled, [])
            assert.deepEqual(logs, errType ? [['perm.conn permError error', { errType }]] : [])
            assert.ok(!JSON.stringify(logs).includes(SECRET))
        })

    }

    it('CN-003 未給或非函數之回呼視為未給, 照常落定', async function() {
        for (let v of [undefined, null, 'x', {}, 1]) {
            assert.deepEqual((await run('ok', { permSuccess: v, permError: v })).settled, ['resolve', DATA])
            assert.deepEqual((await run('err', { permSuccess: v, permError: v })).settled, ['reject', 'someErrKey'])
        }
        assert.deepEqual([logs, unhandled], [[], []])
    })

    it('CN-004 連線網址無效(非字串、空字串、不含 token=) → 於呼叫當下拋錯, 不呼叫回呼', function() {
        let n = 0
        let opt = { permSuccess: () => n++, permError: () => n++ }
        for (let u of [undefined, null, '', 5, {}]) {
            assert.throws(() => perm().conn(u, opt), { message: 'invalid url' })
        }
        assert.throws(() => perm().conn('http://127.0.0.1/x', opt), { message: `url does not include 'token='` })
        assert.equal(n, 0)
    })

})
