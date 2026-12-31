import path from 'path'
import isobj from 'wsemi/src/isobj.mjs'
import fsReadJson from 'wsemi/src/fsReadJson.mjs'
import chkFsResult from 'wsemi/src/chkFsResult.mjs'


//STATE_TXT: 讀檔失敗之原因文字(鍵為 fsReadJson 之 state)
const STATE_TXT = {
    missing: '找不到匯出檔',
    corrupt: '匯出檔不是合法之 JSON',
    unreadable: '匯出檔無法讀取',
}


/**
 * 讀取離線稽核工具之匯出檔(各表為列陣列之 JSON)
 *
 * 失敗時拋出固定原因加檔名之訊息, 不含檔案內容與所在路徑(JSON 剖析錯誤之原文會帶出內容片段, 匯出檔含個資)
 *
 * @param {String} fp 輸入匯出檔路徑
 * @returns {Object} 回傳匯出檔內容 { users, grups, pemis, targets }; 內容不是物件(如 []、null)者視為沒有資料而拋錯
 */
function readExport(fp) {
    let name = path.basename(fp)
    let r = fsReadJson(fp)
    let data = chkFsResult(r, `${STATE_TXT[r.state] || STATE_TXT.unreadable}: ${name}`)
    if (!isobj(data)) {
        throw new Error(`沒有資料, 匯出檔內容須為 { users, grups, pemis, targets }: ${name}`)
    }
    return data
}


/**
 * 命令列引數之「--名稱=值」拆成「--名稱 值」兩個引數(僅所列之名稱), 使兩種寫法同義
 *
 * @param {Array} args 輸入命令列引數陣列
 * @param {Array} names 輸入帶值之選項名稱陣列, 如 ['--mapping-by']
 * @returns {Array} 回傳拆解後之引數陣列
 */
function splitArgs(args, names) {
    return args.flatMap((a) => {
        let name = names.find((n) => a.startsWith(`${n}=`))
        return name === undefined ? [a] : [name, a.slice(name.length + 1)]
    })
}


export { splitArgs }
export default readExport
