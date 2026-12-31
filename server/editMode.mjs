import get from 'lodash-es/get.js'


//畫面唯讀之判準(規則帳本 R-EDITMODE-01, ADR-054): 後台四個清單頁各有兩個設定鍵——showModeEdit<表>(是否顯示「編輯模式」開關)與 modeEdit<表>(載入時是否即為編輯狀態).
//顯示開關者使用者可自行切成編輯, 故唯讀須兩者皆不為 'y'. 前端之條件在 src/components/LayoutContent{Targets,Pemis,Grups,Users}.vue(showIsEditable、isEditable), 兩處由 test/unit-editMode.test.mjs 逐格對照.


/**
 * 清單頁是否可編輯(顯示編輯模式開關, 或載入時即為編輯狀態)
 *
 * @param {String} page 輸入清單頁名稱, 為 'targets'、'pemis'、'grups'、'users' 其一
 * @param {*} showMode 輸入該頁之 showModeEdit* 設定值, 只有 'y' 為顯示開關
 * @param {*} mode 輸入該頁之 modeEdit* 設定值, 只有 'y' 為編輯狀態; 使用者頁另可為 'for:grups'(只可改所屬群組)
 * @returns {Boolean} 回傳是否可編輯, false 為唯讀
 */
function isPageEditable(page, showMode, mode) {
    return showMode === 'y' || mode === 'y' || (page === 'users' && mode === 'for:grups')
}


//SAVE_PAGES: 四個寫入函數各由哪些清單頁之畫面送出(前端 $fapi.updateXxx 之呼叫處全集, 由 test/unit-editMode.test.mjs 靜態釘住):
//各頁自己之存檔, 以及群組頁開啟之「所屬使用者」對話框(updateUsers)、權限頁開啟之「所屬群組」對話框(updateGrups), 後兩者之可否編輯取自開啟它之頁.
//任一可送出該函數之頁可編輯即不拒絕: 只看該表自己之兩鍵, 會使「群組頁可編、使用者頁唯讀」之部署無法於群組頁存所屬使用者
const SAVE_PAGES = Object.freeze({
    updateTargets: Object.freeze(['targets']),
    updatePemis: Object.freeze(['pemis']),
    updateGrups: Object.freeze(['grups', 'pemis']),
    updateUsers: Object.freeze(['users', 'grups']),
})


//PICK_KEYS: 由他頁開啟之對話框所能改之欄位(「所屬使用者」只改 users.cgrups,「所屬群組」只改 grups.cpemis)
const PICK_KEYS = Object.freeze({
    updateGrups: Object.freeze(['cpemis']),
    updateUsers: Object.freeze(['cgrups']),
})


/**
 * 建立「寫入函數可採納哪些變更」之判定函數
 *
 * 該表自己之頁(SAVE_PAGES 之首項)可編輯者採納全部變更; 自己之頁唯讀而他頁可編輯者, 畫面只能由他頁之對話框改一個指派欄, 故只採納該欄, 其餘欄位、新增、刪除與順序以資料庫現值為準;
 * 使用者頁為 'for:grups' 者該頁亦只能改 cgrups, 同樣只採納該欄
 *
 * @param {Object} kpMode 輸入四個清單頁之設定值物件, 如 { targets: { showMode, mode }, pemis, grups, users }
 * @returns {Function} 回傳 (funcName) => Object, 內含 editable(布林, 能送出該函數之畫面皆唯讀, 或非所列之寫入函數時為 false)與 pickKeys(只採納之欄位名陣列, null 為採納全部變更)
 */
function createFuncEditable(kpMode) {
    let modeOf = (page) => [page, get(kpMode, `${page}.showMode`), get(kpMode, `${page}.mode`)]
    return (funcName) => {
        let pages = Object.hasOwn(SAVE_PAGES, funcName) ? SAVE_PAGES[funcName] : []
        if (!pages.some((page) => isPageEditable(...modeOf(page)))) {
            return { editable: false, pickKeys: null }
        }
        let [own, showMode, mode] = modeOf(pages[0])
        let isFull = isPageEditable(own, showMode, mode) && !(own === 'users' && mode === 'for:grups')
        return { editable: true, pickKeys: isFull ? null : [...PICK_KEYS[funcName]] }
    }
}


export { isPageEditable, SAVE_PAGES, PICK_KEYS }
export default createFuncEditable
