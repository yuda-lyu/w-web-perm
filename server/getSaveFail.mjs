/**
 * 判定資料層 save 之回傳是否逐筆確認成功, 供補償寫入(寫入失敗後把舊列寫回)決定可否記為已還原(cascadeWrite.mjs、syncCore.mjs 共用; 規則帳本 R-REF-CASCADE-01、R-IMPORT-01)
 *
 * 資料層(w-serv-orm)之 save 回傳與輸入等長之陣列, 各筆成功者 ok 為 1、失敗者 ok 為 0. 回傳非陣列、筆數不符、或有任一筆之 ok 不是 1 者, 皆不能確認已寫入, 不視為成功
 *
 * @param {*} rs 輸入資料層 save 之回傳
 * @param {Integer} n 輸入送出之筆數
 * @returns {String} 全部確認成功回傳空字串; 有任一筆 ok 為 0 回傳 'save result ok:0'; 其餘無法確認者回傳 'save result not confirmed'
 */
function getSaveFail(rs, n) {
    let ls = Array.isArray(rs) ? Array.from(rs) : [] //Array.from: 空位亦成為 undefined 而納入檢查(every、some 會跳過空位)
    let okOf = (r) => (r !== null && typeof r === 'object') ? r.ok : undefined
    if (ls.some((r) => okOf(r) === 0)) {
        return 'save result ok:0'
    }
    return (ls.length === n && ls.every((r) => okOf(r) === 1)) ? '' : 'save result not confirmed'
}


export default getSaveFail
