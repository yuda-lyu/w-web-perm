import getDiagBriefErr from 'wsemi/src/getDiagBriefErr.mjs'


//CLOSE_KEYS: 對話框由使用者關閉、取消或按「否」時之 reject 值(各對話框元件之 pm.reject), 屬正常操作
let CLOSE_KEYS = ['close', 'close window']


/**
 * 對話框流程之失敗收尾: 使用者關閉或取消者不提示, 其餘(按下確定後之處理拋錯)以訊息顯示, 供清單頁於對話框之 .catch 使用
 *
 * @param {Object} vo 輸入元件實例, 須有 $alert 與 $t
 * @param {*} err 輸入對話框 promise 之 reject 值
 * @returns {Boolean} 回傳是否已顯示失敗訊息
 */
function showDialogFail(vo, err) {
    if (CLOSE_KEYS.includes(err)) {
        return false
    }
    console.log('dialog process failed', getDiagBriefErr(err))
    vo.$alert(`${vo.$t('anUnexpectedErrorOccurred')}`, { type: 'error' })
    return true
}


export default showDialogFail
