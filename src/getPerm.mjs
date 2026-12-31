import get from 'lodash-es/get.js'
import isestr from 'wsemi/src/isestr.mjs'
import iseobj from 'wsemi/src/iseobj.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import fetchJson from './fetchJson.mjs'


/**
 * 以使用者之 token 向權限伺服器取得其權限資料
 *
 * 前後端皆可用; 每次呼叫送出一次 GET 請求, 不快取亦不重試. 權限伺服器之網址由呼叫端提供
 *
 * @param {String} url 輸入權限伺服器之網址, 須含 'token={token}', 其中 '{token}' 會代換為經編碼之 tokenTar, 例如 'http://localhost:11006/api/getPerm?token={token}'
 * @param {String} tokenTar 輸入使用者之 token, 為非空字串
 * @param {Object} [opt={}] 輸入設定物件, 預設 {}
 * @param {Function} [opt.funConvertPerm] 輸入權限資料之轉換函數, 傳入取得之權限資料, 回傳轉換後之非空物件或以其落定之 Promise, 未給則不轉換
 * @returns {Promise} 回傳 Promise, 於請求與轉換皆完成後落定; resolve 回傳權限資料物件, 內容為該使用者之資料加上 grupsNames(有效群組名稱, 以分號連接)與 rules(各管控對象之有效權限);
 *   reject 回傳固定字串: 'invalidUrl'、'invalidTokenTar'、'noTokenInUrl'(引數無效, 不送出請求)、'cannotGetUserByUrl'(連線失敗或回應非 2xx)、
 *   'cannotGetUserDataByUrl'(回應不是 JSON, 或伺服器回覆失敗)、'noUserDataByUrl'(權限資料不是非空物件)、'noUserDataAfterConvert'(轉換函數拋錯、被拒或未回傳非空物件)
 * @example
 *
 * import getPerm from 'w-web-perm/src/getPerm.mjs'
 *
 * let ur = await getPerm('http://localhost:11006/api/getPerm?token={token}', '{token-of-user}')
 * console.log(ur.grupsNames, ur.rules)
 *
 */
async function getPerm(url, tokenTar, opt = {}) {
    let errTemp = null
    let isErr = false //以旗標判斷是否失敗, 不以錯誤值判斷(錯誤值本身可為 null)

    //check
    if (!isestr(url)) {
        return Promise.reject('invalidUrl')
    }
    if (!isestr(tokenTar)) {
        return Promise.reject('invalidTokenTar')
    }

    //funConvertPerm
    let funConvertPerm = get(opt, 'funConvertPerm')

    //url
    if (url.indexOf('token={token}') < 0) {
        return Promise.reject('noTokenInUrl')
    }
    //代入: 值經 encodeURIComponent 並以 split / join 取代(ADR-023); 不用 replaceAll——其取代字串會解讀 $` $& $' 等樣式(可把佔位符前之網址前綴複製進查詢值),
    //不編碼時 + 被伺服端解成空白、& 與 = 形成額外參數. 對 UUID、英數與 -_.~ 為恆等轉換
    url = url.split('{token}').join(encodeURIComponent(tokenTar))
    // console.log('getPerm: url', url)

    //get, 內建 fetch(不依賴 axios); 網路錯誤或非 2xx → cannotGetUserByUrl, 回應非 JSON → cannotGetUserDataByUrl(對齊 axios 時期語意)
    let data = await fetchJson(url)
        .catch((err) => {
            isErr = true
            errTemp = err
        })

    //check
    if (isErr) {
        if (get(errTemp, 'kind') === 'parse') {
            return Promise.reject('cannotGetUserDataByUrl') //取得使用者資訊失敗
        }
        return Promise.reject('cannotGetUserByUrl') //由SSO取得使用者資訊錯誤
    }

    //state
    let state = get(data, 'state', '')

    //msg
    let msg = get(data, 'msg')

    //check
    if (state !== 'success') {
        return Promise.reject('cannotGetUserDataByUrl') //取得使用者資訊失敗
    }

    //ur
    let ur = msg
    // console.log('getPerm ur(msg)', ur)

    //check
    if (!iseobj(ur)) {
        return Promise.reject('noUserDataByUrl')
    }

    //check
    if (isfun(funConvertPerm)) {

        //funConvertPerm, 同步拋錯或 reject 一律 reject 'noUserDataAfterConvert'(部署方之錯誤原文不上拋, ADR-023)
        try {
            ur = await funConvertPerm(ur) //await 於 try 內: 同步拋錯、reject 與 thenable 之 reject 皆攔截; 非 Promise 之回傳原樣取得
        }
        catch (err) {
            return Promise.reject('noUserDataAfterConvert')
        }
        // console.log('getPerm ur(funConvertPerm)', ur)

        //check
        if (!iseobj(ur)) {
            return Promise.reject('noUserDataAfterConvert')
        }

    }

    return ur
}


export default getPerm
