import isErr from 'wsemi/src/isErr.mjs'
import getDiagBriefErr from 'wsemi/src/getDiagBriefErr.mjs'
import { toOutKey } from './procCore.mjs'
import { LOG_ERR_OPT } from './srLog.mjs'


//hapi 路由失敗結果之收斂(R-ROUTE-MSG-01; perm-run01 本輪, 外審 sol#5; 對照資料通道之 wrapOperOrm: ORM 拒絕之原文不外送、對前端回 anUnexpectedErrorOccurred):
//  四條 hapi 路由(/api/getUserByToken、/api/getPerm、/api/getPermUserInfor、/syncAndReplaceTabs)以 pm2resolve 包裝核心函數, 失敗時結果為 { state:'error', msg: 拒絕值 }.
//  修正前 Error 一律改取 msg.message(`r.msg = r.msg.message`), ORM／I/O 原文(如 lmdb、檔案系統錯誤訊息)隨之回給外部應用與瀏覽器; 非 Error 之字串拒絕值亦原樣回傳.
//  本函數: 拒絕值(Error 取 message)為已知語系鍵(procLang 之鍵)者原樣回傳, 前端與外部應用以鍵顯示文字; 其餘一律改回固定鍵 anUnexpectedErrorOccurred,
//  srLog 只寫 wsemi getDiagBriefErr 之摘要(錯誤類別與白名單內之代碼, 不寫原文; 跨套件規格〈診斷輸出與遮罩〉D6, R-LOG-01)


/**
 * 建立 hapi 路由失敗結果之收斂函數
 *
 * @param {Object} p 輸入物件
 * @param {Object} p.srLog 輸入 srLog(須有 error 方法)
 * @returns {Function} 回傳 (r, event) => r: r 為 pm2resolve 結果 { state, msg }, event 為記 srLog 用之事件名(如 'api/getPerm-error');
 *   state 非 'error'(成功、取消)原樣回傳; 為 'error' 時 r.msg 改為語系鍵(已知鍵原樣, 其餘 anUnexpectedErrorOccurred 並於 srLog 記 { event, msg:'anUnexpectedErrorOccurred', err: getDiagBriefErr 摘要 })
 */
function createRouteResult({ srLog }) {
    return (r, event) => {
        if (r === null || typeof r !== 'object' || r.state !== 'error') {
            return r
        }
        let raw = isErr(r.msg) ? r.msg.message : r.msg
        let key = toOutKey(raw, 'anUnexpectedErrorOccurred')
        if (key !== raw) {
            //getDiagBriefErr 永不拋錯(null 原型物件、toString 非函數、已撤銷之 Proxy 等皆回固定形狀; 原診斷字串化需另包 try/catch, 外審 sol F08)
            srLog.error({ event, msg: 'anUnexpectedErrorOccurred', err: getDiagBriefErr(r.msg, LOG_ERR_OPT) })
        }
        r.msg = key
        return r
    }
}


export default createRouteResult
