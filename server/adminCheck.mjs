/**
 * 是否為系統管理者: perm users 表之列 isActive 為 'y' 且 isAdmin 為 'y'(自有屬性、嚴格相等, 其餘值一律視為否)
 *
 * 判準單一擁有者(R-ADMIN-ONLY-01): 資料通道連線閘(checkToken)、資料通道執行身分(getUserIdByToken)、後台登入檢查(/api/getUserByToken)與寫入函數之角色檢查(requireAdmin)都只呼叫本函數.
 * perm 以自身 users 表為權威, 不採外部 token(getUserByToken)宣稱之 isAdmin; 呼叫端須傳入 perm users 表之列(getTokenUser 反查所得, 或 requireAdmin 新鮮讀取之列), 不得傳 token 使用者物件.
 * 只認自有屬性: 原型鏈上繼承而來之 isAdmin／isActive 不算(防禦性, 資料庫列恆為自有屬性).
 *
 * @param {*} row 輸入 perm users 表之列(任何值)
 * @returns {Boolean} 回傳是否為有效之系統管理者
 */
function isAdminRow(row) {
    if (row === null || typeof row !== 'object' || Array.isArray(row)) {
        return false
    }
    let has = (k) => Object.hasOwn(row, k)
    return has('isActive') && has('isAdmin') && row.isActive === 'y' && row.isAdmin === 'y'
}


/**
 * 系統服務用途之外部 id 前綴: 上游(w-web-sso)對系統服務用途(應用系統金鑰本身, 不綁使用者)反查回 id 恆為 'app:<金鑰主鍵>', 且 sso 拒收以此前綴開頭之使用者主鍵(保留前綴);
 * 本套件之 users 表亦不收以此前綴開頭之主鍵(R-APP-ID-01), 故以此前綴開頭之 id 不代表使用者(使用者用途綁定之使用者其 id 是該使用者之主鍵, 不以此前綴開頭).
 * 判準單一擁有者: 此前綴只在本檔定義與比對.
 */
const SYSTEM_APP_ID_PREFIX = 'app:'


/**
 * 是否為系統服務用途專用之 id(以 'app:' 開頭之字串; 區分大小寫、不 trim)
 *
 * 兩用: 認定身分種類(isSystemApp), 以及 users 表寫入前拒收此類主鍵與登入識別(keyCheck.checkUsersWrite、syncCore; R-APP-ID-01).
 *
 * @param {*} id 輸入 id(任何值)
 * @returns {Boolean} 回傳是否為系統服務用途專用之 id
 */
function isSystemAppId(id) {
    return typeof id === 'string' && id.startsWith(SYSTEM_APP_ID_PREFIX)
}


/**
 * 外部反查結果之身分種類是否為「應用系統 token・系統服務用途」(R-APP-TOKEN-01; 跨套件原則〈使用者身分驗證原則〉二之二)
 *
 * 種類先於一切認定, 且只看自有屬性 id 是否以 'app:' 開頭: 為真者代表外部應用系統本身, 各入口一律不查 perm users 表(任何欄位), 等級只看反查結果, 不因使用者表之內容而異;
 * 等級不足者拒絕, 不得改走使用者流程. 不看 isApp、isAdmin(那是等級, 見 isSystemAppUser、isExtAdminUser), 亦不看 email、name.
 *
 * @param {*} user 輸入部署方 getUserByToken 回傳之外部使用者物件(任何值)
 * @returns {Boolean} 回傳是否為系統服務用途
 */
function isSystemApp(user) {
    if (user === null || typeof user !== 'object' || Array.isArray(user)) {
        return false
    }
    return Object.hasOwn(user, 'id') && isSystemAppId(user.id)
}


/**
 * 系統服務用途是否具後台登入檢查與資料通道之等級(R-APP-TOKEN-01; 跨套件原則〈使用者身分驗證原則〉二之一第 3 點、二之二)
 *
 * 判準單一擁有者: 種類為系統服務用途(isSystemApp), 且 isApp 為 'y'、isAdmin 為 'y'(自有屬性、嚴格相等, 其餘值一律視為否).
 * 本函數只回答「外部宣稱」, 不是授權: 仍須經部署方 verifyAppUser. 不看 perm users 表: 表中有無同 id、同 email、同 name 之列皆不影響.
 * 應用系統路由(getPermUserInfor、syncAndReplaceTabs)不用本判準, 改用只看 isAdmin 之 isExtAdminUser(相容).
 * 使用者用途之應用系統 token(以 userId 綁定使用者)其反查回所綁使用者之實際資料(isApp 為 'y'、id 為該使用者之主鍵而非 'app:' 開頭): 在 perm users 表者以 perm 列判定;
 * 不在表者(如只存在於 sso 之系統管理者)於後台與資料通道被拒, 與其自身使用者 token 相同.
 *
 * @param {*} user 輸入部署方 getUserByToken 回傳之外部使用者物件(任何值)
 * @returns {Boolean} 回傳系統服務用途是否具後台與資料通道之等級(外部宣稱)
 */
function isSystemAppUser(user) {
    return isSystemApp(user) && Object.hasOwn(user, 'isApp') && user.isApp === 'y' && Object.hasOwn(user, 'isAdmin') && user.isAdmin === 'y'
}


/**
 * 外部反查結果是否宣稱為系統管理者(僅供應用系統路由對系統服務用途, 以及不在 perm users 表之其他呼叫者認定等級; perm-run02①, 原則二.8 改版預設相容)
 *
 * 判準單一擁有者: 只看自有屬性 isAdmin 是否嚴格等於 'y'; 不要求 isApp(舊版 sso 之應用系統身分即 isAdmin='y', 未轉傳 isApp 之既有部署升版後不中斷)、不要求 'app:' 前綴, 等級判準本身也不檢查 id 形狀
 * (id 是否為非空字串: /syncAndReplaceTabs 另要求才可作稽核欄; /api/getPermUserInfor 不使用呼叫者 id, 維持 1.1.15 行為, 契約上 getUserByToken 本就須提供 id).
 * 只用於 /api/getPermUserInfor、/syncAndReplaceTabs; 非系統服務用途而在 perm users 表者一律以 perm 列(isAdminRow)為準; 後台登入檢查、資料通道、requireAdmin 不得使用本函數(那些入口用 isSystemAppUser 之嚴格認定).
 * 部署方 verifyAppUser 照舊套用(只能再收緊).
 *
 * @param {*} user 輸入部署方 getUserByToken 回傳之外部使用者物件(任何值)
 * @returns {Boolean} 回傳外部反查結果是否宣稱 isAdmin 為 'y'
 */
function isExtAdminUser(user) {
    if (user === null || typeof user !== 'object' || Array.isArray(user)) {
        return false
    }
    return Object.hasOwn(user, 'isAdmin') && user.isAdmin === 'y'
}


export { isAdminRow, isSystemAppId, isSystemApp, isSystemAppUser, isExtAdminUser }
export default isAdminRow
