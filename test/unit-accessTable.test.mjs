//授權對照表(test/tools/accessTable.mjs)與 server/WWebPerm.mjs 實際開放者逐一相符(規則帳本 R-ACCESS-01; 跨套件規格〈服務端之檢測原則〉; spec/設計要點與取捨.md ADR-054)
//
//規格句:
//  AT-1 每一條 hapi 路由(方法、路徑、存取宣告、所用之驗證函數)、每一個可由前端呼叫之函數(名稱、函數內依序所做之檢查)、每一個表操作與公開之系統函數, 皆列於對照表且相符; 任一方多出或缺少即不通過
//  AT-2 讀取函數讀不出者(計算鍵、展開、非字面值、路由寫在陣列以外)不得靜默略過
//  AT-3 對照表每一項皆有行為測試: api-callerMatrix 以各種呼叫者逐格驗, 其入口清單須含表內每一項
//
//輸入空間: 開放者 {路由 4, 函數 7, 表操作 4, 公開系統函數 1} × 變動 {多一項, 少一項, 內容改變} ＋ 讀不出之寫法 5 種. 刻意不測: 框架自身路由之靜態核對(路由由框架註冊, 由 api-accessRoute 以執行中伺服器之路由表核對)
//跑法: npx mocha test/unit-accessTable.test.mjs --timeout 30000
import assert from 'assert/strict'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import ds from '../src/schema/index.mjs'
import { ROUTES, FRAMEWORK_ROUTES, FUNCS, TABLE_FUNCS, SYS_FUNCS_PUBLIC, readAccess, diffAccess } from './tools/accessTable.mjs'

const projRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const TABLES = Object.keys(ds)
const code = fs.readFileSync(path.join(projRoot, 'server', 'WWebPerm.mjs'), 'utf8').replace(/\r\n/g, '\n')


//edit: 將原始碼內恰出現一次之 from 換成 to(供負向對照)
let edit = (from, to) => {
    assert.equal(code.split(from).length - 1, 1, `負向對照之錨點須恰出現一次: ${from}`)
    return code.replace(from, () => to)
}


describe('unit-accessTable (授權對照表與實際開放者逐一相符, R-ACCESS-01)', function() {

    it('ACC-001 server/WWebPerm.mjs 之路由、函數、表操作、公開系統函數與對照表相符', function() {
        let r = readAccess(code, TABLES)
        assert.deepEqual(diffAccess(r), [])
        //讀到之數量(防讀取函數失效而兩方皆空)
        assert.deepEqual([r.routes.length, r.funcs.length, r.tableFuncs.length, r.sysFuncsPublic.length, r.extraRoutes], [4, 7, 4, 1, 0])
        assert.deepEqual([ROUTES.length, FUNCS.length, TABLE_FUNCS.length, SYS_FUNCS_PUBLIC.length], [4, 7, 4, 1])
    })

    it('ACC-002 負向對照: 多一項、少一項或內容改變者各得對應之差異', function() {
        let cases = [
            ['多一條路由', edit('    let apis = [\n', '    let apis = [\n        { method: \'GET\', gate: \'public\', path: \'/api/new\', handler: async () => \'x\' },\n'), /路由 開放而對照表未列: .*\/api\/new/],
            ['路由改路徑', edit('path: \'/api/getPerm\',', 'path: \'/api/getPerm2\','), /路由 對照表所列而實際沒有: .*"\/api\/getPerm"/],
            ['路由改方法', edit('method: \'POST\',', 'method: \'GET\','), /路由 開放而對照表未列: .*"GET","path":"\/syncAndReplaceTabs"/],
            ['路由換驗證函數', edit('await getAndVerifyClientUser(token, \'getPerm\')', 'await getTokenUser(token)'), /路由 開放而對照表未列: .*"path":"\/api\/getPerm","gate":"public","guards":\[\]/],
            ['同步路由之驗證移除', edit('await getAndVerifyAppUser(token, \'syncAndReplaceTabs\')', '{}'), /路由 開放而對照表未列: .*"path":"\/syncAndReplaceTabs","gate":"public","guards":\[\]/],
            ['多一個函數', edit('        kpFunExt: {', '        kpFunExt: {\n            dropAll: async () => 1,'), /函數 開放而對照表未列: .*dropAll/],
            ['寫入函數少一道檢查', edit('let recheck = await requireAdmin(userId, \'updateGrups\')', 'let recheck = null'), /函數 開放而對照表未列: .*"updateGrups","checks":\["requireEditable"\]/],
            ['多一種表操作', edit('methodsExec: [\'select\'],', 'methodsExec: [\'select\', \'insert\'],'), /表操作 開放而對照表未列: users\.insert/],
            ['多公開一個系統函數', edit('sysFuncsPublic: [\'[sys:getFuncList]\'],', 'sysFuncsPublic: [\'[sys:getFuncList]\', \'[sys:polling]\'],'), /公開之系統函數 開放而對照表未列: \[sys:polling\]/],
            ['路由加在陣列以外', edit('    let tableNamesExec = keys(ds)\n', '    let tableNamesExec = keys(ds)\n    apis.push({})\n'), /陣列以外另行加路由 1 處/],
            ['路由直接加在伺服器', edit('    let tableNamesExec = keys(ds)\n', '    let tableNamesExec = keys(ds)\n    server.route({})\n'), /陣列以外另行加路由 1 處/],
        ]
        for (let [label, c, re] of cases) {
            let d = diffAccess(readAccess(c, TABLES))
            assert.ok(d.some((s) => re.test(s)), `${label}: 應得差異 ${re}, 實得 ${JSON.stringify(d)}`)
        }
        //資料表多一個者, 其表操作亦須列入對照表
        assert.deepEqual(diffAccess(readAccess(code, [...TABLES, 'extra'])), ['表操作 開放而對照表未列: extra.select'])
    })

    it('ACC-003 讀不出之寫法一律拋錯, 不靜默略過', function() {
        let cases = [
            ['路由以展開併入', edit('    let apis = [\n', '    let apis = [\n        { ...x },\n'), /apis\[0\] has a computed or spread property/],
            ['路由為變數', edit('    let apis = [\n', '    let apis = [\n        x,\n'), /apis\[0\] is not an object literal/],
            ['函數以展開併入', edit('        kpFunExt: {', '        kpFunExt: {\n            ...more,'), /kpFunExt has a computed or spread property/],
            ['表操作清單為變數', edit('methodsExec: [\'select\'],', 'methodsExec: ms,'), /methodsExec is not an array literal/],
            ['改交另一個路由陣列', edit('        apis,\n', '        apis: other,\n'), /optWServHapiServer\.apis is not the variable apis/],
        ]
        for (let [label, c, re] of cases) {
            assert.throws(() => readAccess(c, TABLES), re, label)
        }
    })

    it('ACC-004 對照表每一項皆在 api-callerMatrix 之入口清單內(行為由該檔逐格驗)', function() {
        let mx = fs.readFileSync(path.join(projRoot, 'test', 'api-callerMatrix.test.mjs'), 'utf8')
        let names = [
            ...ROUTES.map((r) => r.path),
            ...FRAMEWORK_ROUTES.filter((r) => r.level === 'admin' && r.path !== '/api/main').map((r) => r.path),
            ...TABLE_FUNCS.map((f) => f.name),
            ...FUNCS.map((f) => f.name),
        ]
        let miss = names.filter((s) => !mx.includes(s))
        //同步端點之網址由 api-setup 之 urlSync 組成, 該檔以 urlSync 呼叫
        assert.deepEqual(miss.filter((s) => s !== '/syncAndReplaceTabs'), [])
        assert.ok(/\burlSync\(/.test(mx) || mx.includes('/syncAndReplaceTabs'), '同步端點須有呼叫者矩陣')
    })

})
