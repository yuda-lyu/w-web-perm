//建構選項之讀取與首頁檔之產生(真後端; 規則帳本 R-OPT-01)
//
//規格句:
//  OR-1 全部未給 → 各鍵為預設值, 首頁檔之佔位換為預設值, 不提示
//  OR-2 各鍵給有效值 → getWebInfor 與首頁檔為所給之值; debug 開啟時無任何選項提示
//  OR-3 各鍵給無效值 → 用預設值(y/n 旗標為 'n'), debug 開啟時每鍵各提示一次且不帶輸入值; 未宣告之鍵另提示一次
//  OR-4 首頁檔寫不進去(目標為資料夾)→ 記 srLog boot-genEntry, 服務照常, 不留暫存檔
//  OR-5 首頁檔與應有內容相同者不重寫(修改時刻不變); 不同者換為應有內容
//  OR-6 staEventMock 只收 false、true、'many': 其餘值不得使統計頁顯示示範資料
//
//跑法(需測試鎖): npx mocha test/api-optRead.test.mjs --timeout 180000
import assert from 'assert/strict'
import fs from 'fs'
import path from 'path'
import { startRouteBackend } from './tools/routeBackend.mjs'

const PORT = 8577 //專屬本檔(登記於 test/tools/e2ePorts.mjs 之 OTHER_TEST_PORTS)
const TMP = `<a href="/mperm/x">1</a><script>window.p={urlRedirect: '{urlRedirect}',language: '{language}',}</script>`

const FLAGS = ['showLanguage', 'showModeEditTargets', 'showModeEditPemis', 'showModeEditGrups', 'showModeEditUsers', 'modeEditTargets', 'modeEditPemis', 'modeEditGrups', 'modeEditUsers']
const WIDTHS = ['widthTargetId', 'widthTargetDescription', 'widthPemisName', 'widthPemisDescription', 'widthGrupsName', 'widthGrupsDescription', 'widthUsersName', 'widthUsersEmail', 'widthUsersDescription']
const DEF = {
    webLogo: '',
    language: 'eng',
    cascadeRename: true,
    lockExternalRows: 'y',
    ...Object.fromEntries(FLAGS.map((k) => [k, 'n'])),
    ...Object.fromEntries(WIDTHS.map((k) => [k, ''])),
}
const pageOf = (sfd, urlRedirect, language) => `<a href="${sfd}/x">1</a><script>window.p={urlRedirect: '${urlRedirect}',language: '${language}',}</script>`


describe('api-optRead (建構選項之讀取與首頁檔, R-OPT-01)', function() {
    this.timeout(60000)

    let be = null

    afterEach(async function() {
        if (be !== null) {
            await be.stop()
            be = null
        }
    })

    let putEntry = (fdCwd) => {
        fs.mkdirSync(path.join(fdCwd, 'dist'))
        fs.writeFileSync(path.join(fdCwd, 'dist', 'index.tmp'), TMP)
    }
    let page = () => fs.readFileSync(path.join(be.fdCwd, 'dist', 'index.html'), 'utf8')
    let infor = async () => {
        let r = await be.rpc('getWebInfor', [], 'sys')
        assert.equal(r.state, 'success')
        return r.output
    }
    let pick = (wi) => Object.fromEntries(Object.keys(DEF).map((k) => [k, wi[k]]))
    let warns = () => be.output().split(/\r?\n/).filter((l) => l.includes('[w-web-perm]'))

    it('OR-1 全部未給: 各鍵為預設值, 首頁檔之佔位換為預設值, debug 開啟時亦無提示', async function() {
        be = await startRouteBackend('api-optRead', PORT, { debug: true }, putEntry)
        assert.deepEqual(pick(await infor()), DEF)
        assert.equal(page(), pageOf('', '', 'eng'))
        assert.deepEqual(warns(), [])
    })

    it('OR-2 各鍵給有效值: 回覆與首頁檔為所給之值, debug 開啟時無提示', async function() {
        let give = {
            webLogo: 'data:image/png;base64,AA==',
            language: 'cht',
            cascadeRename: false,
            lockExternalRows: 'n',
            ...Object.fromEntries(FLAGS.map((k) => [k, 'y'])),
            ...Object.fromEntries(WIDTHS.map((k, i) => [k, i % 2 === 0 ? 200 + i : String(200 + i)])),
        }
        let kpLangExt = { grupAddNameNew: { eng: 'ext-e', cht: 'ext-c' } }
        be = await startRouteBackend('api-optRead', PORT, { ...give, debug: true, subfolder: 'sub', urlRedirect: 'https://sso.example.com/', webName: { eng: 'N-e', cht: 'N-c' }, webDescription: { eng: 'D-e', cht: 'D-c' }, kpLangExt, logInterval: 'day', logNumKeep: 3, staEventMock: 'many' }, putEntry)
        let wi = await infor()
        assert.deepEqual(pick(wi), give)
        assert.deepEqual([wi.kpLang.eng.webName, wi.kpLang.cht.webDescription, wi.kpLang.cht.grupAddNameNew], ['N-e', 'D-c', 'ext-c'])
        assert.equal(page(), pageOf('/sub', 'https://sso.example.com/', 'cht'))
        assert.deepEqual(warns(), [])
    })

    it('OR-3 各鍵給無效值: 用預設值, 每鍵各提示一次且不帶輸入值, 未宣告之鍵另提示一次', async function() {
        let bad = {
            webLogo: 5,
            language: 'leak-lang',
            cascadeRename: 'leak-cascade',
            lockExternalRows: 'leak-lock',
            ...Object.fromEntries(FLAGS.map((k) => [k, `leak-${k}`])),
            ...Object.fromEntries(WIDTHS.map((k, i) => [k, [0, -5, 'leak-w', true, []][i % 5]])),
            subfolder: ['leak-sfd'],
            urlRedirect: { leak: 1 },
            webName: 'leak-name',
            webDescription: 'leak-desc',
            kpLangExt: { grupAddNameNew: null },
            logInterval: 'leak-interval',
            staEventMock: 1,
        }
        be = await startRouteBackend('api-optRead', PORT, { ...bad, leakUnknownKey: 'leak-v', debug: true }, putEntry)
        assert.deepEqual(pick(await infor()), DEF)
        assert.equal(page(), pageOf('', '', 'eng'))
        let ws = warns()
        for (let k of Object.keys(bad)) {
            assert.equal(ws.filter((l) => l.includes(`opt.${k}:`)).length, 1, `${k} 應恰提示一次: ${ws.join('\n')}`)
        }
        assert.equal(ws.filter((l) => l.includes('leakUnknownKey')).length, 1)
        assert.equal(ws.length, Object.keys(bad).length + 1)
        assert.ok(!ws.join('\n').includes('leak-'), '提示不得帶輸入值')
    })

    it('OR-3b 同上而 debug 未開啟: 用預設值且無提示', async function() {
        be = await startRouteBackend('api-optRead', PORT, { language: 'leak-lang', subfolder: 5, showLanguage: 'Y', modeEditGrups: 'for:grups', leakUnknownKey: 1 }, putEntry)
        assert.deepEqual(pick(await infor()), DEF)
        assert.deepEqual(warns(), [])
    })

    it('OR-4 首頁檔寫不進去(目標為資料夾): 記 srLog boot-genEntry, 服務照常, 既有之目標與樣板不變, 不留暫存檔', async function() {
        be = await startRouteBackend('api-optRead', PORT, {}, (fdCwd) => {
            putEntry(fdCwd)
            fs.mkdirSync(path.join(fdCwd, 'dist', 'index.html'))
            fs.writeFileSync(path.join(fdCwd, 'dist', 'index.html', 'keep.txt'), 'k')
        })
        let { line } = await be.waitLog((o) => o.event === 'boot-genEntry')
        assert.deepEqual([line.level, line.key], [50, 'entryHtmlFailed'])
        assert.deepEqual(pick(await infor()), DEF)
        assert.deepEqual(fs.readdirSync(path.join(be.fdCwd, 'dist')).sort(), ['index.html', 'index.tmp'])
        assert.equal(fs.readFileSync(path.join(be.fdCwd, 'dist', 'index.html', 'keep.txt'), 'utf8'), 'k')
    })

    for (let [label, content, isSame] of [['相同', pageOf('/sub', '', 'cht'), true], ['不同', pageOf('/old', '', 'cht') + '-longer-than-new', false]]) {
        it(`OR-5 首頁檔已存在而內容${label}: ${isSame ? '不重寫' : '換為應有內容'}, 不留暫存檔`, async function() {
            let t0 = new Date('2020-01-02T03:04:05Z')
            be = await startRouteBackend('api-optRead', PORT, { subfolder: '/sub', language: 'cht' }, (fdCwd) => {
                putEntry(fdCwd)
                let fp = path.join(fdCwd, 'dist', 'index.html')
                fs.writeFileSync(fp, content)
                fs.utimesSync(fp, t0, t0)
            })
            assert.equal(page(), pageOf('/sub', '', 'cht'))
            assert.equal(fs.statSync(path.join(be.fdCwd, 'dist', 'index.html')).mtimeMs === t0.getTime(), isSame)
            assert.deepEqual(fs.readdirSync(path.join(be.fdCwd, 'dist')).sort(), ['index.html', 'index.tmp'])
        })
    }

    //示範資料之起點固定為 2025-01-01, 事件數 true 為 5、'many' 為 13(加 count 一鍵); 實際統計之末桶為今日
    for (let [v, nEvents] of [[true, 5], ['many', 13], [false, 0], [1, 0], ['true', 0], [{}, 0]]) {
        it(`OR-6 staEventMock 為 ${JSON.stringify(v)}: ${nEvents > 0 ? `回 ${nEvents} 種事件之示範資料` : '回實際統計'}`, async function() {
            be = await startRouteBackend('api-optRead', PORT, { staEventMock: v }, putEntry)
            let r = await be.rpc('getStaEvent', [7, 'day'], 'sys')
            assert.equal(r.state, 'success', JSON.stringify(r).slice(0, 300))
            let isMock = r.output[0].time === '2025-01-01'
            assert.equal(isMock, nEvents > 0)
            if (isMock) {
                assert.equal(Object.keys(r.output[0].data).length, nEvents + 1)
            }
        })
    }

})
