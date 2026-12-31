//畫面唯讀者後端亦拒絕寫入之判準(server/editMode.mjs; 規則帳本 R-EDITMODE-01; spec/設計要點與取捨.md ADR-054)
//
//規格句:
//  EM-1 清單頁為唯讀者, 為該頁之 showModeEdit* 與 modeEdit* 皆不是 'y', 且(使用者頁)modeEditUsers 不是 'for:grups'
//  EM-2 前端顯示編輯開關與進入編輯狀態之條件, 與後端之判準逐格相同(兩鍵 × 'y'、'n'、未給、其他值 × 四頁, 另含 'for:grups')
//  EM-3 寫入函數可由哪些頁之畫面送出, 與前端之呼叫處全集相同; 能送出該函數之頁皆唯讀者才拒絕, 任一可編輯者(不論由哪一鍵開放)不拒絕
//  EM-4 拒絕之語系鍵 saveTableReadOnly 於 eng、cht 皆有文字
//
//輸入空間: 頁 4 × showMode 值 × mode 值(各為 'y'、'n'、''、未給、null、true、'Y'、'for:grups'、1; 9 × 9 = 81) = 324 格, 前端與後端各算一次;
//  函數 4 × 四頁可否編輯之全部組合 16 × 開放之鍵 2(showModeEdit*、modeEdit*)= 128 格; 只一頁為 'for:grups' × 函數 4 = 16 格; 非所列之函數名 5 種. 刻意不測: 畫面本身之顯示(e2e 之唯讀與編輯案例), 實際拒絕與零寫入(api-editModeSave)
//跑法: npx mocha test/unit-editMode.test.mjs --timeout 30000
import assert from 'assert/strict'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import get from 'lodash-es/get.js'
import createFuncEditable, { isPageEditable, SAVE_PAGES, PICK_KEYS } from '../server/editMode.mjs'
import procLang from '../server/procLang.mjs'

const projRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const PAGES = { targets: 'Targets', pemis: 'Pemis', grups: 'Grups', users: 'Users' } //頁名 → 元件與設定鍵之字尾
const VALUES = ['y', 'n', '', undefined, null, true, 'Y', 'for:grups', 1]

let readSrc = (rel) => fs.readFileSync(path.join(projRoot, rel), 'utf8').replace(/\r\n/g, '\n')
let show = (v) => v === undefined ? 'undefined' : JSON.stringify(v)


//frontOf: 自清單頁元件取出設定 showIsEditable 與 isEditable 之敘述, 作成 (webInfor) => 使用者能否編輯(顯示開關, 或已為編輯狀態)
//  敘述以原文執行(不另抄一份條件), 起訖以錨點各恰出現一次確認
let frontOf = (page) => {
    let nm = PAGES[page]
    let code = readSrc(`src/components/LayoutContent${nm}.vue`)
    let m = code.match(new RegExp(`\\n( *)let showModeEdit${nm} = get\\(vo, 'webInfor\\.showModeEdit${nm}', ''\\)\\n[\\s\\S]*?\\n *vo\\.isEditable = [^\\n]*`, 'g'))
    assert.equal(m && m.length, 1, `LayoutContent${nm}.vue 之編輯模式敘述須恰一處`)
    assert.equal(code.split('vo.showIsEditable = ').length - 1, 1, `LayoutContent${nm}.vue 之 vo.showIsEditable 指派須恰一處`)
    let run = new Function('vo', 'get', m[0]) //eslint-disable-line no-new-func
    return (webInfor) => {
        let vo = { webInfor }
        run(vo, get)
        return vo.showIsEditable || vo.isEditable
    }
}


describe('unit-editMode (畫面唯讀者後端亦拒絕寫入之判準, R-EDITMODE-01)', function() {

    it('EM-001 真值表: 只有 showMode 為 y、mode 為 y、或使用者頁之 mode 為 for:grups 者可編輯, 其餘(未給、空字串、他型、大寫)皆唯讀', function() {
        let n = { true: 0, false: 0 }
        for (let page of Object.keys(PAGES)) {
            for (let s of VALUES) {
                for (let m of VALUES) {
                    let want = s === 'y' || m === 'y' || (page === 'users' && m === 'for:grups')
                    let got = isPageEditable(page, s, m)
                    assert.equal(got, want, `${page} showMode=${show(s)} mode=${show(m)}`)
                    n[got]++
                }
            }
        }
        assert.deepEqual(n, { true: 17 * 4 + 8, false: 64 * 3 + 56 }) //每頁 81 格有 17 格為 y; 使用者頁另多 8 格 for:grups
    })

    it('EM-002 前端(清單頁元件之敘述原文)與後端之判準 324 格逐格相同', function() {
        let n = 0
        for (let page of Object.keys(PAGES)) {
            let front = frontOf(page)
            let nm = PAGES[page]
            for (let s of VALUES) {
                for (let m of VALUES) {
                    let webInfor = {}
                    if (s !== undefined) {
                        webInfor[`showModeEdit${nm}`] = s
                    }
                    if (m !== undefined) {
                        webInfor[`modeEdit${nm}`] = m
                    }
                    assert.equal(front(webInfor), isPageEditable(page, s, m), `${page} showMode=${show(s)} mode=${show(m)}`)
                    n++
                }
            }
        }
        assert.equal(n, 324)
    })

    it('EM-003 寫入函數之送出處全集: 前端 $fapi.updateXxx 恰六處, 各函數之頁與 SAVE_PAGES 相同', function() {
        //owner: 含送出處之元件 → 其可否編輯取自哪一頁. 兩個對話框由開啟它之頁傳入 isEditable
        let owner = {
            'LayoutContentTargets.vue': 'targets',
            'LayoutContentPemis.vue': 'pemis',
            'LayoutContentGrups.vue': 'grups',
            'LayoutContentUsers.vue': 'users',
            'VeGrupBlngUsers.vue': 'grups',
            'VePemiBlngGrups.vue': 'pemis',
        }
        let got = {}
        let nSite = 0
        let nFile = 0
        let walk = (rel) => {
            for (let d of fs.readdirSync(path.join(projRoot, rel), { withFileTypes: true })) {
                let r = `${rel}/${d.name}`
                if (d.isDirectory()) {
                    walk(r)
                }
                else if (/\.(vue|mjs|js)$/.test(d.name)) {
                    nFile++
                    for (let m of readSrc(r).matchAll(/\$fapi\s*(?:\.\s*(\w+)|\[)/g)) {
                        assert.ok(m[1] !== undefined, `${r}: 以計算鍵呼叫 $fapi 者無法靜態核對`)
                        if (/^update/.test(m[1])) {
                            nSite++
                            assert.ok(Object.hasOwn(owner, d.name), `${r}: 新的送出處, 須登記其可否編輯取自哪一頁`)
                            got[m[1]] = [...(got[m[1]] || []), owner[d.name]]
                        }
                    }
                }
            }
        }
        walk('src')
        assert.ok(nFile > 30, `掃描檔數 ${nFile}`)
        assert.equal(nSite, 6)
        let sort = (kp) => Object.fromEntries(Object.keys(kp).sort().map((k) => [k, [...kp[k]].sort()]))
        assert.deepEqual(sort(got), sort(SAVE_PAGES))
        //兩個對話框只由登記之頁開啟, 且傳入該頁之 isEditable
        for (let [fn, file] of [['showVeGrupBlngUsers', 'LayoutContentGrups.vue'], ['showVePemiBlngGrups', 'LayoutContentPemis.vue']]) {
            let hits = []
            for (let d of fs.readdirSync(path.join(projRoot, 'src/components'), { recursive: true })) {
                if (/\.vue$/.test(d) && new RegExp(`\\$dg\\.${fn}\\(`).test(readSrc(`src/components/${d}`))) {
                    hits.push(d)
                }
            }
            assert.deepEqual(hits, [file], `${fn} 之開啟處`)
            assert.match(readSrc(`src/components/${file}`), new RegExp(`\\$dg\\.${fn}\\(\\{\\n *isEditable: vo\\.isEditable,`), `${fn} 須傳入該頁之 isEditable`)
        }
    })

    it('EM-004 函數 4 × 四頁可否編輯之組合 16 × 開放之鍵 2: 能送出該函數之頁皆唯讀者才為 false', function() {
        let pages = Object.keys(PAGES)
        for (let key of ['mode', 'showMode']) { //兩鍵各自足以使該頁可編輯, 另一鍵固定為 'n'
            let nTrue = 0
            for (let bits = 0; bits < 16; bits++) {
                let kpMode = {}
                pages.forEach((p, i) => {
                    kpMode[p] = { showMode: 'n', mode: 'n', [key]: (bits >> i) % 2 === 1 ? 'y' : 'n' }
                })
                let f = createFuncEditable(kpMode)
                for (let fn of Object.keys(SAVE_PAGES)) {
                    let want = SAVE_PAGES[fn].some((p) => kpMode[p][key] === 'y')
                    assert.equal(f(fn).editable, want, `${fn} ${JSON.stringify(kpMode)}`)
                    nTrue += want ? 1 : 0
                }
            }
            assert.equal(nTrue, 8 + 8 + 12 + 12, key)
        }
    })

    it('EM-005 非所列之寫入函數名(含原型成員名)與未給設定者一律為 false', function() {
        let all = createFuncEditable({ targets: { mode: 'y' }, pemis: { mode: 'y' }, grups: { mode: 'y' }, users: { mode: 'y' } })
        for (let fn of ['getWebInfor', 'constructor', 'toString', '', undefined]) {
            assert.deepEqual(all(fn), { editable: false, pickKeys: null }, String(fn))
        }
        assert.deepEqual(all('updateTargets'), { editable: true, pickKeys: null }) //對照
        assert.equal(createFuncEditable({})('updateTargets').editable, false)
        assert.equal(createFuncEditable(undefined)('updateUsers').editable, false)
        for (let kp of [SAVE_PAGES, PICK_KEYS]) {
            assert.ok(Object.isFrozen(kp) && Object.values(kp).every((v) => Object.isFrozen(v)), '對照表不可改寫')
        }
    })

    it('EM-006 值 for:grups 只對使用者頁有意義: 只有使用者頁設此值者可送出 updateUsers, 他頁設此值者皆不可送出', function() {
        for (let page of Object.keys(PAGES)) {
            let f = createFuncEditable({ [page]: { showMode: 'n', mode: 'for:grups' } })
            for (let fn of Object.keys(SAVE_PAGES)) {
                assert.equal(f(fn).editable, page === 'users' && fn === 'updateUsers', `${page} ${fn}`)
            }
        }
    })

    it('EM-009 採納範圍: 該表自己之頁可編輯者採納全部; 自己之頁唯讀而由他頁之對話框送出者、使用者頁為 for:grups 者只採納該指派欄(值 5 種 × 兩頁 × 兩鍵全組合)', function() {
        let vals = ['y', 'n', undefined, 'Y', 'for:grups']
        let cases = { updateUsers: ['users', 'grups', 'cgrups'], updateGrups: ['grups', 'pemis', 'cpemis'] } //函數 → [自己之頁, 開啟對話框之頁, 對話框所改之欄]
        let count = {}
        for (let [fn, [own, other, field]] of Object.entries(cases)) {
            for (let s1 of vals) {
                for (let m1 of vals) {
                    for (let s2 of vals) {
                        for (let m2 of vals) {
                            let got = createFuncEditable({ [own]: { showMode: s1, mode: m1 }, [other]: { showMode: s2, mode: m2 } })(fn)
                            let isPart = own === 'users' && m1 === 'for:grups' //使用者頁只可改所屬群組(不論是否顯示開關, 同改前)
                            let isOwn = !isPart && (s1 === 'y' || m1 === 'y')
                            let isOther = s2 === 'y' || m2 === 'y'
                            let want = isOwn ? 'all' : ((isPart || isOther) ? field : 'reject')
                            assert.deepEqual(got, { all: { editable: true, pickKeys: null }, [field]: { editable: true, pickKeys: [field] }, reject: { editable: false, pickKeys: null } }[want], `${fn} ${own}=${show(s1)}/${show(m1)} ${other}=${show(s2)}/${show(m2)}`)
                            count[`${fn} ${want}`] = (count[`${fn} ${want}`] || 0) + 1
                        }
                    }
                }
            }
        }
        assert.deepEqual(count, { 'updateUsers all': 200, 'updateUsers cgrups': 125 + 108, 'updateUsers reject': 192, 'updateGrups all': 225, 'updateGrups cpemis': 144, 'updateGrups reject': 256 })
        //每次回傳新陣列: 呼叫端改寫不影響其後之判定
        let f = createFuncEditable({ grups: { mode: 'y' } })
        f('updateUsers').pickKeys.push('isAdmin')
        assert.deepEqual(f('updateUsers').pickKeys, ['cgrups'])
    })

    it('EM-007 拒絕之語系鍵 saveTableReadOnly 於 eng、cht 皆有文字且不同', function() {
        let kp = procLang({})
        let eng = kp.eng.saveTableReadOnly
        let cht = kp.cht.saveTableReadOnly
        assert.match(String(eng), /read-only/)
        assert.match(String(cht), /僅供瀏覽/)
        assert.notEqual(eng, cht)
    })

    //EM-3 之接線: 八個設定鍵各自交到所屬之頁與鍵. 以 WWebPerm.mjs 之讀取敘述與物件原文執行, 每鍵給不同之值; 拒絕與放行之行為由 api-editModeSave 驗
    it('EM-008 WWebPerm 交給判定函數之八個設定值各為 opt 之同名鍵(每鍵給不同之值, 逐格相同); 未給者皆為 n; 只有 modeEditUsers 另收 for:grups', function() {
        let code = readSrc('server/WWebPerm.mjs')
        let decls = code.match(/^ {4}let (?:showModeEdit|modeEdit)(?:Targets|Pemis|Grups|Users) = [^\n]*$/gm)
        assert.equal(decls && decls.length, 8, '讀取敘述須恰八處')
        let args = [...code.matchAll(/createFuncEditable\((\{\n[\s\S]*?\n {4}\})\)/g)]
        assert.equal(args.length, 1, 'createFuncEditable 之呼叫須恰一處')
        let run = new Function('opt', 'readYn', `${decls.join('\n')}\nreturn ${args[0][1]}`) //eslint-disable-line no-new-func
        let more = {}
        let mkRead = (opt) => (key, m = []) => {
            more[key] = m
            return get(opt, key, 'n')
        }
        let opt = {}
        let want = {}
        let none = {}
        for (let [page, nm] of Object.entries(PAGES)) {
            want[page] = { showMode: `s-${page}`, mode: `m-${page}` }
            none[page] = { showMode: 'n', mode: 'n' }
            opt[`showModeEdit${nm}`] = want[page].showMode
            opt[`modeEdit${nm}`] = want[page].mode
        }
        assert.deepEqual(run(opt, mkRead(opt)), want)
        assert.deepEqual(run({}, mkRead({})), none)
        assert.equal(Object.keys(more).length, 8)
        assert.deepEqual(Object.keys(more).filter((k) => more[k].length > 0).map((k) => [k, more[k]]), [['modeEditUsers', ['for:grups']]])
        assert.equal(code.split(`let readYn = (key, more = []) => rd.enum(key, 'n', ['y', 'n', ...more])\n`).length, 2, '各旗標只收所列值, 其餘取 n')
    })

})
