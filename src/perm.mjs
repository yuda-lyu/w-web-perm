import get from 'lodash-es/get.js'
import each from 'lodash-es/each.js'
import isestr from 'wsemi/src/isestr.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import isThenable from 'wsemi/src/isThenable.mjs'
import genPm from 'wsemi/src/genPm.mjs'
import pmInvResolve from 'wsemi/src/pmInvResolve.mjs'
import setOwnKey from 'wsemi/src/setOwnKey.mjs'
import getDiagBriefErr from 'wsemi/src/getDiagBriefErr.mjs'
import fetchJson from './fetchJson.mjs'
import getOwn from './js/getOwn.mjs'


//callBack: 執行使用端回呼; 其同步拋錯與回傳之 Promise(或 thenable)被拒皆於此攔下並交 onErr, 不影響呼叫端之流程, 不等候其完成
function callBack(fn, v, onErr) {
    if (!isfun(fn)) {
        return
    }
    try {
        let r = fn(v)
        if (isThenable(r)) {
            Promise.resolve(r).catch(onErr)
        }
    }
    catch (err) {
        onErr(err)
    }
}


/**
 * 建立權限查詢物件, 供外部系統(瀏覽器或 Node.js)連線取得一位使用者之權限, 其後於本地判斷標的是否啟用
 *
 * 回傳物件之 conn(url, opt) 連線並載入權限資料:
 * - url 須為非空字串且含 'token=', 否則同步拋出 Error; 網址之路徑與其餘參數依所用之端點(getPerm 或 getPermUserInfor)
 * - 回傳之 Promise 只依連線結果落定: 成功 resolve 權限資料, 失敗 reject 失敗原因(網路或解析失敗為 { kind, status, message }, 伺服器回覆失敗者為其錯誤鍵)
 * - opt.permSuccess(權限資料)、opt.permError(失敗原因)於 Promise 落定之前呼叫, 不等候其回傳之 Promise. 回呼自己拋錯或其 Promise 被拒時, 只在 console 輸出一則固定文字之診斷, 不改變落定結果; permSuccess 出錯不會呼叫 permError
 * - 可重複呼叫 conn 以更新資料, 失敗者保留前次成功載入之資料
 *
 * @returns {Object} 回傳物件, 含 conn(url, opt)、isInit()(是否已成功載入)、getUser()(使用者資料物件)、getRules()(規則陣列 [{ name, isActive }])、getKpRule()(標的名稱對 'y'／'n' 之物件)、active(key)(標的是否啟用, 回傳 'y' 或 'n', 查無者為 'n')
 * @example
 *
 * import perm from 'w-web-perm/src/perm.mjs'
 *
 * let url = 'http://localhost:11006/api/getPerm?token={token}'
 * let p = perm()
 *
 * async function test() {
 *     await p.conn(url, {
 *         permSuccess: (data) => console.log('loaded', data.rules.length),
 *         permError: (err) => console.log('failed', err),
 *     })
 *     console.log(p.active('target-1'))
 *     // => 'y' 或 'n'
 * }
 * test()
 *     .catch((err) => {
 *         console.log(err)
 *     })
 *
 */
function perm() {

    //pmd
    let pmd = null
    let _user = {}
    let _rules = []
    let _kpRule = {}

    //conn
    let conn = (url, opt = {}) => {

        //check
        if (!isestr(url)) {
            throw new Error(`invalid url`)
        }
        if (url.indexOf('token=') < 0) {
            throw new Error(`url does not include 'token='`)
        }
        //註: conn() 為通用連線, getPerm 之 url 僅含 token=、getPermUserInfor 才含 userId=,
        //故此處不強制 userId=（端點專屬之 userId 驗證由後端對應 handler 負責）。

        //permSuccess
        let permSuccess = get(opt, 'permSuccess')

        //permError
        let permError = get(opt, 'permError')

        //pm
        let pm = genPm()

        //get, 內建 fetch(不依賴 axios): fetchJson 直接 resolve JSON envelope, 故 pmInvResolve 不再需 thenExtractData(原為取 axios res.data)
        //失敗時 permError / reject 收到 { kind: 'request'|'parse', status, message }(原為 AxiosError), 或後端 envelope 之 msg
        let pms = fetchJson(url)
        pms = pmInvResolve(pms)
        pms
            .then((res) => {
                // console.log('perm.getPerm then', res)
                pmd = res
                genUser()
                genRules()
                genKpRule()
                callBack(permSuccess, pmd, (errCb) => {
                    console.log('perm.conn permSuccess error', getDiagBriefErr(errCb))
                })
                pm.resolve(pmd)
            })
            .catch((err) => {
                // console.log('perm.getPerm catch', err)
                callBack(permError, err, (errCb) => {
                    console.log('perm.conn permError error', getDiagBriefErr(errCb))
                })
                pm.reject(err)
            })

        return pm
    }

    let isInit = () => {
        return pmd !== null
    }

    let genUser = () => {
        _user = get(pmd, `user`, {})
    }

    let genRules = () => {
        _rules = get(pmd, `rules`, [])
    }

    let genKpRule = () => {
        let kpRule = {}
        each(_rules, (v) => {

            //name
            let name = get(v, 'name', '')
            if (!isestr(name)) {
                return true //跳出換下一個
            }

            //isActive
            let _isActive = get(v, 'isActive', '')
            let isActive = _isActive === 'y' ? 'y' : 'n'

            //save, 以 setOwnKey 設為自有屬性: 規則名為使用者資料, 一般物件以 kpRule['__proto__'] = 'y' 指派時字串被忽略而無法授權(規則帳本 R-AUTH-PATH-01);
            //_kpRule 維持一般物件, 使 getKpRule() 對外型別不變(外部應用可能呼叫其 hasOwnProperty 等方法)
            setOwnKey(kpRule, name, isActive)

        })
        _kpRule = kpRule
    }

    //kp
    let kp = {
        conn,
        isInit,
        getUser: () => {
            return _user
        },
        getRules: () => {
            return _rules
        },
        getKpRule: () => {
            return _kpRule
        },
        // rule: (key) => {
        //     return get(_kpRule, key, '')
        // },
        active: (key) => {
            //key 為標的名稱(資料): 自有屬性查值, 不解析路徑、不取繼承屬性(lodash get 會使只授權 A 時 'A.0'、'A[0]' 得 y)
            let _isActive = getOwn(_kpRule, key, '')
            let isActive = _isActive === 'y' ? 'y' : 'n'
            return isActive
        },
    }

    return kp
}


export default perm
