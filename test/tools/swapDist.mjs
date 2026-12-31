//暫時以新建置之前端檔覆蓋 dist/, 供「後端供應 dist/」之 e2e 案例(以 apiBaseUrl 開頁者, 如 e2e-init)驗證現行 src/ 之正式建置, 用畢還原.
//備份、逐檔 sha256 回驗、中途被結束後之自動還原、同時只允許一個行程等皆由 w-package-tools-e2e 之 createDistGuard 負責; 本檔只加上本套件之入口模板轉換.
//用法(於專案根執行):
//  node test/tools/swapDist.mjs use <新建置夾>   備份 dist/ 後把建置檔覆蓋進去(舊檔保留), 並依 toolg/genEntry.mjs 之規則由新 index.html 產生 dist/index.tmp
//  node test/tools/swapDist.mjs restore          還原為備份時之位元組
//  node test/tools/swapDist.mjs status           列出現況與備份是否相同
//新建置夾之產法: npx vue-cli-service build --dest <夾>. 結束前另以 git status --short dist 核對版控內之檔.
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import fsReadText from 'wsemi/src/fsReadText.mjs'
import fsWriteTextAtomic from 'wsemi/src/fsWriteTextAtomic.mjs'
import chkFsResult from 'wsemi/src/chkFsResult.mjs'
import isMain from '../../server/tools/isMain.mjs'
import { createDistGuard } from './e2eLib.mjs'


/**
 * 暫時覆蓋 dist/ 與還原
 *
 * @param {Array} args 輸入 ['use', 新建置夾]、['restore'] 或 ['status']
 * @param {Object} [opt={}] 輸入設定物件
 * @param {String} [opt.projRoot=process.cwd()] 輸入專案根
 * @param {Function} [opt.log=console.log] 輸入訊息輸出函數
 * @returns {Integer} 回傳離開碼, 0 為成功(status 為現況與備份相同), 1 為 status 不同或沒有備份, 2 為用法不符
 */
function swapDist(args, opt = {}) {
    let { projRoot = process.cwd(), log = console.log } = opt
    let [mode, fdBuild] = args
    let guard = createDistGuard({ projRoot, log })

    if (mode === 'use' && typeof fdBuild === 'string' && fdBuild !== '') {
        let fd = path.resolve(projRoot, fdBuild)
        let entry = chkFsResult(fsReadText(path.join(fd, 'index.html')), '讀取新建置夾之 index.html 失敗') //先於備份與覆蓋: 不是建置夾者不動 dist
        guard.start()
        try {
            let { nFiles } = guard.useBuild(fd, { mode: 'overlay' })
            chkFsResult(fsWriteTextAtomic(path.join(guard.distDir, 'index.tmp'), entry.split('/mperm/').join('{sfd}/')), '寫入 dist/index.tmp 失敗')
            fs.rmSync(path.join(guard.distDir, 'index.html'), { force: true }) //由後端啟動時自模板產生
            log(`[swapDist] use: 覆蓋 ${nFiles} 檔`)
        }
        catch (err) {
            guard.restore()
            throw err
        }
        return 0
    }
    if (mode === 'restore') {
        let { restored, nFiles } = guard.restore()
        log(restored ? `[swapDist] restore: 還原 ${nFiles} 檔` : '[swapDist] restore: 沒有備份, 不動作')
        return 0
    }
    if (mode === 'status') {
        let r = guard.status()
        log(`[swapDist] status: ${r.backedUp ? `有備份, 現況與備份${r.same ? '相同' : '不同'}` : '沒有備份'}`)
        return r.backedUp && r.same ? 0 : 1
    }
    log('用法: use <新建置夾> | restore | status')
    return 2
}


if (isMain(import.meta.url)) {
    process.exitCode = swapDist(process.argv.slice(2), { projRoot: path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..') })
}


export default swapDist
