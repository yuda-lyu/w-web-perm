//api-accessRoute／api-editModeSave／api-appIdentity／api-adminRecheck／api-injectReturn 之子行程: 以真 WWebPerm(真 w-serv-orm、真 w-serv-hapi／webdata、真 srLog 落檔)起一個獨立後端, 建構選項由測試給, 三個注入函數之回傳由測試以 IPC 指定.
//用法: 由 test/tools/routeBackend.mjs 以 spawn(stdio 含 'ipc')起動; argv[2] 為 JSON { dir, logFd, port, opt }. 目前目錄由測試指定(輔助程式給無 dist/ 之暫存夾: 不寫專案之 dist/index.html 與 tableTags 檔)
//
//權杖(getUserByToken): 'sys' 起頭 → id-for-admin(系統管理者); 'app-sys' 起頭 → 系統服務用途之應用系統; 'member' 起頭 → id-for-peter(在表、啟用、非系統管理者);
//  'ext-' 起頭 → 其後之 base64url 解碼所得 JSON(測試指定之反查結果; 見 routeBackend.mjs 之 tokenOf); 其餘 → {}(無效)
//注入函數之回傳: 每個函數各有一個 mode, 預設 'normal'(getUserByToken 依上列; verify* 回 true). verify* 另有 KINDS 各值; 三者皆有 'hang'(不落定)與 'slow'(1 秒後照常)
//  回傳之形狀另以 shapeGetUser／shapeVerifyClient／shapeVerifyApp 指定(SHAPES; 預設 'pm' 為原生 Promise)
//IPC: { id, cmd } → { id, r }:
//  set     { kp: { getUser, verifyClient, verifyApp, usersSelectFailAt, … } } 指定 mode、形狀、users 表 select 之故障次序; 回目前之值
//  counts  回三個函數被呼叫、users 表被 select(usersSelect)、users 表以主鍵為條件 select(idSelects: 主鍵 → 次數)與各表整表 select(allSelects: 表名 → 次數)之次數(自上次 reset 起); reset 為 true 者讀後歸零
//  gate    { table, on } 扣住／放行該表之整表 select(不帶條件者; 各表寫入入口於取得表鎖後之讀取即是); 回目前扣住之筆數
//  held    回目前扣住之筆數 { tables: { 表名: 筆數 } }
//  raw     { table, op, rows } 不經本套件之入口直接以 ORM 之 insert／save／del 改資料表(造庫內既有之列、模擬他人之改動)
//  rows    { table } 直接讀該表全部列
//  table   回 hapi 伺服器之全部路由 [{ method, path }]
//輸出: 開始監聽後輸出一行 'READY'; 行程由測試殺掉
import WOrmLmdb from 'w-orm-lmdb/src/WOrmLmdb.mjs'
import WServOrm from 'w-serv-orm/src/WServOrm.mjs'
import genTestData from 'w-serv-orm/src/genTestData.mjs'
import ds from '../../src/schema/index.mjs'
import WWebPerm from '../../server/WWebPerm.mjs'

let { dir, logFd, port, opt } = JSON.parse(process.argv[2])

//種子: 與 g_initialTestData 同(genTestData)
let so = WServOrm(ds, WOrmLmdb, dir, 'wperm')
await genTestData(ds, so.woItems, { bLog: false })
await so.closeAll()

//KINDS: verify* 可回之值(IPC 之 JSON 帶不了 undefined, 故以名稱指定)
let KINDS = {
    'normal': () => true,
    'true': () => true,
    'false': () => false,
    'one': () => 1,
    'zero': () => 0,
    'strTrue': () => 'true',
    'strY': () => 'y',
    'strEmpty': () => '',
    'obj': () => ({ ok: true }),
    'arr': () => [],
    'null': () => null,
    'undefined': () => undefined,
    'hang': () => new Promise(() => {}),
    'slow': () => new Promise((resolve) => setTimeout(() => resolve(true), 1000)), //1 秒後才回 true
}

//SHAPES: 回傳值 v 之形狀
class TaggedPromise extends Promise { //自設標籤之 Promise 子類
    get [Symbol.toStringTag]() {
        return 'TaggedPromise'
    }
}
let SYNTH_FAIL = 'SYNTH-CALLBACK-FAIL leak@example.com'
let SHAPES = {
    'pm': async (v) => v,
    'sync': (v) => v,
    'then': (v) => ({ then: (resolve) => setTimeout(() => resolve(v), 20) }),
    'thenReject': () => ({ then: (resolve, reject) => setTimeout(() => reject(new Error(SYNTH_FAIL)), 20) }),
    'tagged': (v) => TaggedPromise.resolve(v),
    'reject': () => Promise.reject(new Error(SYNTH_FAIL)),
    'throw': () => {
        throw new Error(SYNTH_FAIL)
    },
    'thenGetterThrow': () => ({
        get then() {
            throw new Error(SYNTH_FAIL)
        },
    }),
}

let modes = { getUser: 'normal', verifyClient: 'normal', verifyApp: 'normal', usersSelectFailAt: 0, shapeGetUser: 'pm', shapeVerifyClient: 'pm', shapeVerifyApp: 'pm' }
let mkZero = () => ({ getUser: 0, verifyClient: 0, verifyApp: 0, usersSelect: 0, idSelects: {}, allSelects: {} })
let counts = mkZero()

//mkGate: 扣住一組等候者, 放行前不落定
let mkGate = () => {
    let resolve = null
    let pm = new Promise((_resolve) => {
        resolve = _resolve
    })
    return { pm, resolve, n: 0 }
}
let gates = new Map() //表名 → 閘門

//WOrmFault: 同 WOrmLmdb, 唯 users 表之第 usersSelectFailAt 次 select(自上次 reset 起算, 0 為不注入)拋錯, 各表之整表 select 可扣住; 原 ORM 存於 kpRaw 供直寫
let kpRaw = {}
function WOrmFault(o) {
    let ee = WOrmLmdb(o)
    let sel = ee.select
    kpRaw[o.cl] = { select: () => sel.apply(ee, []), insert: (rs) => ee.insert(rs), save: (rs) => ee.save(rs), del: (rs) => ee.del(rs) }
    ee.select = async (...a) => {
        let cond = a[0]
        if (o.cl === 'users') {
            counts.usersSelect++
            if (cond && typeof cond.id === 'string') {
                counts.idSelects[cond.id] = (counts.idSelects[cond.id] || 0) + 1
            }
            if (counts.usersSelect === modes.usersSelectFailAt) {
                throw Object.assign(new Error('SYNTH-DB-FAIL { email: "leak@example.com" }'), { code: 11000 })
            }
        }
        if (cond === undefined) {
            counts.allSelects[o.cl] = (counts.allSelects[o.cl] || 0) + 1
            let g = gates.get(o.cl)
            if (g !== undefined) {
                g.n++
                await g.pm
            }
        }
        return await sel.apply(ee, a)
    }
    return ee
}

let getUserByToken = (token) => {
    counts.getUser++
    if (modes.getUser === 'hang') {
        return new Promise(() => {})
    }
    if (modes.getUser === 'slow') { //1 秒後照常反查
        return new Promise((resolve) => setTimeout(() => resolve(userOf(token)), 1000))
    }
    return SHAPES[modes.shapeGetUser](userOf(token))
}
let userOf = (token) => {
    if (typeof token !== 'string') {
        return {}
    }
    if (token.startsWith('ext-')) {
        return JSON.parse(Buffer.from(token.slice(4), 'base64url').toString('utf8'))
    }
    if (token.startsWith('sys')) {
        return { id: 'id-for-admin', name: 'admin', email: 'admin@example.com', isAdmin: 'y' }
    }
    if (token.startsWith('app-sys')) {
        return { id: 'app:key-sys', name: 'key-sys', email: '', isAdmin: 'y', isApp: 'y' }
    }
    if (token.startsWith('member')) {
        return { id: 'id-for-peter', name: 'peter', email: 'peter@example.com', isAdmin: 'n' }
    }
    return {}
}
//shapeOf: KINDS 之值自為 Promise 者(hang、slow)不再包形狀
let shapeOf = (shape, v) => ((v instanceof Promise) ? v : SHAPES[shape](v))
let verifyClientUser = () => {
    counts.verifyClient++
    return shapeOf(modes.shapeVerifyClient, KINDS[modes.verifyClient]())
}
let verifyAppUser = () => {
    counts.verifyApp++
    return shapeOf(modes.shapeVerifyApp, KINDS[modes.verifyApp]())
}

let inst = WWebPerm(WOrmFault, dir, 'wperm', getUserByToken, verifyClientUser, verifyAppUser, { ...opt, serverPort: port, logFd })
let server = await inst.getServer()

let cmds = {
    set: ({ kp }) => {
        modes = { ...modes, ...kp }
        return modes
    },
    counts: ({ reset }) => {
        let r = { ...counts }
        if (reset === true) {
            counts = mkZero()
        }
        return r
    },
    gate: ({ table, on }) => {
        let g = gates.get(table)
        if (on && g === undefined) {
            gates.set(table, mkGate())
            return 0
        }
        if (!on && g !== undefined) {
            gates.delete(table)
            g.resolve()
            return g.n
        }
        return g === undefined ? 0 : g.n
    },
    held: () => ({ tables: Object.fromEntries([...gates].map(([k, g]) => [k, g.n])) }),
    raw: ({ table, op, rows }) => kpRaw[table][op](rows),
    rows: ({ table }) => kpRaw[table].select(),
    table: () => server.table().map((r) => ({ method: r.method, path: r.path })),
}
process.on('message', async (m) => {
    let r = await cmds[m.cmd](m)
    process.send({ id: m.id, r })
})

await inst.ready()
console.log('READY')
