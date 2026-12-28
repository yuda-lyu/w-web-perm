//api-accessRoute／api-editModeSave 之子行程: 以真 WWebPerm(真 w-serv-orm、真 w-serv-hapi／webdata、真 srLog 落檔)起一個獨立後端, 建構選項由測試給, 三個注入函數之回傳由測試以 IPC 指定.
//用法: 由 test/tools/routeBackend.mjs 以 spawn(stdio 含 'ipc')起動; argv[2] 為 JSON { dir, logFd, port, opt }. 目前目錄由測試指定(輔助程式給無 dist/ 之暫存夾: 不寫專案之 dist/index.html 與 tableTags 檔)
//
//權杖(getUserByToken): 'sys' 起頭 → id-for-admin(系統管理者); 'app-sys' 起頭 → 系統服務用途之應用系統; 'member' 起頭 → id-for-peter(在表、啟用、非系統管理者); 其餘 → {}(無效)
//注入函數之回傳: 每個函數各有一個 mode, 預設 'normal'(getUserByToken 依上列; verify* 回 true). verify* 另有 KINDS 各值; 三者皆有 'hang'(不落定)與 'slow'(1 秒後照常)
//IPC: { id, cmd } → { id, r }:
//  set     { kp: { getUser, verifyClient, verifyApp, usersSelectFailAt } } 指定 mode 與 users 表 select 之故障次序; 回目前之值
//  counts  回三個函數被呼叫與 users 表被 select 之次數(自上次 reset 起); reset 為 true 者讀後歸零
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

let modes = { getUser: 'normal', verifyClient: 'normal', verifyApp: 'normal', usersSelectFailAt: 0 }
let ZERO = { getUser: 0, verifyClient: 0, verifyApp: 0, usersSelect: 0 }
let counts = { ...ZERO }

//WOrmFault: 同 WOrmLmdb, 唯 users 表之第 usersSelectFailAt 次 select(自上次 reset 起算, 0 為不注入)拋錯
function WOrmFault(o) {
    let ee = WOrmLmdb(o)
    if (o.cl === 'users') {
        let sel = ee.select
        ee.select = async (...a) => {
            counts.usersSelect++
            if (counts.usersSelect === modes.usersSelectFailAt) {
                throw Object.assign(new Error('SYNTH-DB-FAIL { email: "leak@example.com" }'), { code: 11000 })
            }
            return await sel.apply(ee, a)
        }
    }
    return ee
}

let getUserByToken = async (token) => {
    counts.getUser++
    if (modes.getUser === 'hang') {
        return await new Promise(() => {})
    }
    if (modes.getUser === 'slow') { //1 秒後照常反查
        await new Promise((resolve) => setTimeout(resolve, 1000))
    }
    if (typeof token !== 'string') {
        return {}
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
let verifyClientUser = async () => {
    counts.verifyClient++
    return await KINDS[modes.verifyClient]()
}
let verifyAppUser = async () => {
    counts.verifyApp++
    return await KINDS[modes.verifyApp]()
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
            counts = { ...ZERO }
        }
        return r
    },
    table: () => server.table().map((r) => ({ method: r.method, path: r.path })),
}
process.on('message', (m) => {
    process.send({ id: m.id, r: cmds[m.cmd](m) })
})

await inst.ready()
console.log('READY')
