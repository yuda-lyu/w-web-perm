import isenum from 'wsemi/src/isenum.mjs'


/**
 * 取清單頁之欄寬(px): 設定值(伺服端 opt.width*, 經 getWebInfor 帶來)為正數或正數字串時取其數值, 其餘(未給、空字串、0、負數、非十進位寫法、±Infinity 等)取預設值
 *
 * @param {*} v 輸入設定值
 * @param {Number} def 輸入預設欄寬
 * @returns {Number} 回傳欄寬
 * @example
 *
 * console.log(getColWidth('250', 300), getColWidth(0, 300), getColWidth('', 300))
 * // => 250 300 300
 *
 */
function getColWidth(v, def) {
    return isenum(v, { use: 'positive' }) ? Number(v) : def
}


export default getColWidth
