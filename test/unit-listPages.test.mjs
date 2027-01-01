//四個清單頁元件之行為(以真實之 Vue、store、mUI、mShare 執行元件之 computed 與 methods, 不掛載; 載入法見 test/tools/vueLoad.mjs)
//LP-001: 資料表為空時按新增 → 得到一列新列且標記未存修改, 不拋錯; 再新增一次為兩列; 其後之重算不洗掉新列
//LP-002: 資料表非空時按新增 → 沿用既有之表格設定物件(不重建表格), 列數加一
//LP-003: 欄寬取設定值之正數或正數字串, 其餘取預設(9 欄 × 12 種值)
//LP-004: 開啟編輯對話框後, 使用者關閉者不提示; 按下確定後之處理拋錯者以失敗訊息顯示(3 個直接編輯器)
//LP-005: 刪除前之確認框, 選否者不刪除亦不提示; 選是而刪除拋錯者以失敗訊息顯示(群組頁、權限頁)
//LP-006: 工具列按鈕不帶 WButtonCircle 沒有之屬性(textColor、textColorHover)
//LP-007: 統計頁之各事件系列只取該桶自有之計數, 桶內沒有該事件者為 0(事件名為原型鍵名或含 . 者亦同)
//LP-008: 群組頁之所屬使用者、權限頁之所屬群組, 只計現有之名稱且已啟用者(名稱為原型鍵名者亦同)
//LP-009: 群組頁之權限摘要、權限頁之管控對象摘要, 只計現有且已啟用之項
//LP-010: 開啟所屬使用者、所屬群組對話框: 帶入該列; 識別碼空白或查無者提示而不開啟
//LP-011: 所屬使用者、所屬群組對話框之列只含現有之名稱; 改為不使用者自其清單移除, 改為使用者加入
//LP-012: LabelItem 未給標題樣式者為空物件
//LP-013: showDialogFail 之回傳值: 使用者關閉對話框者為 false 且不提示, 其餘為 true 並提示一次
//LP-014: 已顯示之表其資料變為 0 列時給空列之表格設定(給 null 時表格不更新而留著舊列)
//LP-015: 兩個所屬對話框開框中來源表變為 0 列時亦同; 開框時即為 0 列者沒有表格設定
//LP-016: 唯一一項之名稱原樣代入摘要文字(含 $&、$$ 等代換樣式與 {n}、{nms} 者亦同)
//LP-017: 直接編輯器中名稱為空字串之列可刪除, 名稱非字串之勾選項略過
//LP-018: 依主鍵移除勾選列; 無字串主鍵與查無之勾選項略過
//LP-019: 兩個所屬對話框開框後其群組、權限被刪除者不存檔, 提示文字原樣代入名稱
//LP-020: 關聯標籤浮層標題之欄名原樣代入, 數量為項數
//跑法: npx mocha test/unit-listPages.test.mjs --timeout 30000
import assert from 'assert/strict'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import vueLoad, { setWindow } from './tools/vueLoad.mjs'
import showDialogFail from '../src/js/showDialogFail.mjs'

const projRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

//PAGES: 各頁之資料表、新列之鍵欄、欄寬 [欄, 設定鍵, 預設]
const PAGES = {
    LayoutContentTargets: { table: 'targets', key: 'id', widths: [['id', 'widthTargetId', 600], ['description', 'widthTargetDescription', 600]] },
    LayoutContentPemis: { table: 'pemis', key: 'name', widths: [['name', 'widthPemisName', 300], ['description', 'widthPemisDescription', 300]] },
    LayoutContentGrups: { table: 'grups', key: 'name', widths: [['name', 'widthGrupsName', 300], ['description', 'widthGrupsDescription', 300]] },
    LayoutContentUsers: { table: 'users', key: 'name', widths: [['name', 'widthUsersName', 200], ['email', 'widthUsersEmail', 300], ['description', 'widthUsersDescription', 300]] },
}

const row = (table, id, more = {}) => ({ id, order: 1, name: `n-${id}`, email: `${id}@example.com`, description: '', from: '', cgrups: '', cpemis: '', crules: '', isAdmin: 'n', isActive: 'y', userId: 's', timeCreate: 't', userIdUpdate: 's', timeUpdate: 't', ...more })


describe('unit-listPages (四個清單頁元件之行為)', function() {

    let kp = {}
    let vms = []
    let logOrig = console.log
    let logs = []
    let restoreWindow = () => {}

    before(async function() {
        this.timeout(60000)
        for (let name of Object.keys(PAGES)) {
            kp[name] = await vueLoad(name)
        }
        restoreWindow = setWindow()
    })

    after(function() {
        restoreWindow()
    })

    beforeEach(function() {
        logs = []
        console.log = (...args) => logs.push(args.map(String).join(' '))
    })

    afterEach(function() {
        console.log = logOrig
        for (let vm of vms) {
            vm.$destroy()
        }
        vms = []
    })

    //open: 以指定之各表資料與設定建立元件, 切為編輯模式並觸發草稿建立; alerts 為顯示過之訊息
    let open = (name, tables = {}, proto = {}) => {
        let { store, create } = kp[name]
        for (let t of ['targets', 'pemis', 'grups', 'users']) {
            store.commit(store.types.UpdateTableData, { tableName: t, data: tables[t] || [] })
        }
        store.commit(store.types.UpdateWebInfor, {})
        store.commit(store.types.UpdateSyncState, true)
        let alerts = []
        let vm = create({ $alert: (msg, opt) => alerts.push([msg, opt]), ...proto })
        vms.push(vm)
        vm.$dg = { ...vm.$dg }
        vm.isEditable = true
        assert.equal(vm.changeParams, '') //樣板讀取它以建立草稿
        return { vm, alerts }
    }

    for (let [name, { table, key, widths }] of Object.entries(PAGES)) {

        it(`LP-001 ${name}: 資料表為空時新增一列、再新增一列皆不拋錯, 列為新列且標記未存修改, 其後之重算不洗掉新列`, async function() {
            let { vm } = open(name)
            assert.equal(vm.opt, null, '前提: 空表時沒有表格設定')
            await vm.$nextTick()
            let bound = 0
            vm.bindEditing = () => {
                bound++
            }
            vm.addItem()
            assert.equal(vm.opt.rows.length, 1)
            assert.equal(vm.opt.rows[0]._isNew, true)
            assert.ok(typeof vm.opt.rows[0][key] === 'string' && vm.opt.rows[0][key] !== '')
            assert.equal(vm.isModified, true)
            await vm.$nextTick()
            assert.equal(bound, 1, '建立表格後綁定編輯結束之監聽一次')
            assert.equal(vm.changeParams, '')
            assert.equal(vm.opt.rows.length, 1, '重算後新列仍在')
            assert.equal(vm.isModified, true)
            let opt = vm.opt
            vm.addItem()
            assert.ok(vm.opt === opt, '第二次新增沿用同一表格設定物件')
            assert.equal(vm.opt.rows.length, 2)
            assert.notEqual(vm.opt.rows[0][key], vm.opt.rows[1][key], '兩新列之名稱不同')
        })

        it(`LP-002 ${name}: 資料表非空時新增沿用既有之表格設定物件, 新列在最前, 既有列不變`, function() {
            let { vm } = open(name, { [table]: [row(table, 'a1')] })
            let opt = vm.opt
            assert.ok(opt !== null)
            vm.addItem()
            assert.ok(vm.opt === opt, '不重建表格')
            assert.deepEqual(vm.opt.rows.map((r) => [r.id === 'a1', r._isNew]), [[false, true], [true, undefined]])
        })

        it(`LP-003 ${name}: 欄寬取設定值之正數或正數字串, 其餘取預設`, function() {
            let { vm } = open(name, { [table]: [row(table, 'a1')] })
            for (let [v, want] of [['250', 250], [250, 250], ['120.5', 120.5], ['', null], [undefined, null], [null, null], [0, null], ['0', null], [-5, null], ['abc', null], [Infinity, null], [true, null]]) {
                for (let [, k] of widths) {
                    vm[k] = v
                }
                vm.genOpt()
                for (let [col, k, def] of widths) {
                    assert.equal(vm.opt.kpHeadWidth[col], want === null ? def : want, `${k}=${String(v)}`)
                }
            }
        })

    }

    //對話框之 reject 值取自各元件(關閉、取消、按否)
    let failText = 'anUnexpectedErrorOccurred' //未載入語系文字時 $t 回傳鍵名

    for (let [name, table, method, dialog] of [
        ['LayoutContentUsers', 'users', 'showVeCgrupsById', 'showVeCgrups'],
        ['LayoutContentGrups', 'grups', 'showVeCpemisById', 'showVeCpemis'],
        ['LayoutContentPemis', 'pemis', 'showVeCrulesById', 'showVeCrules'],
    ]) {
        it(`LP-004 ${name}.${method}: 使用者關閉編輯器不提示; 編輯結果回填時拋錯則顯示失敗訊息, 診斷不含資料內容`, async function() {
            let { vm, alerts } = open(name, { [table]: [row(table, 'a1')] })
            vm.$dg[dialog] = () => Promise.reject('close window')
            vm[method]('a1')
            await new Promise((resolve) => setTimeout(resolve, 5))
            assert.deepEqual(alerts, [])
            vm.$dg[dialog] = () => Promise.resolve('')
            vm.refresh = () => {
                throw new Error('secret-content')
            }
            vm[method]('a1')
            await new Promise((resolve) => setTimeout(resolve, 5))
            assert.deepEqual(alerts, [[failText, { type: 'error' }]])
            assert.ok(logs.some((l) => l.startsWith('dialog process failed')), '須有診斷')
            assert.ok(!logs.join('\n').includes('secret-content'))
        })
    }

    for (let [name, table, holders] of [
        ['LayoutContentGrups', 'grups', { users: [row('users', 'u1', { cgrups: '{"n-a1":{"mode":"OR","isActive":"y"}}' })] }],
        ['LayoutContentPemis', 'pemis', { grups: [row('grups', 'g1', { cpemis: '{"n-a1":{"mode":"OR","isActive":"y"}}' })] }],
    ]) {
        it(`LP-005 ${name}.deleteItemsCheck: 確認框選否不刪除亦不提示; 選是則刪除; 刪除拋錯則顯示失敗訊息`, async function() {
            let data = { [table]: [row(table, 'a1'), row(table, 'a2')], ...holders }
            let run = async (dialog) => {
                let { vm, alerts } = open(name, data)
                let asked = 0
                vm.$dg.showCheckYesNo = () => {
                    asked++
                    return dialog(vm)
                }
                vm.itemsCheck = [{ data: vm.opt.rows[0] }]
                vm.deleteItemsCheck()
                await new Promise((resolve) => setTimeout(resolve, 5))
                assert.equal(asked, 1, '前提: 有引用者, 須先確認')
                return { vm, alerts }
            }
            let r = await run(() => Promise.reject('close'))
            assert.deepEqual([r.alerts, r.vm.opt.rows.length], [[], 2])
            r = await run(() => Promise.resolve())
            assert.deepEqual([r.alerts, r.vm.opt.rows.map((v) => v.id)], [[], ['a2']])
            r = await run((vm) => {
                vm.opt = null //使刪除之寫入拋錯
                return Promise.resolve()
            })
            assert.deepEqual(r.alerts, [[failText, { type: 'error' }]])
        })
    }

    it('LP-006 清單頁之樣板不帶 WButtonCircle 所沒有之屬性 textColor、textColorHover(底線起首者為刻意停用, 不計)', function() {
        let props = /props:\s*\{([\s\S]*?)\n {4}\},/.exec(fs.readFileSync(path.join(projRoot, 'node_modules/w-component-vue/src/components/WButtonCircle.vue'), 'utf8'))[1]
        assert.ok(/\biconColor:/.test(props) && !/\btextColor/.test(props), '前提: 該元件無文字色屬性')
        for (let name of Object.keys(PAGES)) {
            let c = fs.readFileSync(path.join(projRoot, 'src/components', `${name}.vue`), 'utf8')
            let bs = [...c.matchAll(/<WButtonCircle\b[\s\S]*?<\/WButtonCircle>/g)].map((m) => m[0])
            assert.ok(bs.length >= 5, `${name} 之按鈕數`)
            assert.deepEqual(bs.filter((b) => /[\s:]textColor(Hover)?=/.test(b)).length, 0, name)
        }
    })

    it('LP-007 LayoutContentStaInfor: 各事件系列之值只取該桶自有之計數, 桶內沒有該事件者為 0', async function() {
        let { create } = await vueLoad('LayoutContentStaInfor')
        let vm = create()
        vms.push(vm)
        //以 JSON 剖析造出自有之 __proto__ 鍵(同後端回覆經序列化後之形狀)
        vm.freqEvent = JSON.parse('[{"time":"2026-01-01","data":{"count":3,"a":3}},{"time":"2026-01-02","data":{"count":26,"constructor":5,"__proto__":6,"toString":7,"a.b":8}}]')
        assert.deepEqual([...vm.allEvents], ['__proto__', 'a', 'a.b', 'constructor', 'toString'])
        let want = [['count', [3, 26]], ['a', [3, 0]], ['constructor', [0, 5]], ['__proto__', [0, 6]], ['toString', [0, 7]], ['a.b', [0, 8]]]
        let opt = vm.genOpt('t', vm.freqEvent, want.map(([k]) => k))
        assert.deepEqual(opt.series.map((s) => s.data), want.map(([, v]) => v))
    })

    //LP-008 ~ LP-011 用: on／off 為關聯值; 名稱與識別碼含原型鍵名, gone 為表內沒有者; 帶筆數之文字以固定樣式代替, 其餘回鍵名
    let on = { mode: 'OR', isActive: 'y' }
    let off = { mode: 'OR', isActive: 'n' }
    let fmt = { $t: (k) => ['grupBlngRnderUsers', 'pemiBlngRnderGrups', 'grupRnderCpemisHasNPermissions', 'pemiRnderCrulesHasNRule'].includes(k) ? '{n}|{nms}' : k }
    let named = (table) => [row(table, 'a1'), row(table, 'a2', { name: 'constructor' }), row(table, 'a3', { name: 'toString' })]

    for (let [name, table, holder, col, kpUse, list, item, noText] of [
        ['LayoutContentGrups', 'grups', 'users', 'cgrups', 'kpUseGrupUser', 'us', 'user', 'grupBlngRnderNoUser'],
        ['LayoutContentPemis', 'pemis', 'grups', 'cpemis', 'kpUsePemiGrup', 'gs', 'grup', 'pemiBlngRnderNoGrup'],
    ]) {
        it(`LP-008 ${name}: 各列之所屬者只計現有之名稱且已啟用者`, function() {
            let { vm } = open(name, {
                [table]: named(table),
                [holder]: [
                    row(holder, 'h1', { [col]: JSON.stringify({ 'n-a1': on, 'constructor': on, 'gone': on }) }),
                    row(holder, 'h2', { [col]: JSON.stringify({ 'n-a1': on, 'constructor': off }) }),
                ],
            }, fmt)
            assert.deepEqual(Object.keys(vm[kpUse]).sort(), ['constructor', 'n-a1'])
            let belong = table === 'grups' ? 'belongUsers' : 'belongGrups'
            assert.deepEqual(vm.opt.rows.map((r) => [r.name, r[list].map((v) => v[item].name), r[belong]]), [
                ['n-a1', ['n-h1', 'n-h2'], '2|'],
                ['constructor', ['n-h1'], '1|(n-h1)'],
                ['toString', [], noText],
            ])
        })
    }

    for (let [name, table, method, kNone, one, k1] of [
        ['LayoutContentGrups', 'pemis', 'getCpemisText', 'grupRnderCpemisNoPermission', '1|(n-a1)', 'n-a1'],
        ['LayoutContentPemis', 'targets', 'getCrulesText', 'pemiRnderCrulesNoRule', '1|', 'a1'],
    ]) {
        it(`LP-009 ${name}.${method}: 只計現有且已啟用之項, 無者與無法解讀者顯示無`, function() {
            let rows = [row(table, 'a1'), row(table, 'constructor', { name: 'constructor' }), row(table, 'toString', { name: 'toString' })]
            let { vm } = open(name, { [table]: rows }, fmt)
            let text = (kp) => vm[method](typeof kp === 'string' ? kp : JSON.stringify(kp))
            assert.equal(text({ [k1]: on, constructor: on, toString: off, gone: on }), '2|')
            assert.equal(text({ [k1]: on, gone: on }), one)
            for (let kp of [{ gone: on }, { [k1]: off }, {}, '', 'x{']) {
                assert.equal(text(kp), kNone, JSON.stringify(kp))
            }
        })
    }

    for (let [name, table, method, dialog, key] of [
        ['LayoutContentGrups', 'grups', 'showVeGrupBlngUsersById', 'showVeGrupBlngUsers', 'grup'],
        ['LayoutContentPemis', 'pemis', 'showVePemiBlngGrupsById', 'showVePemiBlngGrups', 'pemi'],
    ]) {
        it(`LP-010 ${name}.${method}: 帶入該列開啟對話框; 識別碼空白或查無者提示而不開啟`, async function() {
            let { vm, alerts } = open(name, { [table]: [row(table, 'a1'), row(table, 'a2')] })
            let got = []
            vm.$dg[dialog] = (opt) => {
                got.push([opt.isEditable, opt[key].id])
                return Promise.reject('close window')
            }
            vm[method]('a2')
            await new Promise((resolve) => setTimeout(resolve, 5))
            assert.deepEqual([got, alerts], [[[true, 'a2']], []])
            vm[method]('')
            vm[method]('zz')
            assert.equal(got.length, 1)
            assert.deepEqual(alerts.map((v) => v[1]), [{ type: 'error' }, { type: 'error' }])
            assert.notEqual(alerts[0][0], alerts[1][0])
        })
    }

    for (let [name, table, holder, col, key, names] of [
        ['VeGrupBlngUsers', 'grups', 'users', 'cgrups', 'grup', 'grupsNames'],
        ['VePemiBlngGrups', 'pemis', 'grups', 'cpemis', 'pemi', 'pemisNames'],
    ]) {
        it(`LP-011 ${name}: 各列只含現有之名稱; 改為不使用者移除本項, 改為使用者加入本項, 其餘項不變`, async function() {
            let { store, create } = await vueLoad(name)
            let holders = [
                row(holder, 'h1', { [col]: JSON.stringify({ 'n-a1': on, 'constructor': { mode: 'AND', isActive: 'y' }, 'gone': on }) }),
                row(holder, 'h2', { [col]: JSON.stringify({ 'n-a1': off, 'toString': on }) }),
            ]
            store.commit(store.types.UpdateTableData, { tableName: table, data: named(table) })
            store.commit(store.types.UpdateTableData, { tableName: holder, data: holders })
            let vm = create()
            vms.push(vm)
            let show = (rows) => rows.map((r) => [r.id, r[names].split(' ').filter((s) => s !== '').sort(), r.enable, r.mode])
            assert.deepEqual(show(vm.genItems({ name: 'constructor' }, holders)), [['h1', ['constructor', 'n-a1'], 'y', 'AND'], ['h2', ['toString'], 'n', 'OR']])
            vm[key] = { id: 'a1', name: 'n-a1' }
            vm.opt = { rows: vm.genItems(vm[key], holders) }
            assert.deepEqual(show(vm.opt.rows), [['h1', ['constructor', 'n-a1'], 'y', 'OR'], ['h2', ['toString'], 'n', 'OR']])
            vm.refresh = () => {}
            vm.opt.rows[0].enable = 'n'
            vm.opt.rows[1].enable = 'y'
            vm.revRows()
            assert.deepEqual(show(vm.opt.rows), [['h1', ['constructor'], 'n', 'OR'], ['h2', ['n-a1', 'toString'], 'y', 'OR']])
        })
    }

    it('LP-012 LabelItem: 未給標題樣式者為空物件', async function() {
        let { create } = await vueLoad('Common/LabelItem')
        let vm = create()
        vms.push(vm)
        assert.deepEqual(vm.titleStyle, {})
    })

    it('LP-013 showDialogFail: 使用者關閉對話框者回 false 且不提示, 其餘回 true 並提示一次', function() {
        for (let [err, want] of [['close window', false], [new Error('x'), true], ['other', true], [undefined, true]]) {
            let alerts = []
            let r = showDialogFail({ $alert: (...args) => alerts.push(args), $t: (k) => k }, err)
            assert.equal(r, want, String(err))
            assert.deepEqual(alerts, want ? [[failText, { type: 'error' }]] : [])
        }
    })

    //commitTable: 以推播之形式(整表新陣列)更新 store 之某表
    let commitTable = (store, tableName, data) => store.commit(store.types.UpdateTableData, { tableName, data })

    for (let [name, { table }] of Object.entries(PAGES)) {

        it(`LP-014 ${name}: 已顯示之表其資料變為 0 列時改給空列之表格設定(舊列不殘留), 資料再出現時照常顯示`, async function() {
            let { vm, alerts } = open(name, { [table]: [row(table, 'a1'), row(table, 'a2')] })
            let { store } = kp[name]
            await vm.$nextTick()
            let bound = 0
            vm.bindEditing = () => {
                bound++
            }
            let push = async (ids) => {
                commitTable(store, table, ids.map((id) => row(table, id)))
                assert.equal(vm.changeParams, '')
                await vm.$nextTick()
                return vm.opt === null ? null : vm.opt.rows.map((r) => r.id)
            }
            assert.deepEqual(vm.opt.rows.map((r) => r.id), ['a1', 'a2'])
            assert.deepEqual(await push([]), [], '給 null 時表格不更新而留著舊列')
            assert.deepEqual(await push([]), [], '持續為 0 列者仍為空列')
            assert.deepEqual(await push(['a3']), ['a3'])
            assert.deepEqual([vm.isModified, alerts], [false, []])
            assert.ok(bound >= 1, '前提: 表格設定重建後有重新綁定')
        })

        it(`LP-018 ${name}.deleteItems: 依主鍵移除勾選列並保留其餘列之次序; 無字串主鍵與查無之勾選項略過而不拋錯`, async function() {
            let { vm, alerts } = open(name, { [table]: ['a1', 'a2', 'x', 'a3', 'a4'].map((id) => row(table, id)) })
            vm.deleteItems([{ data: { id: 'a3' } }, { data: { id: '' } }, { data: {} }, {}, { data: { id: 5 } }, { data: null }, { data: { id: 'zz' } }, { data: { id: 'a1' } }, { data: { id: 'a1' } }])
            await new Promise((resolve) => setTimeout(resolve, 5))
            assert.deepEqual(vm.opt.rows.map((r) => r.id), ['a2', 'x', 'a4'])
            assert.deepEqual([vm.isModified, vm.itemsCheck, alerts], [true, [], []])
        })

    }

    for (let [name, table, holder, key] of [
        ['VeGrupBlngUsers', 'grups', 'users', 'grup'],
        ['VePemiBlngGrups', 'pemis', 'grups', 'pemi'],
    ]) {
        it(`LP-015 ${name}: 開框中來源表變為 0 列時改給空列之表格設定; 開框時即為 0 列者沒有表格設定`, async function() {
            let { store, create } = await vueLoad(name)
            commitTable(store, table, [row(table, 'a1')])
            commitTable(store, holder, [row(holder, 'h1')])
            let vm = create()
            vms.push(vm)
            vm.bindEditing = () => {}
            let show = () => {
                vm.show({ isEditable: true, [key]: row(table, 'a1') }).catch(() => {})
            }
            show()
            assert.deepEqual(vm.opt.rows.map((r) => r.id), ['h1'])
            commitTable(store, holder, [])
            vm.rebuildDialog()
            assert.ok(vm.opt !== null, '給 null 時表格不更新而留著舊列')
            assert.deepEqual(vm.opt.rows, [])
            vm.rebuildDialog()
            assert.deepEqual(vm.opt.rows, [], '持續為 0 列者仍為空列')
            commitTable(store, holder, [row(holder, 'h2')])
            vm.rebuildDialog()
            assert.deepEqual(vm.opt.rows.map((r) => r.id), ['h2'])
            commitTable(store, holder, [])
            show()
            assert.equal(vm.opt, null, '重新開框為新的表格, 0 列者顯示無資料')
        })
    }

    //LP-016: 名稱含 String.replace 之代換樣式、佔位符、空字串者
    let oddNames = ['A$&B', 'a$$b', 'x$\'y', 'p$`q', '$1', '{n}', '{nms}', '<b>c</b>', '一般名稱']
    let tplOf = (ks) => ({ $t: (k) => ks.includes(k) ? '{n}|{nms}' : k })

    for (let [name, table, holder, col, belong, textKey] of [
        ['LayoutContentGrups', 'grups', 'users', 'cgrups', 'belongUsers', 'grupBlngRnderUsers'],
        ['LayoutContentPemis', 'pemis', 'grups', 'cpemis', 'belongGrups', 'pemiBlngRnderGrups'],
    ]) {
        it(`LP-016 ${name}.${belong}: 唯一所屬者之名稱原樣顯示(含代換樣式與佔位符者亦同)`, function() {
            for (let s of oddNames) {
                let { vm } = open(name, {
                    [table]: [row(table, 'a1')],
                    [holder]: [row(holder, 'h1', { name: s, [col]: JSON.stringify({ 'n-a1': on }) })],
                }, tplOf([textKey]))
                assert.deepEqual(vm.opt.rows.map((r) => r[belong]), [`1|(${s})`])
            }
        })
    }

    for (let [name, table, method, textKey, more] of [
        ['LayoutContentGrups', 'pemis', 'getCpemisText', 'grupRnderCpemisHasNPermissions', []],
        ['LayoutContentUsers', 'grups', 'getCgrupsText', 'userRnderCgrupsHasNGroups', [['', '1|("")']]],
    ]) {
        it(`LP-016 ${name}.${method}: 唯一啟用項之名稱原樣顯示(含代換樣式與佔位符者亦同)`, function() {
            for (let [s, want] of [...oddNames.map((v) => [v, `1|(${v})`]), ...more]) {
                let { vm } = open(name, { [table]: [row(table, 'a1', { name: s })] }, tplOf([textKey]))
                assert.equal(vm[method](JSON.stringify({ [s]: on })), want)
            }
        })
    }

    for (let name of ['VeCgrups', 'VeCpemis']) {
        it(`LP-017 ${name}.deleteItemsCheck: 名稱為空字串之勾選列可刪除; 名稱非字串之勾選項略過`, async function() {
            let { create } = await vueLoad(name)
            let vm = create()
            vms.push(vm)
            let run = (names, checked) => {
                vm.opt = { rows: names.map((s) => ({ name: s })) }
                vm.isModified = false
                vm.itemsCheck = checked
                vm.deleteItemsCheck()
                return [vm.opt.rows.map((r) => r.name), vm.isModified, vm.itemsCheck]
            }
            assert.deepEqual(run(['', 'A', 'B'], [{ data: { name: '' } }]), [['A', 'B'], true, []])
            assert.deepEqual(run(['', 'A', 'B'], [{ data: { name: 'B' } }, { data: { name: '' } }]), [['A'], true, []])
            assert.deepEqual(run(['', 'A'], [{ data: {} }, {}, { data: { name: null } }, { data: { name: 5 } }])[0], ['', 'A'])
            assert.deepEqual(run(['', 'A'], []), [['', 'A'], false, []], '未勾選者不動作')
        })
    }

    it('LP-018 VeCrules.deleteItemsCheck: 依主鍵移除勾選列並保留其餘列之次序; 無字串主鍵與查無之勾選項略過而不拋錯', async function() {
        let { create } = await vueLoad('VeCrules')
        let vm = create()
        vms.push(vm)
        vm.opt = { rows: ['a1', 'a2', 'x', 'a3', 'a4'].map((id) => ({ id })) }
        vm.itemsCheck = [{ data: { id: 'a3' } }, { data: { id: '' } }, { data: {} }, {}, { data: { id: 5 } }, { data: null }, { data: { id: 'zz' } }, { data: { id: 'a1' } }]
        vm.deleteItemsCheck()
        assert.deepEqual([vm.opt.rows, vm.isModified, vm.itemsCheck], [[{ id: 'a2' }, { id: 'x' }, { id: 'a4' }], true, []])
    })

    for (let [name, table, holder, key, textKey] of [
        ['VeGrupBlngUsers', 'grups', 'users', 'grup', 'relSubjectChangedGrup'],
        ['VePemiBlngGrups', 'pemis', 'grups', 'pemi', 'relSubjectChangedPemi'],
    ]) {
        it(`LP-019 ${name}.doSave: 開框後所屬之群組或權限已被刪除者不存檔, 提示文字原樣代入其名稱(取不到者為空字串), 提示框關閉後流程才結束`, async function() {
            let { store, create } = await vueLoad(name)
            for (let [s, bSubject] of [...oddNames.map((v) => [v, true]), ['', false]]) {
                let r = row(table, 'a1', { name: s })
                commitTable(store, table, [r])
                commitTable(store, holder, [row(holder, 'h1')])
                let msgs = []
                let closes = [] //各提示框之關閉函數
                let saved = 0
                let vm = create({ $t: (k) => k === textKey ? '[{name}]' : k, $fapi: { updateUsers: () => saved++, updateGrups: () => saved++ } })
                vms.push(vm)
                vm.$dg = {
                    showCheckYes: (msg) => {
                        msgs.push(msg)
                        return new Promise((resolve) => closes.push(resolve))
                    },
                }
                vm.bindEditing = () => {}
                vm.show({ isEditable: true, [key]: r }).catch(() => {})
                commitTable(store, table, [])
                if (!bSubject) {
                    vm.subject = null
                }
                let bEnd = false
                let pm = vm.doSave().then(() => {
                    bEnd = true
                })
                await new Promise((resolve) => setImmediate(resolve))
                assert.deepEqual([closes.length, bEnd], [1, false], '提示框未關閉前流程未結束(送出之占位不先釋放)')
                closes[0]()
                await pm
                assert.deepEqual([msgs, saved], [[`[${s}]`], 0], s)
            }
        })
    }

    it('LP-020 RelationChips.usePopupTitle: 欄名原樣代入, 數量為項數', async function() {
        let { create } = await vueLoad('RelationChips')
        let vm = create({ $t: (k) => k === 'chipsPopupTitle' ? '{title}|{n}' : k })
        vms.push(vm)
        assert.equal(vm.usePopupTitle, '|0')
        vm.popupTitle = 'A$&B'
        vm.items = [{ name: 'g1' }, { name: 'g2' }]
        assert.equal(vm.usePopupTitle, 'A$&B|2')
    })

})
