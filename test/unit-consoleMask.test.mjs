//權杖與網址寫入 console 前之遮罩接線與輸出(原 unit-maskLog; 本套件自寫之 server/maskLog.mjs 已於 2026-12-15 pl207 退場, 改直接引用 wsemi 共用函數 maskDiagToken / maskDiagHttpUrl;
//  跨套件規格〈診斷輸出與遮罩〉D1／D6, 設計紀錄 spec/設計要點與取捨.md ADR-053; 取代 ADR-023 之自寫 M 契約實作)。
//本檔只驗: ①console 輸出對使用端不變(M 契約之輸出釘住, 取樣即可, 不重測 wsemi 之完整行為); ②接線(console 站點確實經 wsemi 函數、本套件已無自寫之遮罩函數);
//  ③站點不變式 SITE-*: 靜態掃描 server/WWebPerm.mjs、srv.mjs 之可執行 console 呼叫與 JSDoc 範例、README.md 範例,
//  引數含權杖類識別字(token / tokenSelf / authorization / headers / referer)或 req.query 而未經 maskDiagToken / maskDiagHttpUrl 者即違規
//  (後端 stdout 由測試 harness 丟棄, console 通道以此守護; 判準實作見 test/tools/srcScan.mjs)。
//M 契約輸出(console 之權杖遮罩; 與 w-web-sso、w-web-api、w-web-task 一致):
//  空值 → ''; 陣列逐元素; 字串露出 k=min(4, floor(n/8)) 字(k=0 只給長度), 露出之控制字元換 '?'; 其他型別只給 (typeof)
//  網址 http(s) 只留 origin + pathname(捨棄 query / fragment / userinfo); 非 http(s) 只回 protocol; 無法解析 '(invalid-url)'
import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import maskDiagToken from 'wsemi/src/maskDiagToken.mjs'
import maskDiagHttpUrl from 'wsemi/src/maskDiagHttpUrl.mjs'
import getDiagBriefErr from 'wsemi/src/getDiagBriefErr.mjs'
import { LOG_ERR_OPT } from '../server/srLog.mjs'
import { scanConsoleTokenArgs } from './tools/srcScan.mjs'


const projRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')


//console 輸出對使用端不變之釘住樣本(舊 maskTok 之 M 契約測資; 退場前後逐筆比對相同, 見 sgud/rule/ R-LOG-01 之行為改變清單)
const CASES_TOK = [
    ['', ''],
    ['abc', '(len=3)'],
    ['abcdefg', '(len=7)'],
    ['abcdefgh', 'a...h(len=8)'],
    ['token-for-app', 't...p(len=13)'],
    ['abcdefghijklmnop', 'ab...op(len=16)'],
    ['0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b', '0199...4a5b(len=36)'],
    [['abcdefghijklmnop', 'x'], ['ab...op(len=16)', '(len=1)']],
    [{ a: 'SECRET' }, '(object)'],
    [12345, '(number)'],
    ['\nbcdefghijklmno\r', '?b...o?(len=16)'],
]


describe('unit-consoleMask', function() {

    //console 之權杖輸出不變(輸出釘住; 舊自寫 maskTok 之測資)
    it('MASK-001-maskDiagToken-output-unchanged', function() {
        for (let [inp, exp] of CASES_TOK) {
            assert.strict.deepEqual(maskDiagToken(inp), exp, `maskDiagToken(${JSON.stringify(inp)})`)
        }
        assert.strict.equal(maskDiagToken(undefined), '')
        assert.strict.equal(maskDiagToken(null), '')
        assert.strict.equal(maskDiagToken(true), '(boolean)')
        assert.strict.equal(maskDiagToken('x'.repeat(100)), 'xxxx...xxxx(len=100)')
        //露出之頭尾字元為控制字元(NUL、DEL、C1、行段分隔、雙向控制)者換 '?', 與舊 safeCtl 範圍之邊界取樣一致
        const mid = 'x'.repeat(24) //n = 1 + 3 + 24 + 3 + 1 = 32 → k = 4(前 4 後 4)
        let mk = (c) => `${c}abc${mid}def${c}`
        for (let code of [0x00, 0x1f, 0x7f, 0x80, 0x9f, 0x2028, 0x2029, 0x202a, 0x202e, 0x2066, 0x2069]) {
            assert.strict.equal(maskDiagToken(mk(String.fromCharCode(code))), '?abc...def?(len=32)', `U+${code.toString(16)} 應換成 ?`)
        }
        //行為改變(2026-12-15 pl207, wsemi 範圍較舊 safeCtl 廣): 全部格式字元(Cf)亦換 ?——軟連字號 U+00AD、零寬字元 U+200B–U+200F、U+2060–U+2064、U+206A–U+206F、BOM U+FEFF 等; 舊範圍(C0、DEL、C1、行段分隔、雙向控制)之外原不換
        for (let code of [0x00ad, 0x200b, 0x200f, 0x2060, 0x206a, 0x206f, 0xfeff]) {
            assert.strict.equal(maskDiagToken(mk(String.fromCharCode(code))), '?abc...def?(len=32)', `U+${code.toString(16)} 應換成 ?(wsemi 較舊範圍廣)`)
        }
        for (let code of [0x20, 0x7e, 0xa0, 0x2027, 0x202f, 0x2065, 0x4e2d]) {
            let c = String.fromCharCode(code)
            assert.strict.equal(maskDiagToken(mk(c)), `${c}abc...def${c}(len=32)`, `U+${code.toString(16)} 不應被換`)
        }
    })

    //console 之網址輸出不變: 只留 origin + pathname(舊 maskUrl 之測資)
    it('MASK-002-maskDiagHttpUrl-output-unchanged', function() {
        let u = (s) => maskDiagHttpUrl(s, { keepPath: true })
        assert.strict.equal(u('http://127.0.0.1/?token=SYNTH-REF-SECRET-FOR-TEST'), 'http://127.0.0.1/')
        assert.strict.equal(u('http://127.0.0.1:18006/?view=x&token=SYNTH-PERM-R5'), 'http://127.0.0.1:18006/')
        assert.strict.equal(u('https://u:SYNTH-PW@h.example:8443/a/b?token=S#frag'), 'https://h.example:8443/a/b')
        assert.strict.equal(u('http://127.0.0.1:8090/#/?token=SYNTH-HASH'), 'http://127.0.0.1:8090/')
        assert.strict.equal(u('not a url SYNTH-X'), '(invalid-url)')
        assert.strict.equal(u(''), '')
        assert.strict.equal(u(undefined), '')
        assert.strict.equal(u(12345), '(number)')
        assert.strict.equal(u('data:text/plain,SYNTH-DATA-SECRET'), 'data:')
        assert.strict.equal(u('javascript:alert(SYNTH)'), 'javascript:')
    })

    //srLog 之錯誤摘要: 外層錯誤無代碼時, 依序看 original、parent、cause 所指錯誤之代碼(〈診斷輸出與遮罩〉D6); 皆不含訊息文字
    for (let k of ['original', 'parent', 'cause']) {
        it(`MASK-006 LOG_ERR_OPT: 原因放在 ${k} 之錯誤, 摘要列出其代碼而不含訊息`, function() {
            let inner = Object.assign(new Error('SYNTH-INNER-SECRET'), { code: 'ECONNREFUSED' })
            let err = Object.assign(new Error('SYNTH-OUTER-SECRET'), { [k]: inner })
            assert.strict.equal(getDiagBriefErr(err, LOG_ERR_OPT), '(Error ECONNREFUSED)')
        })
    }

    //接線: console 與 srLog 之遮罩皆直接引用 wsemi 共用函數, 本套件已無自寫之遮罩函數與其轉手包裝(規格〈診斷輸出與遮罩〉; ADR-053)
    it('MASK-003-wired-to-wsemi-no-self-written-mask', function() {
        assert.ok(!fs.existsSync(path.join(projRoot, 'server', 'maskLog.mjs')), 'server/maskLog.mjs 應已刪除')
        assert.ok(!fs.existsSync(path.join(projRoot, 'server', 'maskRaw.mjs')), 'server/maskRaw.mjs 應已刪除')
        let s = fs.readFileSync(path.join(projRoot, 'server', 'WWebPerm.mjs'), 'utf8')
        assert.ok(/import maskDiagToken from 'wsemi\/src\/maskDiagToken\.mjs'/.test(s), 'WWebPerm 應直接引用 wsemi 之 maskDiagToken')
        assert.ok(/import maskDiagHttpUrl from 'wsemi\/src\/maskDiagHttpUrl\.mjs'/.test(s), 'WWebPerm 應直接引用 wsemi 之 maskDiagHttpUrl')
        assert.ok(!/\b(maskTok|maskUrl|safeCtl)\b\s*\(/.test(s), 'WWebPerm 不應再呼叫自寫之 maskTok / maskUrl / safeCtl')
        //srLog 之寫入輔助(logText 等)只以 wsemi 函數組成, 不另有 mask* 函數宣告
        let sl = fs.readFileSync(path.join(projRoot, 'server', 'srLog.mjs'), 'utf8')
        assert.ok(!/function\s+mask[A-Za-z]*\s*\(/.test(sl), 'srLog.mjs 不應宣告自寫之 mask 函數')
    })

})


//—— 站點不變式: 靜態掃描 ——
describe('unit-consoleMask-sites', function() {

    //server/WWebPerm.mjs 之可執行 console 呼叫(getTokenUser / getAndVerifyAppUser / 四個 HTTP 入口 / verifyConn / getUserIdByToken)
    it('SITE-001-WWebPerm-console-token-args-masked', function() {
        let bad = scanConsoleTokenArgs(path.join(projRoot, 'server', 'WWebPerm.mjs'), 'code')
        assert.strict.deepEqual(bad, [], `未經遮罩之權杖 console 站點 ${bad.length} 處:\n${bad.join('\n')}`)
    })

    //server/syncCore.mjs(外部匯入核心自 WWebPerm.mjs 移出; 無 console 呼叫, 日後新增者須遮罩權杖類引數; 同 SITE-001 判準)
    it('SITE-001b-syncCore-console-token-args-masked', function() {
        let bad = scanConsoleTokenArgs(path.join(projRoot, 'server', 'syncCore.mjs'), 'code')
        assert.strict.deepEqual(bad, [], `未經遮罩之權杖 console 站點 ${bad.length} 處:\n${bad.join('\n')}`)
    })

    //參考部署 srv.mjs(getUserByToken 之 'invalid token' 不得印出權杖值)
    it('SITE-002-srv-console-token-args-masked', function() {
        let bad = scanConsoleTokenArgs(path.join(projRoot, 'srv.mjs'), 'code')
        assert.strict.deepEqual(bad, [], `未經遮罩之權杖 console 站點 ${bad.length} 處:\n${bad.join('\n')}`)
    })

    //部署方會照抄之範例: WWebPerm.mjs JSDoc 與 README.md
    it('SITE-003-examples-do-not-print-token', function() {
        let bad = [
            ...scanConsoleTokenArgs(path.join(projRoot, 'server', 'WWebPerm.mjs'), 'doc'),
            ...scanConsoleTokenArgs(path.join(projRoot, 'README.md'), 'md'),
        ]
        assert.strict.deepEqual(bad, [], `範例印出權杖值 ${bad.length} 處:\n${bad.join('\n')}`)
    })

})
