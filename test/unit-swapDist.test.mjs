//test/tools/swapDist.mjs: 暫時以新建置覆蓋 dist/ 與還原(於暫存之假專案執行, 不動本套件之 dist/)
//SD-001: use → 建置檔已覆蓋、舊檔保留、index.tmp 由新 index.html 轉換而得、index.html 已移除; restore → 逐位元組還原且無多餘檔
//SD-002: 上次 use 後未還原即再 use → 先還原再備份, restore 後仍為最初之內容
//SD-003: 建置夾沒有 index.html → 拋錯且 dist 不變; 沒有備份之 restore、status 與用法不符之離開碼
//SD-004: e2e 之時限與過期告警接線: 起服務之 before 皆掛 LAUNCH_HOOK_TIMEOUT_MS; launchBrowser 之安裝上限為 INSTALL_BUDGET_MS; startServersOnce 呼叫 warnDistStale
//跑法: npx mocha test/unit-swapDist.test.mjs --timeout 60000
import assert from 'assert/strict'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import swapDist from './tools/swapDist.mjs'
import { INSTALL_BUDGET_MS, LAUNCH_HOOK_TIMEOUT_MS } from './tools/e2eLib.mjs'

const fdTest = path.dirname(fileURLToPath(import.meta.url))
const fdCase = path.join(fdTest, '_tmp', 'swapDist')


describe('unit-swapDist (暫時覆蓋 dist/ 與還原)', function() {

    let write = (rel, text) => {
        let fp = path.join(fdCase, rel)
        fs.mkdirSync(path.dirname(fp), { recursive: true })
        fs.writeFileSync(fp, text)
    }
    let tree = (fd) => Object.fromEntries(fs.readdirSync(path.join(fdCase, fd), { recursive: true, withFileTypes: true }).filter((d) => d.isFile()).map((d) => {
        let fp = path.join(d.parentPath, d.name)
        return [path.relative(path.join(fdCase, fd), fp).replace(/\\/g, '/'), fs.readFileSync(fp, 'utf8')]
    }).sort())
    let run = (...args) => swapDist(args, { projRoot: fdCase, log: () => {} })

    beforeEach(function() {
        fs.rmSync(fdCase, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
        write('dist/js/app.1.js', 'old')
        write('dist/index.tmp', '<old>{sfd}/js/app.1.js</old>')
        write('dist/index.html', '<old>/js/app.1.js</old>')
        write('build/js/app.2.js', 'new')
        write('build/index.html', '<a src="/mperm/js/app.2.js"></a><b src="/mperm/x.css"></b>')
    })

    after(function() {
        fs.rmSync(fdCase, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
    })

    it('SD-001 use 覆蓋並轉換入口模板, restore 還原為原內容且無多餘檔', function() {
        let before = tree('dist')
        assert.equal(run('use', 'build'), 0)
        assert.deepEqual(tree('dist'), { 'index.tmp': '<a src="{sfd}/js/app.2.js"></a><b src="{sfd}/x.css"></b>', 'js/app.1.js': 'old', 'js/app.2.js': 'new' })
        assert.equal(run('status'), 1)
        assert.equal(run('restore'), 0)
        assert.deepEqual(tree('dist'), before)
        assert.equal(run('status'), 1, '還原後備份已刪除')
    })

    it('SD-002 未還原即再次 use → 還原後仍為最初之內容', function() {
        let before = tree('dist')
        run('use', 'build')
        write('build/js/app.3.js', 'new3')
        assert.equal(run('use', 'build'), 0)
        assert.equal(tree('dist')['js/app.3.js'], 'new3')
        run('restore')
        assert.deepEqual(tree('dist'), before)
    })

    it('SD-003 建置夾無效者拋錯而 dist 不變; 無備份之 restore 不動作; 用法不符回 2', function() {
        let before = tree('dist')
        fs.rmSync(path.join(fdCase, 'build/index.html'))
        assert.throws(() => run('use', 'build'), /index\.html/)
        assert.deepEqual(tree('dist'), before)
        assert.equal(run('restore'), 0)
        assert.deepEqual(tree('dist'), before)
        for (let args of [[], ['use'], ['use', ''], ['other']]) {
            assert.equal(run(...args), 2, JSON.stringify(args))
        }
        assert.deepEqual(tree('dist'), before)
    })

    it('SD-004 瀏覽器安裝之時限引用套件常數, 起服務之 before 皆容得下首次安裝; dist 過期告警已接線', function() {
        assert.ok(LAUNCH_HOOK_TIMEOUT_MS > INSTALL_BUDGET_MS && INSTALL_BUDGET_MS > 0)
        let n = 0
        for (let name of fs.readdirSync(fdTest).filter((v) => /^e2e-.*\.test\.mjs$/.test(v))) {
            let c = fs.readFileSync(path.join(fdTest, name), 'utf8')
            for (let m of c.matchAll(/\n( *)before\((?:async )?function\(\) \{([\s\S]*?)\n\1\}\)/g)) {
                if (/startServersOnce\(|warmBrowserOnce\(/.test(m[2])) {
                    n++
                    assert.ok(/^\s*this\.timeout\(LAUNCH_HOOK_TIMEOUT_MS\)/.test(m[2]), `${name}: 起服務之 before 須掛 LAUNCH_HOOK_TIMEOUT_MS`)
                }
            }
        }
        assert.ok(n >= 18, `掃描到之 before 數 ${n}`)
        let setup = fs.readFileSync(path.join(fdTest, 'tools', 'e2e-setup.mjs'), 'utf8')
        assert.ok(setup.includes('pkgLaunchBrowser({ installTimeout: INSTALL_BUDGET_MS })'))
        assert.ok(/export async function startServersOnce[\s\S]*?warnDistStale\(\{ projRoot, srcDirs: \['src', 'public'\], distDir: 'dist', ignore: \[\/\^dist\\\/index\\\.\(html\|tmp\)\$\/\] \}\)[\s\S]*?services\.startServersOnce/.test(setup))
    })

})
