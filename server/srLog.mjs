import get from 'lodash-es/get.js'
import isestr from 'wsemi/src/isestr.mjs'
import iseint from 'wsemi/src/iseint.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import getDiagShape from 'wsemi/src/getDiagShape.mjs'
import getDiagBriefErr from 'wsemi/src/getDiagBriefErr.mjs'
import maskDiagText from 'wsemi/src/maskDiagText.mjs'
import WSyslog from 'w-syslog/src/WSyslog.mjs'


let init = (opt = {}) => {

    //fdLog, 有效性由入口(WWebPerm 之 opt.logFd)檢查
    let fdLog = get(opt, 'logFd', './logs')

    //interval, 只收 'hr'、'day'(w-syslog 對其他值會改為每日一檔, 故於此取本套件之預設)
    let rd = getOptReader('w-web-perm', opt)
    let interval = rd.enum('logInterval', 'hr', ['hr', 'day'])

    //numKeep, settings 之 logNumKeep (opt-in): 未給(undefined、null、'')採 w-syslog 預設 (hr: 365*24, day: 365); 給了而非 1 至 1000000000 之整數(數字字串亦可)即拋固定訊息(不帶輸入值), 同 w-web-sso (R-OPT-01)
    let numKeep = rd.strict('logNumKeep', null, (v) => v === '' || iseint(v, { min: 1, max: 1e9 }), 'an integer from 1 to 1000000000')
    let o = { fdLog, interval }
    if (numKeep !== null && numKeep !== '') {
        o.numKeep = Number(numKeep)
    }

    let srLog = WSyslog(o)
    // srLog.info({ event: 'runner', msg: 'start' })
    // srLog.warn({ event: 'monitor-memory', msg: 'usage-high', ratio: 85.4 })
    // srLog.error({ event: 'crash', msg: 'db connection', code: 500 })

    return srLog
}


//本檔為 server 端 log 檔(srLog, w-syslog)寫入內容之單一處置點, 規格為主控 dspec〈診斷輸出與遮罩〉D6(2026-12-15; 規則見 sgud/rule/rulebook_security_diag.md R-LOG-01, ADR 見 spec/設計要點與取捨.md ADR-053):
//- 可原文: 使用者主鍵(userId; 應用金鑰身分 app:<tokens.id> 比照)、事件名、結果 key、固定之表名(keyTable 之白名單值、holder)、筆數與欄位名、列號(請求來源之字串仍須單行化並限長)
//- 須遮罩: 資料值(重複列與無效列之 id、name、email 等欄位內容)不寫, 只寫欄位名、列號、筆數或 getDiagShape 形狀
//- 後端或資料庫之錯誤原文不寫, 只寫 getDiagBriefErr 摘要; 不寫資料列主鍵(使用者主鍵除外); 密碼不寫, 權杖不入 srLog(console 之權杖經 wsemi maskDiagToken)
//- 一律直接以 wsemi 之 maskDiagText / maskDiagToken / maskDiagHttpUrl / getDiagBriefErr / getDiagShape 處理, 本檔不轉出(不再匯出)這些函數, 只留本套件語意之組合(見下)


//LOG_TEXT_OPT: 請求來源之字串(from、keyTable、userId 查詢參數、origin 等)寫入 log 前之 maskDiagText 設定: 單行化(控制字元、格式字元含雙向字元換成 ?)並限長 256(code point), 超過者截斷接 ...
export const LOG_TEXT_OPT = Object.freeze({ oneline: true, maxLen: 256 })


//LOG_ERR_OPT: 錯誤原文改寫摘要(getDiagBriefErr)之設定, 輸出行內字串 '(errType errCode)'; 本套件可搭配任一 w-orm-*, 故宣告 wsemi 之全部資料庫代碼集合(與 w-web-sso 同一組); 巢狀錯誤鍵為 sequelize 之 original、parent 與標準之 cause
//  與 WWebPerm.mjs 之 console 診斷(getDiagBriefErr 預設設定)為不同設定, 互不影響
export const LOG_ERR_OPT = Object.freeze({
    format: 'text',
    codes: Object.freeze(['sqlstate', 'sqlite', 'mysql', 'mssql', 'mongo', 'mongoServer', 'lmdb', 'level']),
    nested: Object.freeze(['original', 'parent', 'cause']),
})


//logText: 請求來源之值寫入 log 前之處置: 字串經 maskDiagText(單行化、限長、順帶遮憑證樣式), 非字串(陣列、物件、數字、undefined 等)只給 getDiagShape 形狀, 不原樣回傳
//  maskDiagText 對非字串原樣回傳(不處理), 故須先分型別, 這是本函數存在之唯一理由
export function logText(v) {
    return typeof v === 'string' ? maskDiagText(v, [], LOG_TEXT_OPT) : getDiagShape(v)
}


//RE_RES_KEY: 結果 key 之形狀(語系 key 與本套件固定之英文詞彙: 英數字起頭, 其後為英數字、空白與 _ . : - [ ], 不以空白結尾, 至多 128 字元); 含引號、@、=、括號、逗號、斜線、非 ASCII 字元(信箱、姓名、欄位值、資料庫訊息常見者)之字串不是 key
let RE_RES_KEY = /^[A-Za-z0-9](?:[A-Za-z0-9 _.:\-[\]]{0,126}[A-Za-z0-9_.:\-[\]])?$/


//logResKey: 結果 key(api 或 kpfun 之失敗原因, 即回給前端之語系 key 或本套件之固定字面值)寫入 log 前之處置(D6: 結果鍵為固定字串, 可原文):
//  字串且為 key 之形狀(RE_RES_KEY)者經 logText 單行化與限長後照記; 其餘之字串(長句、含引號、@、=、括號或非 ASCII 字元者, 如上游以字串 reject 夾帶之資料庫訊息或資料值)、Error 與其他非字串之值, 不寫原文, 只給 getDiagBriefErr 摘要
//  形狀判定為縱深防禦之啟發式, 不保證「字串必為固定 key」: 以字串 reject 之上游元件若夾帶僅含英數字與空白之文字, 仍會照記(殘餘風險見 ADR-053 與 README)
export function logResKey(msg) {
    return (typeof msg === 'string' && RE_RES_KEY.test(msg)) ? logText(msg) : getDiagBriefErr(msg, LOG_ERR_OPT)
}


//logMsgKey: 連線閘等「訊息」寫入 log 前之處置: 為本套件固定之語系 key(isKey 回 true 者)才照記, 否則(後端或資料庫之錯誤、未預期之值)只給 getDiagBriefErr 摘要
export function logMsgKey(msg, isKey) {
    if (isestr(msg) && isKey(msg)) {
        return msg
    }
    return getDiagBriefErr(msg, LOG_ERR_OPT)
}


export default init
