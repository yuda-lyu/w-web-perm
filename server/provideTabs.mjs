import get from 'lodash-es/get.js'
import genPm from 'wsemi/src/genPm.mjs'
import haskey from 'wsemi/src/haskey.mjs'
import isarr1 from 'wsemi/src/isarr1.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import isHttpUrl from 'wsemi/src/isHttpUrl.mjs'
import ltdtpick from 'wsemi/src/ltdtpick.mjs'
import fetchJson from '../src/fetchJson.mjs'


//kpKs
//perm-run03 起外部匯入依來源鍵 srcKey 差異同步(R-IMPORT-01、dspec/外部匯入之定義與機制.md): 每列須帶外部自訂之 srcKey(同一 from 內唯一且穩定), **不得送出 id**(內部主鍵由本系統產生, 送 id 整批拒收 idNotAllowed);
//targets 之 id 即標的名稱, 外部匯入時由 srcKey 衍生(id＝srcKey), 故 targets 亦只送 srcKey
let ks_targets = [
    'srcKey',
    'order', //order大部分由外部給予, 得要開啟
    'description',
    'from',
    // 'userId',
    // 'timeCreate',
    // 'userIdUpdate',
    // 'timeUpdate',
]
let ks_pemis = [
    'srcKey',
    'order', //order大部分由外部給予, 得要開啟
    'name',
    'description',
    'from',
    'crules',
    // 'userId',
    // 'timeCreate',
    // 'userIdUpdate',
    // 'timeUpdate',
]
let ks_grups = [
    'srcKey',
    'order', //order大部分由外部給予, 得要開啟
    'name',
    'description',
    'from',
    'cpemis',
    // 'userId',
    // 'timeCreate',
    // 'userIdUpdate',
    // 'timeUpdate',
]
let ks_users = [
    'srcKey',
    'order', //order大部分由外部給予, 得要開啟
    'name',
    'email',
    'description',
    'from',
    'cgrups',
    'isAdmin',
    'isActive',
    // 'userId',
    // 'timeCreate',
    // 'userIdUpdate',
    // 'timeUpdate',
]
let kpKs = {
    ks_targets,
    ks_pemis,
    ks_grups,
    ks_users,
}


//URL_BASE: 供檢核相對網址用之基底(瀏覽器端可給同源之相對網址), 只用於判定, 不影響送出之網址
let URL_BASE = 'http://localhost/'


/**
 * 將外部來源之資料送至權限伺服器, 依 srcKey 差異同步至指定資料表
 *
 * 引數於送出前檢核, 無效者以固定鍵拒絕而不送出請求
 *
 * @param {String} url 輸入接入網址, 例如 http://localhost:11006/syncAndReplaceTabs?keyTable={keyTable}&token={token}, 瀏覽器端可為相對網址
 * @param {String} keyTable 輸入資料表名, 為 'targets'、'pemis'、'grups'、'users' 其一
 * @param {String} from 輸入資料來源名稱, 為非空字串
 * @param {Array} rows 輸入資料列陣列, 至少一列, 各列須帶 srcKey 而不得帶 id
 * @returns {Promise} 回傳Promise, resolve回傳伺服器之成功訊息, reject回傳 'invalidUrl'、'invalidKeyTable'、'invalidFrom'、'invalidRows'、伺服器之錯誤訊息, 或連線失敗之 { kind, status, message }
 */
async function provideTabs(url, keyTable, from, rows) {

    //pm
    let pm = genPm()

    //check url, from, rows
    if (!isHttpUrl(url, { base: URL_BASE })) {
        return Promise.reject('invalidUrl')
    }
    if (!isestr(from)) {
        return Promise.reject('invalidFrom')
    }
    if (!isarr1(rows)) {
        return Promise.reject('invalidRows')
    }

    //ks
    if (!haskey(kpKs, `ks_${keyTable}`)) {
        return Promise.reject('invalidKeyTable')
    }
    let ks = kpKs[`ks_${keyTable}`]
    // console.log('ks', ks)

    //ltdtpick
    rows = ltdtpick(rows, ks)
    // console.log('rows', rows)

    //rin
    let rin = {
        from,
        rows,
    }
    // console.log('rin', rin)

    //post, 內建 fetch(不依賴 axios); fetchJson 直接 resolve JSON envelope(原 axios 之 res.data),
    //網路錯誤 / 非 2xx / 非 JSON 回應 reject { kind, status, message }(原為 AxiosError)
    await fetchJson(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify(rin),
    })
        .then((data) => {
            // console.log('then', data)
            let state = get(data, 'state')
            let msg = get(data, 'msg', '')
            if (state === 'success') {
                pm.resolve(msg)
            }
            else {
                pm.reject(msg)
            }

        })
        .catch((err) => {
            // console.log('catch', err)
            pm.reject(err)
        })

    return pm
}


export default provideTabs
