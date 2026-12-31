//src/js/toId.mjs(主鍵之字串形式)、src/js/getColWidth.mjs(清單頁欄寬)與 src/js/getUrlBase.mjs(服務位址)
//規格句:
//  TI-001 非空字串原樣; 有限數字取其字串; 其餘(空字串、NaN、±Infinity、布林、物件、陣列、null、undefined、BigInt)為無主鍵, 回傳 null(規則帳本 R-ORM-04)
//  TI-002 比對列之各函數皆以 toId 判定: id 同為空字串之兩列不是同一列, 數字主鍵與其字串為同一列(R-REL-PAIR-01)
//  CW-001 正數或正數字串取其數值, 其餘取預設欄寬(README〈選項〉之欄寬列)
//  UB-001 服務位址為頁面所在資料夾(含結尾斜線), 去除末段檔名而保留子目錄(spec 流程_應用啟動與登入 E2E-009); 登入與資料連線兩處皆取自它
//跑法: npx mocha test/unit-toId.test.mjs --timeout 30000
import assert from 'assert/strict'
import fs from 'fs'
import toId from '../src/js/toId.mjs'
import getColWidth from '../src/js/getColWidth.mjs'
import getUrlBase from '../src/js/getUrlBase.mjs'
import pairRowsToSnapshot from '../src/js/pairRowsToSnapshot.mjs'


describe('unit-toId (主鍵之字串形式、欄寬與服務位址)', function() {

    it('TI-001 非空字串原樣, 有限數字取其字串, 其餘為 null', function() {
        for (let [v, want] of [['u1', 'u1'], [' ', ' '], ['0', '0'], [5, '5'], [0, '0'], [-0, '0'], [1.5, '1.5'], ['', null], [NaN, null], [Infinity, null], [-Infinity, null], [true, null], [false, null], [{ id: 'a' }, null], [['a'], null], [10n, null], [null, null], [undefined, null]]) {
            assert.equal(toId(v), want, `${typeof v} ${String(v)}`)
        }
    })

    it('TI-002 對話框之列配對: 數字主鍵對到其字串; 空字串不配對任何列', function() {
        let snap = [{ id: '5', name: 'a' }, { id: '', name: 'b' }, { id: 7, name: 'c' }]
        for (let [id, want] of [[5, 'a'], ['5', 'a'], [7, 'c'], ['7', 'c'], ['', null], [null, null], ['zz', null]]) {
            let { pairs, missing } = pairRowsToSnapshot([{ id }], snap)
            assert.deepEqual([pairs[0] === null ? null : pairs[0].name, missing.length], [want, want === null ? 1 : 0], `${typeof id} ${String(id)}`)
        }
    })

    it('CW-001 正數或正數字串取其數值, 其餘取預設', function() {
        for (let [v, want] of [[250, 250], ['250', 250], [0.5, 0.5], [0, 300], ['0', 300], [-1, 300], ['', 300], ['abc', 300], ['0x10', 300], [Infinity, 300], [NaN, 300], [true, 300], [[250], 300], [null, 300], [undefined, 300]]) {
            assert.equal(getColWidth(v, 300), want, `${typeof v} ${String(v)}`)
        }
    })

    it('UB-001 去除末段檔名, 子目錄保留; main.js 取自它, 登入檢查之網址由 w-ui-loginout 組成而不另給(以 /index.html 開頁之行為由 e2e E2E-009 驗)', function() {
        for (let [pathname, want] of [['/', '/'], ['/index.html', '/'], ['/mperm/', '/mperm/'], ['/mperm/index.html', '/mperm/'], ['/a/b/x.html', '/a/b/']]) {
            assert.equal(getUrlBase({ origin: 'https://example.com', pathname }), `https://example.com${want}`, pathname)
        }
        let main = fs.readFileSync('src/main.js', 'utf8')
        let app = fs.readFileSync('src/App.vue', 'utf8')
        assert.ok(main.includes('url: getUrlBase(),'))
        assert.ok(!app.includes('urlForVerify'))
        assert.ok(!/location\.pathname/.test(main + app))
    })

})
