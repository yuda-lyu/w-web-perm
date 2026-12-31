//主鍵 id 之字串形式: 前端與伺服端以 id 比對列時共用(規則見 sgud/rule/rulebook.md 索引之 R-ORM-04、R-REL-PAIR-01)
//本檔無外部相依


/**
 * 取主鍵值之字串形式: 非空字串原樣; 有限數字取其字串(同伺服端寫入前之主鍵正規化, 庫內即如此存放); 其餘(空字串、NaN、±Infinity、布林、物件、null、undefined)視為無主鍵, 回傳null
 *
 * 空字串視為未給主鍵(寫入時由資料層補值), 故不回傳空字串: 兩列之 id 皆為空字串時不是同一列
 *
 * @param {*} v 輸入主鍵值(列之 id 欄位值, 非整列)
 * @returns {String|null} 回傳主鍵之字串形式, 無主鍵回傳null
 * @example
 *
 * console.log(toId('u1'), toId(5), toId(''), toId(NaN), toId(null))
 * // => u1 5 null null null
 *
 */
function toId(v) {
    if (typeof v === 'string' && v !== '') {
        return v
    }
    if (typeof v === 'number' && Number.isFinite(v)) {
        return String(v)
    }
    return null
}


export default toId
