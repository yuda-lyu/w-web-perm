import path from 'path'
import get from 'lodash-es/get.js'
import map from 'lodash-es/map.js'
import keys from 'lodash-es/keys.js'
import join from 'lodash-es/join.js'
import iseobj from 'wsemi/src/iseobj.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import isstr from 'wsemi/src/isstr.mjs'
import isenum from 'wsemi/src/isenum.mjs'
import isarr1 from 'wsemi/src/isarr1.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import isThenable from 'wsemi/src/isThenable.mjs'
import j2o from 'wsemi/src/j2o.mjs'
import strleft from 'wsemi/src/strleft.mjs'
import strright from 'wsemi/src/strright.mjs'
import strdelright from 'wsemi/src/strdelright.mjs'
import pm2resolve from 'wsemi/src/pm2resolve.mjs'
import fsIsFolder from 'wsemi/src/fsIsFolder.mjs'
import fsIsFile from 'wsemi/src/fsIsFile.mjs'
import fsReadText from 'wsemi/src/fsReadText.mjs'
import fsWriteTextAtomic from 'wsemi/src/fsWriteTextAtomic.mjs'
import chkFsResult from 'wsemi/src/chkFsResult.mjs'
import replace from 'wsemi/src/replace.mjs'
import cacheSt from 'wsemi/src/cacheSt.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import genDiagFunLog from 'wsemi/src/genDiagFunLog.mjs'
import WServHapiServer from 'w-serv-hapi/src/WServHapiServer.mjs'
import WServOrm from 'w-serv-orm/src/WServOrm.mjs'
import checkOptRemoved from 'w-serv-orm/src/checkOptRemoved.mjs'
import { SAFE_KEYS } from 'w-serv-orm/src/safeKeys.mjs'
import ds from '../src/schema/index.mjs'
import { getUserRules } from '../src/plugins/mShare.mjs'
import procCore, { toOutKey, pickClientOpt } from './procCore.mjs'
import syncCore from './syncCore.mjs'
import createLockSave from './lockSave.mjs'
import procLang from './procLang.mjs'
import srLogInit, { logText, logResKey, logMsgKey, LOG_ERR_OPT } from './srLog.mjs'
import procStaInfor from './procStaInfor.mjs'
import maskDiagToken from 'wsemi/src/maskDiagToken.mjs'
import maskDiagHttpUrl from 'wsemi/src/maskDiagHttpUrl.mjs'
import getDiagShape from 'wsemi/src/getDiagShape.mjs'
import getDiagBriefErr from 'wsemi/src/getDiagBriefErr.mjs'
import wrapInjected from './wrapInjected.mjs'
import { pickUniqueUser, findLoginUsers, countLoginRows, mapKeyOf } from './keyCheck.mjs'
import { createAuthorizeExec, wrapOperOrm } from './dataChannel.mjs'
import { isAdminRow, isSystemAppId, isSystemApp, isSystemAppUser, isExtAdminUser } from './adminCheck.mjs'
import createRouteResult from './routeResult.mjs'
import createFuncEditable from './editMode.mjs'


//OPT_KEYS: opt 之全部鍵, opt.debug 為 true 時對不在此列之鍵提示(debug、funLog 由讀取器視為已知)
let OPT_KEYS = [
    'serverPort', 'checkTimeoutMs', 'webName', 'webDescription', 'webLogo', 'subfolder', 'urlRedirect', 'showLanguage', 'language',
    'showModeEditTargets', 'showModeEditPemis', 'showModeEditGrups', 'showModeEditUsers', 'modeEditTargets', 'modeEditPemis', 'modeEditGrups', 'modeEditUsers',
    'widthTargetId', 'widthTargetDescription', 'widthPemisName', 'widthPemisDescription', 'widthGrupsName', 'widthGrupsDescription', 'widthUsersName', 'widthUsersEmail', 'widthUsersDescription',
    'mappingBy', 'cascadeRename', 'lockExternalRows', 'kpLangExt', 'logFd', 'logInterval', 'logNumKeep', 'staEventMock',
]


/**
 * 權限伺服器
 *
 * 身分驗證責任(dspec/使用者身分驗證原則.md 第三節, 使用方套件標準註解): 框架(w-converhp、w-serv-hapi、w-serv-webdata、w-serv-orm)不驗證 token, 一律由本套件負責.
 * 連線閘(verifyConn)與執行身分(getUserIdByToken)皆須完整驗證(token 有效、本系統使用者存在且啟用、部署方授權); hapi apis 路由各自驗證; 函數層級另檢查角色或成員; 公開入口只限列名者.
 * 本套件之落實(perm-run01 起「權限後台與資料通道只限系統管理者」, 規則帳本 R-ADMIN-ONLY-01): 資料通道之連線閘(標頭 token, 所有入口: main 之 RPC／表 select／系統函數, 上傳下載各 apiType)與執行身分(請求本體 __sysToken__)、後台登入檢查(/api/getUserByToken)皆經 getAndVerifyAdminUser
 * (外部 getUserByToken → perm users 存在且 isActive='y' → 部署方 verifyClientUser → perm users 表之列 isAdmin='y'; perm 以自身 users 表為權威, 不採 token 宣稱之 isAdmin), 任一關不過函數不執行(一般使用者即使部署方放行亦被拒, 回 userNotAdmin);
 * 一般使用者(isAdmin='n')只能經 /api/getPerm 以 token 查本人權限樹; 改變狀態之 kpFunExt 函數(updateTargets／updatePemis／updateGrups／updateUsers)另保留 perm users 表中有效且 isAdmin='y' 之縱深檢查(requireAdmin), 不符回 userNotAdmin、零寫入;
 * hapi apis 路由: getUserByToken(只限系統管理者)／getPerm(任何通過 verifyClientUser 之有效使用者, 回本人權限樹)驗 client 使用者, getPermUserInfor／syncAndReplaceTabs 驗 app 使用者(套件自行要求系統管理者等級, 再經 verifyAppUser); 無公開入口(前端靜態檔除外).
 * 系統函數(dspec/使用者身分驗證原則.md 二.7、二.8; 規則帳本 R-SYSFUNCS-01): 本套件設定 sysFuncsPublic 為只公開 [sys:getFuncList](函數名稱清單); [sys:polling](輪詢, 取走廣播與同步表時間戳)與 [sys:getTableTags](同步表名與時間戳)須有效身分——
 * 前端元件(w-serv-hapi 1.1.8／w-serv-webdata 1.1.16／w-serv-broadcast 1.1.12 起)於輪詢本體帶 __sysToken__, 每輪經 getUserIdByToken 反查(須為系統管理者; 缺 __sysToken__ 鍵之輪詢不反查, 直接被拒). 因 getUserIdByToken 對空 token 與非系統管理者 fail-closed 且連線閘先擋, [sys:getFuncList] 實際仍須有效系統管理者身分.
 * 登入前前端不連線(src/main.js 之 useWaitToken: true), 不依賴公開之系統函數; 已發布之舊前端建置檔(輪詢不帶 __sysToken__)升版後輪詢被拒, 使用者需重新載入頁面.
 *
 * 診斷輸出(跨套件規格〈診斷輸出與遮罩〉R-DIAG-01; 規則帳本 R-ORM-DIAG-01／02): w-serv-orm 的診斷輸出不走行程標準輸出, 由 wsemi 之 genDiagFunLog 轉寫至 srLog, 一筆一個 warn 事件 { event: 'orm-diag', label, safe }(事件名原為 'WServOrm-diag');
 * 只寫標籤與不含個資之安全摘要(表名與操作、失敗筆數與位置、錯誤類別與機器代碼), 不寫細節(主鍵、資料列、引擎錯誤原文); 轉接器另以 w-serv-orm 公開之 SAFE_KEYS 為 safeKeys(第二道防線: safe 之頂層鍵只留 SAFE_KEYS 所列與恆保留之 errType、errCode, 白名單外之鍵一律丟棄). 外來值(ORM 建構與經 procOrm 讀寫之錯誤)的連線憑證由 w-serv-orm 在其 catch 站點遮罩後才轉出(procOrm 之失敗為固定詞彙), 本套件不重複遮罩.
 * server log(srLog)之內容規則(跨套件規格〈診斷輸出與遮罩〉D6; 規則帳本 R-LOG-01, ADR-053): 可原文者為使用者主鍵(userId; 應用金鑰身分 app:<tokens.id> 比照)、事件名、結果 key(語系鍵)、固定表名、筆數與欄位名、列號與來源 IP;
 * 請求來源之字串(from、keyTable、查詢參數 userId、origin、referer、ip 等)經 server/srLog.mjs 之 logText(wsemi maskDiagText 單行化並限長 256)後才寫, 網址經 wsemi maskDiagHttpUrl; 資料值(重複列與無效列之 id、name、email 等)不寫, 只寫欄位名與列號;
 * 後端與資料庫之錯誤(本套件直接呼叫 woItems 之讀庫、讀回、外部匯入、引用連帶補償、getPerm 之權限樹讀取、連線閘之使用者反查, 及 procOrm 之失敗)不寫原文, 只寫 wsemi getDiagBriefErr 摘要(類別與白名單內之代碼; 取代 ADR-045 之「遮憑證後寫原文」); 語系鍵(固定詞彙)與 msg／key 欄位為固定字面值, 原樣寫.
 * 參數(WOrm、url、db、三個注入函數)無效時, console 只印該參數之型別(如 'invalid url object'), 不印其值; 需要 Node >=20.16.
 * 行程標準輸出(console)之診斷一律不印資料值(R-DIAG-01 D2、輸入參數之檢測機制 V20; 規則帳本 R-CONSOLE-NOVAL-01, ADR-047): 請求驗證失敗與認證階段只印使用者物件／請求本體／查詢參數之鍵名或型別(wsemi 之 getDiagShape,
 * 如 '(keys: id,name)'、'(string)')、錯誤只印類別(wsemi 之 getDiagBriefErr, 如 { errType: 'Error' }), 權杖經 wsemi 之 maskDiagToken、網址經 maskDiagHttpUrl; 錯誤訊息文字不輸出(srLog 亦只寫 getDiagBriefErr 摘要, 見上).
 *
 * token 種類與等級(使用者 2026-10-24 定案, dspec/使用者身分驗證原則.md 二之一; 規則帳本 R-APP-TOKEN-01): 使用者 token(一般使用者／系統管理者)代表登入者, 等級以 perm users 表之列判定; 應用系統 token(部署方 getUserByToken 回傳 isApp 為 'y')分兩種用途——
 * 使用者用途(以 userId 綁定使用者, 反查回所綁使用者之實際資料與 isApp='y'): 以所綁使用者之 perm users 列判定, 與其使用者 token 相同, 不需特別處理;
 * 系統服務用途(不綁使用者, 代表外部應用系統本身)只以反查之 id 認定(規則帳本 R-APP-ID-01): id 以 'app:' 開頭('app:<金鑰主鍵>')者即是, 一律不查 perm users 表, 其 email、name 為空或任何值時結果皆相同;
 * isApp='y' 且 isAdmin='y' 者可用系統管理者之後端服務(後台登入檢查、資料通道、四個寫入函數), 稽核欄記其 id, 等級不符者回 userNotAdmin 而不改以使用者判定; 不可用 /api/getPerm(無「本人」權限樹, 回 cannotGetUserFromPerm). 使用者之主鍵不得以 'app:' 開頭(後台存檔與 /syncAndReplaceTabs 皆整批拒收).
 * 使用者用途綁定「不在 perm users 表之使用者」(如只存在於 sso 之系統管理者)不是系統服務用途(其 id 是該使用者之主鍵, 不以 'app:' 開頭), 於後台與資料通道被拒, 與其自身使用者 token 相同.
 * 應用系統路由(/api/getPermUserInfor、/syncAndReplaceTabs)另採相容認定(改版預設相容): 系統服務用途不查表, 只看反查 isAdmin='y'; 其餘呼叫者在 perm users 表者以該列為準(有效且 isAdmin='y'), 不在表者亦只看反查 isAdmin='y'(兩者皆不要求 isApp; 舊版 sso 之應用系統身分即 isAdmin='y', 未轉傳 isApp 之既有部署升版後不中斷), 一般使用者(isAdmin 非 'y')仍被拒.
 * 高權限功能由專案方評估與負責, 套件不另設限(部署方可於 verifyAppUser 收緊; 系統服務用途經 verifyAppUser(user, from) 判定, from 為各入口名稱).
 *
 * 三個注入函數(getUserByToken、verifyClientUser、verifyAppUser)可同步回傳, 亦可回傳 Promise 或其他有 then 方法之物件(等待其結果, 被拒絕者視同該函數拋錯). 每次呼叫各有時限 opt.checkTimeoutMs, 逾時視同查無使用者或未通過並記警告; 同步執行之函數無法中斷, 時限對其無效.
 * 四個寫入函數於進入時與取得資料表鎖之後各驗一次操作者等級: 等待他人寫入期間被降權、停用或刪除者得 userNotAdmin, 整批不寫入(規則帳本 R-ADMIN-RECHECK-01); POST /syncAndReplaceTabs 之呼叫者以 perm users 表之列判定等級者亦同.
 * POST /syncAndReplaceTabs 於收取請求本體之前即驗證呼叫者, 本體送完後再驗一次, 故一次成功之請求會呼叫 getUserByToken 與 verifyAppUser 各兩次; 未通過者之本體不收取, 回覆後即關閉連線, 本體很大而仍在傳送之請求端可能只看到連線中斷.
 *
 * 畫面為唯讀者後端亦拒絕: 後台各清單頁之 opt.showModeEdit<頁> 與 opt.modeEdit<頁>(<頁> 為 Targets、Pemis、Grups、Users)都不是 'y'(modeEditUsers 另須不是 'for:grups')時該頁為唯讀;
 * 能送出某更新函數之頁都是唯讀時, updateTargets(管理對象頁)、updatePemis(權限頁)、updateGrups(群組頁、權限頁)、updateUsers(使用者頁、群組頁)回 saveTableReadOnly 而不寫入;
 * 該表自己之頁為唯讀而由他頁之對話框送出者(使用者頁唯讀而群組頁可編輯、群組頁唯讀而權限頁可編輯), 只採納該對話框所改之欄(users 之 cgrups、grups 之 cpemis), 其餘欄位、新增、刪除與順序以資料庫現值為準. POST /syncAndReplaceTabs 不受影響.
 *
 * opt 各鍵只讀一次且只讀自有鍵. 給了而無效時, serverPort、mappingBy、logFd、logNumKeep 於建構時拋錯, 其餘各鍵用預設值;
 * opt.debug 為 true 時, 用預設值者與未宣告之鍵各提示一次(每個鍵每個行程一次), 提示只有鍵名與允許之值, 不含所給之值.
 *
 * @class
 * @param {Function} WOrm 輸入資料庫ORM函數
 * @param {String} url 輸入資料庫連線字串，例如w-orm-lmdb為'./db'，或w-orm-mongodb為'mongodb://username:password@$127.0.0.1:27017'
 * @param {String} db 輸入資料庫名稱字串
 * @param {Function} getUserByToken 輸入處理函數，函數會傳入使用者token，通過此函數處理後並回傳使用者資訊物件(可為Promise或其他有then方法之物件)，並至少須提供'id'、'email'、'name'、'isAdmin'欄位，且'isAdmin'限輸入'y'或'n'。另可選提供'isApp'欄位('y'或'n'，未給視同'n'，行為與未提供此欄位之舊版相同)：部署方**須轉傳**上游(如w-web-sso)反查結果之'isApp'，'y'代表此token為應用系統token；使用者用途者(以userId綁定使用者)反查回所綁使用者之實際資料，在權限系統users表者以該列判定；系統服務用途者(不綁使用者，反查回id為'app:<金鑰主鍵>'，只以'app:'開頭認定)一律不查users表，不必提供'email'、'name'，'isApp'與'isAdmin'皆為'y'時可使用系統管理者之後端服務(後台登入檢查、資料通道)，須再經verifyAppUser；使用者用途綁定「不在users表之使用者」(如只存在於sso之系統管理者，其id為該使用者主鍵、不以'app:'開頭)不是系統服務用途，於後台與資料通道被拒，與其自身使用者token相同。應用系統路由(getPermUserInfor、syncAndReplaceTabs)採相容認定：系統服務用途者只看'isAdmin'為'y'；其餘呼叫者在users表者以該列為準(須有效且'isAdmin'為'y')，不在表者亦只看'isAdmin'為'y'(兩者皆不要求'isApp'；舊版sso之應用系統身分即'isAdmin'為'y'，未轉傳'isApp'之既有部署升版後不中斷)，'isAdmin'非'y'者被拒(userNotAdmin)。注意: 系統服務用途以外者，token 回傳之'isAdmin'僅供識別，權限系統對在users表者一律以自身users表該使用者之'isAdmin'欄位值為權威(不在users表者無列可依，應用系統路由只看'isAdmin')，不會被 token 宣稱之值複寫。函數拋錯或reject時視同查無使用者(回自家錯誤key，錯誤原文不回前端、不入log，只於srLog記warn)
 * @param {Function} verifyClientUser 輸入驗證瀏覽使用者身份之處理函數，函數會傳入使用者資訊物件(perm users 表之列)與來源字串from，通過此函數識別後回傳布林值(可為Promise或其他有then方法之物件)，允許使用者回傳true，反之回傳false。from 值域: 'getUserByToken'(登入)、'getPerm'(api/getPerm)、以及資料通道之 apiType 'main'(RPC 與 ORM 執行; 連線閘驗標頭 token、執行身分〔getUserIdByToken〕驗請求本體 __sysToken__, 兩者各經本函數一次, 本體 token 與標頭 token 不同時兩個使用者各自驗證)、'upload-controller'、'upload-slice'、'download-get-filename'、'download-get-file'、'download'；資料通道與登入採同一授權強度(反查 perm users 且 isActive='y' 後再經本函數)；函數拋錯或reject時視同回傳false。本函數收到的是該列之淺層副本，改寫其欄位不影響本套件後續採用之執行身分與角色判定。本函數通過後，本套件另要求資料通道與後台登入(from 為 'getUserByToken'、'main'、'upload-controller' 等)限 perm users 表中 isAdmin 為 'y' 者(一般使用者即使本函數放行亦被拒，回 userNotAdmin)，故本函數不必再以 from 區分系統管理者與一般使用者，但可再收緊；一般使用者查本人權限樹之 /api/getPerm(from 為 'getPerm')仍會呼叫本函數，勿回傳 user.isAdmin === 'y' 而擋掉他們。**勿以 isAdmin 判斷角色**：非系統管理者由本套件統一拒絕並讓畫面顯示「無權進入權限後台」；若本函數先否決非系統管理者，使用者只會看到一般的「拒絕登入」並被轉址，看不到原因。**只有恰為true才通過**：回傳1、'y'、物件等非布林值者一律視為否決，並記一筆警告(只記型別)。本函數否決者（回傳true以外之值、拋錯或逾時，應只為非角色因素，如來源網段、系統別）一律回 userNoPermission，畫面為「拒絕登入」並轉址至opt.urlRedirect（開發環境延遲60秒）
 * @param {Function} verifyAppUser 輸入驗證應用程序使用者身份之處理函數，函數會傳入使用者資訊物件(外部getUserByToken反查結果之淺層副本)與來源字串from，通過此函數識別後回傳布林值(可為Promise或其他有then方法之物件)，允許使用者回傳true，反之回傳false；函數拋錯、reject或逾時視同回傳false。**只有恰為true才通過**：回傳1、'y'、物件等非布林值者一律視為否決，並記一筆警告(只記型別)。本函數通過後，本套件**另自行要求系統管理者等級**(應用系統路由 /api/getPermUserInfor、/syncAndReplaceTabs)：系統服務用途(id以'app:'開頭)不查users表，只看反查結果isAdmin為'y'；其餘呼叫者在權限系統users表者以該列為準(須有效且isAdmin為'y')，不在表者亦只看反查結果isAdmin為'y'(兩者皆不要求isApp)，一般使用者、使用者用途綁一般使用者、isAdmin非'y'之應用系統即使本函數放行亦被拒(userNotAdmin)，故本函數不必再以isAdmin判斷，但可再收緊(只能更嚴)；系統服務用途亦會經本函數用於後台登入檢查與資料通道各入口(from 為 'getUserByToken'、'main'、'upload-controller' 等)，本函數否決者回 userNoPermission，要停用某支金鑰者可於此以id拒絕
 * @param {Object} [opt={}] 輸入設定物件，預設{}
 * @param {Integer} [opt.serverPort=11006] 輸入伺服器通訊port，為1至65535之整數，數字字串亦可，未給時為11006，給了而無效(含0)則於建構時拋錯，預設11006。註：原opt.useCheckUser、opt.getUserById、opt.useExcludeWhenNotAdmin已隨w-serv-orm 1.1.9移除，給予undefined、null、false以外之值時建構即拋錯(錯誤訊息出自w-serv-orm之checkOptRemoved，並記srLog)；資料通道之使用者授權由verifyConn(verifyClientUser)負責、表操作只開放select，刪除該三鍵即可，無須替代設定
 * @param {Object} [opt.webName={}] 輸入站台名稱物件，至少包含語系eng與cht鍵的名稱，預設{}
 * @param {Object} [opt.webDescription={}] 輸入站台描述物件，至少包含語系eng與cht鍵的名稱，預設{}
 * @param {Object} [opt.kpLangExt={}] 輸入擴充或覆寫之語系文字物件，鍵為語系文字之鍵名，值為物件{eng,cht}，值非物件之鍵略過，預設{}
 * @param {String} [opt.webLogo=''] 輸入站台logo字串，採base64格式，預設''
 * @param {String} [opt.subfolder=''] 輸入站台所在子目錄字串，提供站台位於內網採反向代理進行服務時，故需支援位於子目錄情形，預設''
 * @param {String} [opt.urlRedirect=''] 輸入錯誤時自動轉址字串，提供站台例如無法登入或驗證失敗時須自動轉址，預設''
 * @param {String} [opt.language='eng'] 輸入預設語系字串，可選'eng'或'cht'，預設'eng'
 * @param {String} [opt.showLanguage='n'] 輸入是否顯示語系選單，可選'y'或'n'，預設'n'
 * @param {String} [opt.showModeEditTargets='n'] 輸入管理對象頁是否顯示編輯模式開關，可選'y'或'n'，預設'n'
 * @param {String} [opt.showModeEditPemis='n'] 輸入權限頁是否顯示編輯模式開關，可選'y'或'n'，預設'n'
 * @param {String} [opt.showModeEditGrups='n'] 輸入群組頁是否顯示編輯模式開關，可選'y'或'n'，預設'n'
 * @param {String} [opt.showModeEditUsers='n'] 輸入使用者頁是否顯示編輯模式開關，可選'y'或'n'，預設'n'
 * @param {String} [opt.modeEditTargets='n'] 輸入管理對象頁載入時是否為編輯模式，可選'y'或'n'，預設'n'
 * @param {String} [opt.modeEditPemis='n'] 輸入權限頁載入時是否為編輯模式，可選'y'或'n'，預設'n'
 * @param {String} [opt.modeEditGrups='n'] 輸入群組頁載入時是否為編輯模式，可選'y'或'n'，預設'n'
 * @param {String} [opt.modeEditUsers='n'] 輸入使用者頁載入時是否為編輯模式，可選'y'、'n'或'for:grups'(只能改所屬群組)，預設'n'
 * @param {Number|String} [opt.widthTargetId=''] 輸入管理對象頁之名稱欄欄寬，為正數或正數字串，空字串為用前端預設欄寬，預設''。下列各欄寬同此
 * @param {Number|String} [opt.widthTargetDescription=''] 輸入管理對象頁之說明欄欄寬，預設''
 * @param {Number|String} [opt.widthPemisName=''] 輸入權限頁之名稱欄欄寬，預設''
 * @param {Number|String} [opt.widthPemisDescription=''] 輸入權限頁之說明欄欄寬，預設''
 * @param {Number|String} [opt.widthGrupsName=''] 輸入群組頁之名稱欄欄寬，預設''
 * @param {Number|String} [opt.widthGrupsDescription=''] 輸入群組頁之說明欄欄寬，預設''
 * @param {Number|String} [opt.widthUsersName=''] 輸入使用者頁之名稱欄欄寬，預設''
 * @param {Number|String} [opt.widthUsersEmail=''] 輸入使用者頁之電子郵件欄欄寬，預設''
 * @param {Number|String} [opt.widthUsersDescription=''] 輸入使用者頁之說明欄欄寬，預設''
 * @param {String} [opt.mappingBy='id'] 輸入外部系統識別使用者token後所提供之資料物件，與權限系統之使用者資料物件，兩者間查找之對應欄位，可選'id'、'email'、'name'，未給時為'id'，給了而非此三者則於建構時拋錯，預設'id'。對應鍵須能唯一指出使用者：mappingBy為'email'或'name'時，外部同步(syncAndReplaceTabs)users之有效(isActive為'y')列，該欄位須為非空字串且與本批及其他from之有效列皆不重複(違規整批拒收invalidRows)；登入查找以對應鍵於權限系統users命中多於1筆有效使用者時一律拒絕(ambiguousUserFromPerm)，不取首筆；mappingBy為'id'(預設)時，後台列(from為空)以其id對應外部token使用者之id，外部同步列(from非空)則以其來源鍵srcKey對應(外部列之id為本系統配發之內部主鍵，不是登入識別；升版前同步寫入、尚無srcKey之舊外部列在首次匯入補上srcKey前暫以id對應)，並防止撞值(登入識別值須跨全表唯一，不論isActive、含他來源外部列；不同外部系統之使用者id碰撞常見而非同一人，已停用者之token不得對到他來源之有效列)：外部同步(syncAndReplaceTabs)批次內任一列之srcKey等於他來源任一既有列之登入識別值(後台列id、他來源外部列srcKey)時整批拒收(loginIdCollision，零寫入，請部署方改用可唯一對應之鍵，如以email對應並將mappingBy設為'email')、後台存檔(updateUsers)新增或改變之後台列id撞到任一外部列srcKey時整次拒收(loginIdCollision，零變更)，登入時若命中多於1筆(不論有效與否)則拒絕(ambiguousUserFromPerm)、恰命中1筆但已停用視同查無(cannotGetUserFromPerm)；mappingBy為'id'時getPermUserInfor之userId亦依此對應解析(外部列傳其srcKey、後台列傳id，不是內部id；命中多筆拒絕ambiguousUserFromPerm)，'email'／'name'時userId仍為perm內部id；升版前既有之跨來源重複srcKey歷史資料不阻擋存檔，但登入一律拒絕，請依README Upgrade Notes盤點處置
 * @param {Boolean|String} [opt.cascadeRename=true] 輸入群組、權限改名時是否連帶更新引用它之授權字串(users.cgrups、grups.cpemis)，可給布林值或'y'、'n'，預設true。改名以主鍵id判定(同id異名)，後台整表儲存與外部同步(同一from內)皆適用，於同一次寫入內改寫並可能寫入外部來源之users列之cgrups；給false或'n'則不連帶(引用成為懸空，視同引用查無對象而收嚴並於頁面提示)。群組、權限、標的被刪除時之引用連帶清理(users.cgrups、grups.cpemis、pemis.crules)不受此設定影響
 * @param {Boolean|String} [opt.lockExternalRows='y'] 輸入後台是否不得改外部列(from為非空字串，即經syncAndReplaceTabs由外部來源同步之列)，可給'y'、'n'或布林值，預設'y'。'y'時伺服端強制：後台新增列from須為空字串、外部列不可刪除、不可改from、身分/結構欄(指派欄與順序以外之欄位)不可改，違規整次拒收(saveFromNotAllowed／saveExternalRowChanged)；授權指派欄(users.cgrups、grups.cpemis、pemis.crules)後台可寫，但須附載入基準(用戶端自動附帶)，無基準者拒收(saveBaselineRequired)；外部列之order由外部擁有、後台儲存不重編。給'n'或false回到舊行為(僅保留from須為字串之檢查)。升版後既有庫中from為非空字串之列即視為外部列而唯讀，請先以g_fixFromType.mjs／g_purgeFrom.mjs盤點(見README Upgrade Notes)
 * @param {Integer} [opt.checkTimeoutMs=10000] 輸入三個注入函數(getUserByToken、verifyClientUser、verifyAppUser)每次呼叫之時限，單位毫秒，為1至2147483647之整數，未給或無效時為10000，逾時視同查無使用者或未通過；同一值亦作為w-serv-hapi身分檢查之時限，預設10000
 * @param {String} [opt.logFd='./logs'] 輸入log紀錄儲存位置字串，寫入log與統計頁讀取皆用此資料夾，給了而無效(空字串、非字串等)則於建構時拋錯，預設'./logs'
 * @param {String} [opt.logInterval='hr'] 輸入log紀錄檔案拆檔時長字串，可選'hr'或'day'，預設'hr'
 * @param {Integer} [opt.logNumKeep=null] 輸入log檔保留數上限，為1至1000000000之整數，數字字串亦可，給了而無效則於建構時拋錯，超出者自最舊刪除，未給採w-syslog預設(hr模式365*24、day模式365)，預設null
 * @param {Boolean|String} [opt.staEventMock=false] 輸入統計頁是否顯示固定之示範資料，可選false、true或'many'(事件種類較多之示範資料)，供測試與示範用，預設false
 * @param {Boolean} [opt.debug=false] 輸入是否於選項給了而無效、改用預設值時提示，預設false
 * @param {Function} [opt.funLog=console.warn] 輸入接收上述提示之函數，預設console.warn
 * @returns {Object} 回傳w-serv-hapi之WServHapiServer事件物件，可監聽error事件；另提供ready函數(回傳promise，啟動成功resolve為hapi伺服器實體，失敗如埠被占用時reject)、stop函數(釋放資料同步等下游資源後停止伺服器)、getServer函數與getInstWConverServer函數。資料通道之表操作只開放select(新增、修改、刪除一律經updateTargets等函數)；設定錯誤(含已移除之opt鍵)於建構時同步拋出並記srLog
 * @example
 *
 * import WOrm from 'w-orm-lmdb/src/WOrmLmdb.mjs'
 * import getDiagBriefErr from 'wsemi/src/getDiagBriefErr.mjs'
 * import WWebPerm from './server/WWebPerm.mjs'
 * import getSettings from './g_getSettings.mjs'
 *
 *
 * //st
 * let st = getSettings()
 *
 * let url = st.dbUrl
 * let db = st.dbName
 * let opt = {
 *
 *     serverPort: 11006,
 *     subfolder: '', //mperm
 *     urlRedirect: 'https://www.google.com/', //本機測試時得先編譯, 再瀏覽: http://localhost:11006/
 *
 *     webName: {
 *         'eng': 'Permission Service',
 *         'cht': '權限管理系統',
 *     },
 *     webDescription: {
 *         'eng': 'A web service package for user permissions and management targets.',
 *         'cht': 'A web service package for user permissions and management targets.',
 *     },
 *     webLogo: 'data:image/svg+xml;base64,...',
 *
 * }
 *
 * let getUserByToken = async (token) => {
 *     // return {} //測試無法登入
 *     if (token === '{token-for-application}') { //提供外部應用系統作為存取使用者(應用系統token: 須轉傳上游反查結果之isApp; 此例供/api/getPermUserInfor、/syncAndReplaceTabs使用，不在users表者只看isAdmin為'y'; 系統服務用途者id須以'app:'開頭，不查users表，亦可使用後台與資料通道)
 *         return {
 *             id: 'id-for-application', //如 sso 反查回 'app:<金鑰主鍵>'
 *             name: 'application',
 *             email: 'application@example.com',
 *             isAdmin: 'y',
 *             isApp: 'y',
 *         }
 *     }
 *     if (token === 'sys') { //開發階段w-ui-loginout自動給予browser使用者(且位於localhost)的token為sys
 *         return {
 *             id: 'id-for-admin',
 *             name: 'tester',
 *             email: 'admin@example.com', //mappingBy為email, 開發階段時會使用email找到所建置之使用者資料
 *             isAdmin: 'y',
 *         }
 *     }
 *     console.log('invalid token') //勿印權杖值
 *     console.log('於生產環境時得加入SSO等驗證token機制')
 *     return {}
 * }
 *
 * let verifyClientUser = (user, from) => {
 *     console.log('verifyClientUser/from', from) //勿印使用者物件與欄位值(含個資)
 *     // return false //測試無法登入
 *     console.log('於生產環境時得加入限制瀏覽器使用者身份機制')
 *     //本套件於此函數通過後，另要求資料通道與後台登入限系統管理者(perm users 表之 isAdmin 為 'y')，一般使用者仍可經 /api/getPerm(from 為 'getPerm')以 token 查本人權限樹，
 *     //故此處不可回傳 user.isAdmin === 'y'(會擋掉一般使用者之 /api/getPerm); 僅需放行有效之瀏覽使用者，或依 from 與自家政策再收緊(例如依來源網段或系統別拒絕)
 *     return true
 * }
 *
 * let verifyAppUser = (user, from) => {
 *     console.log('verifyAppUser/from', from) //勿印使用者物件與欄位值(含個資)
 *     // return false //測試無法登入
 *     console.log('於生產環境時得加入限制應用程式使用者身份機制')
 *     //本套件於此函數通過後另自行要求系統管理者等級(系統服務用途〔id以'app:'開頭〕與不在users表者只看getUserByToken反查之isAdmin為'y'；在users表者須為有效之系統管理者)，一般使用者即使本函數放行亦被拒(userNotAdmin)，故不必再以isAdmin判斷；僅需放行有效之應用系統，或依from與自家政策再收緊
 *     return true
 * }
 *
 * //WWebPerm
 * let instWWebPerm = WWebPerm(WOrm, url, db, getUserByToken, verifyClientUser, verifyAppUser, opt)
 *
 * instWWebPerm.on('error', (err) => {
 *     console.log('error', getDiagBriefErr(err)) //只印錯誤類別(wsemi之getDiagBriefErr, 如{ errType: 'Error' }), 不印訊息與內容
 * })
 *
 */
function WWebPerm(WOrm, url, db, getUserByToken, verifyClientUser, verifyAppUser, opt = {}) {
    let instWServHapiServer = null


    //以下六項參數檢查失敗時, console 只印參數之型別, 不印參數之值(R-DIAG-01 D2 預設不輸出資料值): 無效之 url 可能是含帳密之設定物件(如 { host, user, password }),
    //原樣印出等於把連線憑證寫進行程標準輸出; 拋出之 Error 本就只含固定詞彙
    //check WOrm
    if (!isfun(WOrm)) {
        console.log('invalid WOrm', typeof WOrm)
        throw new Error('invalid WOrm')
    }


    //check url
    if (!isestr(url)) {
        console.log('invalid url', typeof url)
        throw new Error('invalid url')
    }


    //check db
    if (!isestr(db)) {
        console.log('invalid db', typeof db)
        throw new Error('invalid db')
    }


    //check getUserByToken
    if (!isfun(getUserByToken)) {
        console.log('invalid getUserByToken', typeof getUserByToken)
        throw new Error('invalid getUserByToken')
    }


    //check verifyClientUser
    if (!isfun(verifyClientUser)) {
        console.log('invalid verifyClientUser', typeof verifyClientUser)
        throw new Error('invalid verifyClientUser')
    }


    //check verifyAppUser
    if (!isfun(verifyAppUser)) {
        console.log('invalid verifyAppUser', typeof verifyAppUser)
        throw new Error('invalid verifyAppUser')
    }


    //rd, opt 之讀取函數(wsemi getOptReader: 只讀自有鍵、每鍵只取一次, 跨套件規格〈輸入參數之檢測機制〉V4 / V11), opt 之全部鍵皆由此讀取(規則帳本 R-OPT-01, ADR-054):
    //- 給了而無效即拋固定訊息之鍵: serverPort、mappingBy、logFd(logNumKeep 於 srLog.mjs), 訊息為 'invalid opt.<鍵>: must be <允許之值>', 不帶輸入值; undefined、null 為未給, 空字串為給了. 先於 srLogInit 檢查: 設定錯誤時不建立 log 檔、不開資料庫
    //- 其餘之鍵給了而無效者用預設值, opt.debug 為 true 時各提示一次(可交 opt.funLog), 提示亦不帶輸入值
    let rd = getOptReader('w-web-perm', opt, { known: OPT_KEYS })


    //serverPort, 給了而非 1 至 65535 之整數(數字字串亦可)即拋錯(同 w-web-api、w-web-sso), 不靜默改用預設埠; 0 亦拒: w-serv-hapi 之 port 不收 0, 收下會改聽另一個埠
    let serverPort = rd.strictInt('serverPort', 11006, { use: 'port' }, 'an integer from 1 to 65535')


    //checkTimeoutMs, 三個注入函數每次呼叫之時限(R-CHECK-01), 名稱、預設與檢核同 w-serv-hapi 之 opt.checkTimeoutMs(無效時用預設), 同一個值亦交給 w-serv-hapi(見 optWServHapiServer)
    let checkTimeoutMs = rd.int('checkTimeoutMs', 10000, { use: 'timer', min: 1 }, 'an integer from 1 to 2147483647')


    //logFd, log 資料夾: 給了而無效(空字串、非字串等)即拋錯, 不靜默改寫到別處; 只在此讀一次, 寫 log(srLog)與讀 log(統計)用同一值
    let logFd = rd.strictPath('logFd', './logs')


    //webLogo
    let webLogo = rd('webLogo', '', isstr, 'a string', `''`)


    //subfolder
    let subfolder = rd('subfolder', '', isstr, 'a string', `''`)
    if (isestr(subfolder)) {
        if (strright(subfolder, 1) === '/') { //右邊不需要給「/」
            subfolder = strdelright(subfolder, 1)
        }
        if (strleft(subfolder, 1) !== '/') { //左邊需要給「/」
            subfolder = `/${subfolder}`
        }
    }


    //urlRedirect
    let urlRedirect = rd('urlRedirect', '', isstr, 'a string', `''`)
    // console.log('urlRedirect', urlRedirect)


    //params, y/n 旗標給了而非所列值者取 'n'(收嚴), 欄寬原樣轉給前端(空字串為由前端取其預設欄寬)
    let readYn = (key, more = []) => rd.enum(key, 'n', ['y', 'n', ...more])
    let readWidth = (key) => rd(key, '', (v) => v === '' || isenum(v, { use: 'positive' }), 'a positive number', `''`)
    let showLanguage = readYn('showLanguage')
    let language = rd.enum('language', 'eng', ['eng', 'cht'])
    let showModeEditTargets = readYn('showModeEditTargets')
    let showModeEditPemis = readYn('showModeEditPemis')
    let showModeEditGrups = readYn('showModeEditGrups')
    let showModeEditUsers = readYn('showModeEditUsers')
    let modeEditTargets = readYn('modeEditTargets')
    let modeEditPemis = readYn('modeEditPemis')
    let modeEditGrups = readYn('modeEditGrups')
    let modeEditUsers = readYn('modeEditUsers', ['for:grups'])
    let widthTargetId = readWidth('widthTargetId')
    let widthTargetDescription = readWidth('widthTargetDescription')
    let widthPemisName = readWidth('widthPemisName')
    let widthPemisDescription = readWidth('widthPemisDescription')
    let widthGrupsName = readWidth('widthGrupsName')
    let widthGrupsDescription = readWidth('widthGrupsDescription')
    let widthUsersName = readWidth('widthUsersName')
    let widthUsersEmail = readWidth('widthUsersEmail')
    let widthUsersDescription = readWidth('widthUsersDescription')


    //mappingBy, 決定以哪一欄認人: 給了而非三者之一即拋錯, 不靜默改用 'id'(R-OPT-01)
    let mappingBy = rd.strictEnum('mappingBy', 'id', ['id', 'email', 'name'])
    // console.log('mappingBy', mappingBy)


    //readOn, 預設開啟之開關: 'y' 或 true 為開, 'n' 或 false 為關, 其餘(給了而無效)取預設之開
    let readOn = (key, def) => ['y', true].includes(rd.enum(key, def, ['y', 'n', true, false]))


    //cascadeRename, 群組／權限改名時是否連帶更新引用它之授權字串(刪除連帶清理不受此設定影響, R-REF-CASCADE-01)
    let cascadeRename = readOn('cascadeRename', true)


    //lockExternalRows, 後台是否不得改外部列(from 為非空字串者)之身分／結構欄、不得刪除與複製繼承 from(關閉則回到舊行為; F-23, R-EXT-OWN-01, ADR-037)
    let lockExternalRows = readOn('lockExternalRows', 'y')


    //staEventMock, 統計頁是否顯示固定之示範資料(供 e2e 標準圖穩定用)
    let staEventMock = rd.enum('staEventMock', false, [false, true, 'many'])


    //kpLang, webName、webDescription、kpLangExt 之有效性於 procLang 檢查並提示
    let kpLang = procLang({ webName: rd.read('webName'), webDescription: rd.read('webDescription'), kpLangExt: rd.read('kpLangExt'), debug: rd.debug, funLog: rd.funLog })


    //srLog, logInterval、logNumKeep 之有效性於 srLogInit 檢查
    let srLog = srLogInit({ logFd, logInterval: rd.read('logInterval'), logNumKeep: rd.read('logNumKeep'), debug: rd.debug, funLog: rd.funLog })


    //w-serv-orm 1.1.9 已移除之設定鍵(useCheckUser / getUserById / useExcludeWhenNotAdmin): 給予 undefined、null、false 以外之值即拋錯(fail-fast, ADR-026; 規則帳本 R-ORM-03),
    //判準與訊息單一來源在 w-serv-orm 之 checkOptRemoved; 於 srLogInit 之後檢查以便記 key, 並先於 WServOrm 建構(不開啟資料庫).
    //why fail-fast(而非 w-web-sso ADR-083 之忽略＋警告): 本套件過去把三鍵透傳給 w-serv-orm 且實際生效(含依使用者過濾 select 結果),
    //靜默忽略會無聲失去部署方以為仍在之可見範圍保證; sso 過去即已忽略三鍵, 其「忽略並警告」係延續自身歷史, 兩者不必一致.
    try {
        checkOptRemoved(opt)
    }
    catch (err) {
        srLog.error({ event: 'WWebPerm-init-error', msg: getDiagBriefErr(err, LOG_ERR_OPT) })
        throw err
    }


    //注入函數一律經包裝(W 契約, spec/設計要點與取捨.md ADR-023), 以包裝版取代三個參數
    //why: 注入函數拋錯或 reject 時原會被 await 原樣上拋, 其原文經 pm2resolve 回前端、經 verifyConn 之 msg 入 srLog、經 error 事件印出;
    //部署方常以 w-web-sso 對外 helper(≤1.1.4)包裝 getUserByToken, 其 reject 字串含已代入系統介接權杖與使用者權杖之完整網址.
    //包裝後失敗視同否定結果(getUserByToken → null 等同查無, verify* → false 等同無權限), 走各呼叫點既有分支回自家 key;
    //上游原文不回前端、不入 log, 只於此記 warn(白名單 key, 或型別與 Error.name). 同一次失敗 log 2~3 筆: 此處 warn(因) + 呼叫點 error(果).
    //每次呼叫另有時限 checkTimeoutMs(逾時視同失敗, warn 為 { reason: 'timeout' }); 兩個 verify* 只有恰為 true 才通過(回傳非布林者視同 false, warn 為 { reason: 'notBoolean', upstreamType }), R-CHECK-01, ADR-054.
    //以下取代後, 本函數內除此三行外不得再直接使用原始參數(盤點見 sgud/rule/rulebook.md「權杖不外洩」, 測試 unit-wrapInjected WRAP-SITE-*)
    let logInjectFail = (label) => { //label 為下列三處固定之函數名字面值
        return (d) => {
            srLog.warn({ event: `inject-${label}-fail`, ...d })
        }
    }
    getUserByToken = wrapInjected(getUserByToken, { failValue: null, timeoutMs: checkTimeoutMs, onFail: logInjectFail('getUserByToken') })
    verifyClientUser = wrapInjected(verifyClientUser, { failValue: false, onlyTrue: true, timeoutMs: checkTimeoutMs, onFail: logInjectFail('verifyClientUser') })
    verifyAppUser = wrapInjected(verifyAppUser, { failValue: false, onlyTrue: true, timeoutMs: checkTimeoutMs, onFail: logInjectFail('verifyAppUser') })


    //WServOrm, 唯一給的設定為 funLog(w-serv-orm 1.1.10 起已移除之三鍵不得給, 見上 checkOptRemoved; 不開 useCache):
    //1.1.20 起診斷輸出預設只走 console 且不含個資, 以 opt.funLog 導入 srLog(只寫標籤與不含個資之摘要, 不寫細節; 規則帳本 R-ORM-DIAG-01, 跨套件規格〈診斷輸出與遮罩〉R-DIAG-01)
    //轉接器為 wsemi 之 genDiagFunLog(單一實作, 本套件不自寫): funLog 帶 noDetail, w-serv-orm 見之不取細節、不做拷貝; 寫入 srLog.warn({ event: 'orm-diag', label, safe });
    //label 正規化(控制字元換 ? 、至多 200 字元)、safe 正規化、write 同步拋錯與 rejected promise 之吞下皆在該函數內; write 為此處固定之箭頭函數, 不會觸發其建構期之 TypeError
    //safeKeys 為 w-serv-orm 公開之 SAFE_KEYS(其 funLog 所產生 safe 之頂層鍵名單, 單一來源, R-ORM-DIAG-01): 轉接器為寫入 srLog 之最後出口, 以此為第二道防線, 白名單外之鍵一律丟棄(errType、errCode 由 wsemi 恆保留)
    let wp = {}
    try {
        wp = WServOrm(ds, WOrm, url, db, { funLog: genDiagFunLog((o) => srLog.warn(o), { safeKeys: SAFE_KEYS }).funLog })
    }
    catch (err) {
        console.log('WServOrm init error', getDiagBriefErr(err)) //console 只印錯誤類別(ADR-047), srLog 只寫 getDiagBriefErr 摘要(D6), 原錯誤由下方 throw 上拋
        srLog.error({ event: 'WServOrm-init-error', msg: getDiagBriefErr(err, LOG_ERR_OPT) })
        throw err //fail-fast: ORM 初始化失敗直接終止啟動, 不以 wp={} 繼續組裝出「port 起得來但 woItems/procOrm 為 undefined、CRUD 全 crash」的半死伺服器
    }
    let { woItems, procOrm } = wp


    //lockTabs, guardWrite: w-serv-orm 1.1.17 的每表一鍵表鎖與原子防護(多人同時編輯規格第 6、7 節; 規則帳本 R-LOCK-CORE-01), 取自 WServOrm 回傳物件——**唯一**的鎖管理器.
    //perm 為「整表批次 diff」寫入, 鎖粒度為整表: 後台整表寫入(procCore.updateTabItems 之 guardWrite)、外部同步(syncAndReplaceTabs)與引用連帶之引用端寫入皆取同一把表鎖, 防同表並行 race (lost update) 與唯一性檢查被交錯略過 (R-WRITE-LOCK-01).
    //不再自建 pmKeyMutex／鎖鍵(原 tabWriteKey 已移除); 鎖不可重入, 多表依階層巢狀取鎖見 keyCheck.withTabLocks(R-WRITE-LOCK-02)
    let lockTabs = wp.withTabLocks
    let guardWrite = wp.guardWrite


    //sc: 外部匯入(POST /syncAndReplaceTabs)核心(server/syncCore.mjs; perm-run03 起依來源鍵 srcKey 差異同步, R-IMPORT-01): 與後台整表寫入共用同一個鎖管理器(lockTabs).
    //syncWarns(同一 from 同名異 srcKey 之疑似來源鍵重編提示)之登錄亦在其內(記憶體, 重啟即清; 不含個資, 僅表名、來源名稱、筆數、時間)
    let sc = syncCore({ woItems, procOrm, lockTabs, srLog, mappingBy, cascadeRename })


    //lockSave: 後台整表寫入(updateTabItems)之雙擊防護(後端, 見 lockSave.mjs, ADR-025): 以「updateTabItems:{表名}:{操作者 id}」於 cacheSt 原子占位,
    //同一操作者之同表寫入處理中再送出即 reject 'saveInProgress'(不排隊); 包在表鎖之外層, 不同操作者之並行仍由表鎖序列化(ADR-012)
    let cst = cacheSt()
    let lockSave = createLockSave(cst)


    //procCore: 整表批次 diff 寫入邏輯 (updateTabItems + updateTargets/Pemis/Grups/Users)
    let pc = procCore(woItems, procOrm, { srLog, withTabLocks: lockTabs, guardWrite, lockSave, mappingBy, cascadeRename, lockExternalRows }) //mappingBy 供 users 整表寫入的對應鍵檢查(R-PRINCIPLE-00 適用表 h); cascadeRename 供群組／權限改名之引用級聯(適用表 m); lockExternalRows 供後台對外部列之守門(F-23)


    //procStaInfor: 統計資訊, fdLog 與 srLog 為同一目錄
    let psi = procStaInfor({ fdLog: logFd, mock: staEventMock, srLog })


    //getWebInfor
    let getWebInfor = (userId) => {

        //info
        srLog.info({ event: 'getWebInfor-success', userId })

        return {

            // webName, //已併入kpLang
            // webDescription, //已併入kpLang
            webLogo,
            // urlRedirect, //登入失敗就需要轉址, 故須通過html模板取代提供, 無法用api提供

            showLanguage,
            language,
            kpLang,

            showModeEditTargets,
            showModeEditPemis,
            showModeEditGrups,
            showModeEditUsers,
            modeEditTargets,
            modeEditPemis,
            modeEditGrups,
            modeEditUsers,

            cascadeRename, //改名是否連帶更新引用(opt.cascadeRename), 供清單頁儲存前預覽與伺服端一致(R-REF-CASCADE-01)
            lockExternalRows: lockExternalRows ? 'y' : 'n', //後台是否不得改外部列(opt.lockExternalRows), 供清單頁逐列唯讀、複製重置 from 與伺服端一致(R-EXT-OWN-01)
            syncWarns: sc.getSyncWarns(), //外部同步疑似來源鍵重編之提示(同一 from 同名異 srcKey), 供清單頁橫幅(原則 3: 提示); 不含個資, 僅表名、來源名稱、筆數、時間

            widthTargetId,
            widthTargetDescription,
            widthPemisName,
            widthPemisDescription,
            widthGrupsName,
            widthGrupsDescription,
            widthUsersName,
            widthUsersEmail,
            widthUsersDescription,

        }
    }


    //checkUser
    //console 診斷只印使用者物件之鍵名與型別(wsemi 之 getDiagShape), 不印欄位值(R-DIAG-01 D2、V20; ADR-047 取代 ADR-023 殘留「console 印使用者物件」之不修)
    let checkUser = async(user) => {
        let id = get(user, 'id', '')
        if (!isestr(id)) {
            console.log('user', getDiagShape(user))
            srLog.error({ event: 'checkUser-error', msg: 'cannotGetUserId' })
            return Promise.reject(`cannotGetUserId`)
        }
        let email = get(user, 'email', '')
        if (!isestr(email)) {
            console.log('user', getDiagShape(user))
            srLog.error({ event: 'checkUser-error', msg: 'cannotGetUserEmail' })
            return Promise.reject(`cannotGetUserEmail`)
        }
        let name = get(user, 'name', '')
        if (!isestr(name)) {
            console.log('user', getDiagShape(user))
            srLog.error({ event: 'checkUser-error', msg: 'cannotGetUserName' })
            return Promise.reject(`cannotGetUserName`)
        }
        let isAdmin = get(user, 'isAdmin', '')
        if (isAdmin !== 'y' && isAdmin !== 'n') {
            console.log('user', getDiagShape(user))
            console.log('user.isAdmin is not y or n', getDiagShape(isAdmin))
            srLog.error({ event: 'checkUser-error', msg: 'cannotGetUserRole' })
            return Promise.reject(`cannotGetUserRole`)
        }
        return true
    }


    //getExtUser: 取外部(部署方 getUserByToken)反查之使用者物件, 非物件(查無、失敗、逾期)一律 reject cannotFindUserFromToken; 一次請求只呼叫一次部署方的 getUserByToken(其結果交給後續各關共用, 檢查之值即使用之值)
    //身分種類先認定(R-APP-TOKEN-01; 跨套件原則〈使用者身分驗證原則〉二之二): 只看反查之 id 是否以 'app:' 開頭(adminCheck.isSystemApp), 為真者為系統服務用途, 各入口一律不查 perm users 表;
    //等級再依入口看反查之值: 後台登入檢查與資料通道須 isApp y 且 isAdmin y(isSystemAppUser), 應用系統路由只須 isAdmin y(isExtAdminUser). isApp 可不回傳(未給視同 'n')
    let getExtUser = async(token, event) => {
        let user = null
        if (isestr(token)) {
            user = getUserByToken(token)
            if (isThenable(user)) {
                user = await user
            }
        }
        if (!iseobj(user)) {
            console.log(`token`, maskDiagToken(token))
            srLog.error({ event, msg: 'cannotFindUserFromToken' })
            return Promise.reject(`cannotFindUserFromToken`)
        }
        return { ...user } //淺層快照: 部署方保留其回傳物件之引用時, 於其後的非同步查庫等待期間改寫它不得影響本次判定與使用(外審 sol F05)
    }


    //countPermRows: 外部使用者在 perm users 表對得到幾列(不論 isActive), 0＝不在表; 只供應用系統路由對非系統服務用途之呼叫者判斷「以該列為準」或「只看反查之 isAdmin」(系統服務用途不查使用者表); ORM 讀取失敗原樣拋出(fail-closed, 不吞成 0)
    //「在表」＝對應鍵(mappingBy)對得到(keyCheck.countLoginRows)**或**其外部 id 等於表中某列之主鍵 id(外審 sol F03／F04)
    let countPermRows = async(userExt) => {
        let n = await countLoginRows(woItems.users, mappingBy, get(userExt, mappingBy, ''))
        if (n === 0 && isestr(get(userExt, 'id', ''))) {
            let row = await getGenUserByKV('id', userExt.id, false)
            n = iseobj(row) ? 1 : 0
        }
        return n
    }


    //verifySystemApp: 系統服務用途於後台登入檢查與資料通道之驗證, 不查 perm users 表. 等級(isSystemAppUser: isApp y、isAdmin y)於交給部署方之前判定; 部署方 verifyAppUser(user, from)只收淺層副本;
    //拒絕鍵次序同其餘入口: 先 userNoPermission(部署方否決, 或拋錯、逾時視同否決)後 userNotAdmin(等級不足), 不改走使用者流程; srLog 只記 from.
    //通過者回傳正規化之淺層身分物件(只含 id、name、email、isAdmin、isApp), 其值為交給部署方之前取得者; id 為稽核欄位(userId／userIdUpdate)所記之值('app:<金鑰主鍵>'), name、email 只供顯示, 不作判斷, 沒有者為 null
    let verifySystemApp = async(userExt, from, event) => {
        let isLevel = isSystemAppUser(userExt)
        let userUse = {
            id: userExt.id,
            name: isestr(userExt.name) ? userExt.name : null,
            email: isestr(userExt.email) ? userExt.email : null,
            isAdmin: 'y',
            isApp: 'y',
        }
        let b = verifyAppUser({ ...userExt }, from)
        if (isThenable(b)) {
            b = await b
        }
        if (b !== true) {
            srLog.error({ event, msg: 'userNoPermission', from })
            return Promise.reject(`userNoPermission`)
        }
        if (!isLevel) {
            srLog.error({ event, msg: 'userNotAdmin', from })
            return Promise.reject(`userNotAdmin`)
        }
        return userUse
    }


    //getTokenUser
    let getTokenUser = async(token, userExt = undefined) => {
        //基於token查找使用者, 會基於外部getUserByToken以及perm內部users進行查找並比對
        //userExt 為呼叫端已取得之外部使用者物件(getExtUser), 給了就不再呼叫 getUserByToken

        //userSelf
        let userSelf = (userExt !== undefined) ? userExt : await getExtUser(token, 'getTokenUser-error')
        // console.log('userSelf', userSelf)

        //check, 系統服務用途沒有對應之使用者, 不查表而回查無使用者之固定鍵(R-APP-TOKEN-01); 先於欄位檢查, 其 email、name 為何值結果皆同. 此即 /api/getPerm 對系統服務用途之處置, 其餘入口於此之前已分流
        if (isSystemApp(userSelf)) {
            srLog.error({ event: 'getTokenUser-error', msg: 'cannotGetUserFromPerm', mappingBy })
            return Promise.reject(`cannotGetUserFromPerm`)
        }

        //check userSelf
        await checkUser(userSelf)

        //須反查perm內users, 提供正規化屬性
        let vSelf = get(userSelf, mappingBy, '')
        // console.log('vSelf', vSelf)

        //check
        if (!isestr(vSelf)) {
            console.log('userSelf', getDiagShape(userSelf))
            console.log('mappingBy', mappingBy)
            srLog.error({ event: 'getTokenUser-error', msg: 'cannotGetUserProp', mappingBy })
            return Promise.reject(`cannotGetUserProp`)
        }

        //userFind, 對應鍵須唯一(F-14, 規則帳本 R-MAPKEY-02): 命中多於 1 筆即拒絕, 不取首筆(取首筆等於由資料庫列序決定登入者為誰)
        //mappingBy 為 'id' 時(perm-run04, R-MAPKEY-04, O1): 後台列(from 空)對 id、外部列(from 非空)對 srcKey(外部列之 id 是本系統配發之內部主鍵, 不是登入識別); 判準單一擁有者 keyCheck.findLoginUsers
        let { user: userFind, count: countFind } = await findLoginUsers(woItems.users, mappingBy, vSelf)
        // console.log('userFind', userFind)

        //check, 多筆: 只記 mappingBy 與筆數, 不記使用者之對應值(email／name 為個資); 0 筆行為不變
        if (countFind > 1) {
            console.log('mappingBy', mappingBy, 'count', countFind)
            srLog.error({ event: 'getTokenUser-error', msg: 'ambiguousUserFromPerm', mappingBy, count: countFind })
            return Promise.reject(`ambiguousUserFromPerm`)
        }

        //check
        if (!iseobj(userFind)) {
            console.log('userSelf', getDiagShape(userSelf))
            console.log('mappingBy', mappingBy)
            srLog.error({ event: 'getTokenUser-error', msg: 'cannotGetUserFromPerm', mappingBy })
            return Promise.reject(`cannotGetUserFromPerm`)
        }

        //check, 主鍵以 'app:' 開頭之列不是使用者(R-APP-ID-01): users 表不收此類主鍵, 庫內舊有者一律不得登入
        //由此, 執行身分以 'app:' 開頭者恆為系統服務用途: 資料通道只把執行身分之 id 字串交給寫入函數, requireAdmin 看該字串即知種類, 不須另記
        if (isSystemAppId(userFind.id)) {
            srLog.error({ event: 'getTokenUser-error', msg: 'cannotGetUserFromPerm', mappingBy, reason: 'idReserved' })
            return Promise.reject(`cannotGetUserFromPerm`)
        }

        //isAdmin 權威為 perm users 表之欄位值, 不以 token(getUserByToken)宣稱之 isAdmin 複寫。
        //(2026-07-11 稽核 A-C1 裁決(b): 原此處有一段恆為 no-op 之「複寫isAdmin」死碼
        // (userFind.isAdmin = isAdminSelf, 把自己指派給自己), 與 JSDoc 舊文「輸入'y'時會複寫」互斥;
        // 依業主裁決採保守解: 刪除死碼、文件對齊實際行為, 不啟用 token→admin 提權路徑。)

        return userFind
    }


    //getAndVerifyClientUser
    let getAndVerifyClientUser = async (token, from = '', { adminOnly = false, userExt = undefined } = {}) => {
        //基於token查找client使用者, 會基於外部getUserByToken以及perm內部users進行查找並比對
        //adminOnly 為 true 時(經 getAndVerifyAdminUser)於完整驗證通過後另要求 perm 列為有效之系統管理者(R-ADMIN-ONLY-01); 預設 false 者(/api/getPerm)一般使用者照常
        //userExt 為 getAndVerifyAdminUser 已取得之外部使用者物件(不再呼叫 getUserByToken); /api/getPerm 不給

        //getTokenUser
        let user = await getTokenUser(token, userExt)

        //isAdmin, 於交給部署方前判定(判準 adminCheck.isAdminRow, perm 列為權威)
        let isAdmin = isAdminRow(user)

        //verifyClientUser, 部署方只收到淺層副本(perm 列之欄位皆為純量): 其函數即使改寫收到之 user(id、isAdmin…)亦不影響本函數回傳之 user——
        //後續以 user.id 為執行身分／查權限樹, 檢查之值即使用之值(perm-run01 外審 sol#2: 否則角色取自 A、執行 id 被改成 M)
        let b = verifyClientUser({ ...user }, from)
        if (isThenable(b)) {
            b = await b
        }

        //check
        if (b !== true) {
            console.log('user', getDiagShape(user))
            srLog.error({ event: 'getAndVerifyClientUser-error', msg: 'userNoPermission', from })
            return Promise.reject(`userNoPermission`)
        }

        //check admin, 一般使用者即使部署方放行亦拒絕(固定語系鍵 userNotAdmin; 只記 from, 不記 token 與使用者資料)
        if (adminOnly && !isAdmin) {
            srLog.error({ event: 'getAndVerifyAdminUser-error', msg: 'userNotAdmin', from })
            return Promise.reject(`userNotAdmin`)
        }

        return user
    }


    //getAndVerifyAdminUser: 權限後台與資料通道只限系統管理者(perm-run01; 使用者 2026-10-24 裁示「系統管理者才能讀寫 4 表, 一般使用者是沒法進權限後台的, 故只能用 token 查自己權限樹」; 規則帳本 R-ADMIN-ONLY-01)
    //在 getAndVerifyClientUser 之完整驗證(外部 getUserByToken → perm users 存在且 isActive='y' → 部署方 verifyClientUser)之後, 另要求該使用者為 perm users 表中 isAdmin='y' 且 isActive='y':
    //perm 以自身 users 表為權威, 不採 token(getUserByToken)宣稱之 isAdmin(user 為 getTokenUser 當次新鮮讀取之 perm 列, 不快取); 不符即 reject 固定語系鍵 userNotAdmin(fail-closed), 記 srLog(只記 from, 不記 token 與使用者資料).
    //部署方 verifyClientUser 仍照常套用(只能再收緊), 不必再以 from 區分系統管理者與一般使用者. 唯一不經本函數之使用者入口為 /api/getPerm(一般使用者以 token 查本人權限樹), 以及應用系統路由(verifyAppUser).
    //判準單一擁有者 adminCheck.isAdminRow(與 requireAdmin 共用)
    //角色於 getTokenUser 回傳當下判定(早於交給部署方 verifyClientUser), 使「檢查之值即使用之值」: 部署方函數即使修改其收到之 user 物件亦不影響角色判定; 但拒絕鍵次序為先 userNoPermission(部署方否決)後 userNotAdmin
    //身分種類先認定(R-APP-TOKEN-01; 跨套件原則〈使用者身分驗證原則〉二之二): 反查之 id 以 'app:' 開頭(isSystemApp)即系統服務用途(不綁使用者, 代表外部應用系統本身), 一律走 verifySystemApp——
    //  不查 perm users 表, 等級看反查之 isApp 與 isAdmin, 再經部署方 verifyAppUser(user, from)(可再收緊); 等級不足者於該處拒絕, 不落入使用者流程. 使用者表有無同 id、同 email、同 name 之列皆不影響.
    //  其餘(使用者 token; 使用者用途之應用系統 token: 反查回所綁使用者之實際資料; id 非 'app:' 開頭之虛擬應用系統)走 getAndVerifyClientUser(adminOnly), 以 perm 列為準, 不在表者被拒.
    //  外部 getUserByToken 只呼叫一次(userExt 共用).
    let getAndVerifyAdminUser = async (token, from = '') => {
        let userExt = await getExtUser(token, 'getTokenUser-error')
        if (isSystemApp(userExt)) {
            return await verifySystemApp(userExt, from, 'getAndVerifyAdminUser-error')
        }
        return await getAndVerifyClientUser(token, from, { adminOnly: true, userExt })
    }


    //getAndVerifyAppUser: 應用系統路由(/api/getPermUserInfor、/syncAndReplaceTabs)之呼叫者驗證——套件自行要求系統管理者等級(perm-run01 P-1, R-APP-TOKEN-01; w-web呼叫者身分驗證.md C5), 部署方 verifyAppUser 照舊套用(只能再收緊)
    //  身分種類先認定(R-APP-TOKEN-01; 跨套件原則〈使用者身分驗證原則〉二之二): 反查之 id 以 'app:' 開頭(isSystemApp)即系統服務用途, 不查 perm users 表, 只看反查之 isAdmin==='y'(isExtAdminUser);
    //  其餘呼叫者在 perm users 表者(不論 isActive; 含使用者用途之應用系統 token: 反查回所綁使用者之實際資料)以該列為準: 須通過 getTokenUser(欄位齊備、對應鍵唯一、列有效)且 isAdmin='y'(isAdminRow);
    //  其餘而不在表者(perm-run02①, 主控裁示, 原則二.8 改版預設相容)亦只看反查之 isAdmin==='y'. 兩者皆**不要求 isApp**: 舊版 sso 之應用系統身分即 isAdmin='y', 未轉傳 isApp 之既有部署升版後不中斷;
    //  不在表之 sso 系統管理者以其自身 token 呼叫亦放行(與使用者用途綁定該系統管理者一致); 在表之一般使用者、使用者用途綁一般使用者、不在表且 isAdmin 非 'y' 者皆拒(固定鍵 userNotAdmin).
    //  嚴格之等級(isSystemAppUser: 另須 isApp y)只用於後台登入檢查與資料通道, 不用於此.
    //  拒絕鍵次序同 getAndVerifyClientUser: 先 userNoPermission(部署方否決)後 userNotAdmin(等級不足); 等級於交給部署方之前判定, 部署方只收淺層副本, 回傳值為交給部署方之前取得者(檢查之值即使用之值).
    let getAndVerifyAppUser = async (token, from = '') => {
        //基於token查找app使用者, 會基於外部getUserByToken進行查找, 故只要getUserByToken提供使用者即可, 可支援getUserByToken給予針對應用程式所產生之虛擬使用者

        //user
        let user = await getExtUser(token, 'getAndVerifyAppUser-error')

        //isLevel, 系統管理者等級
        let isLevel = false
        let userPerm = null
        if (!isSystemApp(user) && (await countPermRows(user)) > 0) {
            userPerm = await getTokenUser(token, user) //非系統服務用途而在 perm 表: 以該列為準(任一關不過 reject 其固定鍵)
            isLevel = isAdminRow(userPerm)
        }
        else {
            isLevel = isExtAdminUser(user) //系統服務用途(不查表), 或不在表者之相容認定: 只看 isAdmin y; 見上方說明
        }

        //userUse, 交給部署方之前取得; 在 perm 表者以其 perm 列之主鍵 id 為執行身分(稽核欄 userId／userIdUpdate 所記之值, 同資料通道之 getUserIdByToken 回 perm 內 id; 使用者用途同所綁使用者,
        //mappingBy 為 email／name 或外部列〔對 srcKey〕時外部 id 與 perm 主鍵不同; 外審 sol F02), 不在表者(系統服務用途)為其外部 id(如 'app:<金鑰主鍵>')
        let userUse = (userPerm !== null) ? { ...user, id: userPerm.id } : { ...user }

        //verifyAppUser
        let b = verifyAppUser({ ...user }, from)
        if (isThenable(b)) {
            b = await b
        }

        //check
        if (b !== true) {
            console.log('user', getDiagShape(user))
            srLog.error({ event: 'getAndVerifyAppUser-error', msg: 'userNoPermission', from })
            return Promise.reject(`userNoPermission`)
        }

        //check level, 只記 from, 不記 token 與使用者資料
        if (!isLevel) {
            srLog.error({ event: 'getAndVerifyAppUser-error', msg: 'userNotAdmin', from })
            return Promise.reject(`userNotAdmin`)
        }

        return { user: userUse, isPermRow: userPerm !== null }
    }


    //p
    let p = {
        //checkToken, 資料通道(/api/main 之 RPC 與 ORM 執行、上傳、下載)之連線驗證, 與 api/getUserByToken(登入)採同一授權強度:
        //外部 getUserByToken → 欄位齊備 → 反查 perm users(mappingBy)且 isActive='y' → verifyClientUser(user, from)
        //why: 2026-09-07 前僅驗外部 token 欄位齊備(checkUser), 不查 perm users 與 isActive, 亦不經 verifyClientUser,
        //致不在 perm users 表之外部使用者、被停用(isActive='n')之使用者仍可經資料通道讀寫全部權限資料(實測 A3/A4, 見 tmp/probe-report.json);
        //改為與登入入口對稱, 使 UI 之「是否有效」與部署層 verifyClientUser 政策對資料通道亦生效.
        //from 為 w-converhp 之 apiType('main' / 'upload-controller' / 'upload-slice' / 'download-get-filename' / 'download-get-file' / 'download'),
        //供部署層 verifyClientUser(user, from) 區分入口.
        //perm-run01(R-ADMIN-ONLY-01): 資料通道只限系統管理者——完整驗證通過後另要求 perm 列 isAdmin='y' 且 isActive='y', 所有入口(main 之 RPC／表 select／系統函數, 上傳下載各 apiType)同一道閘; 一般使用者即使部署方放行亦拒絕(只能用 /api/getPerm 查本人權限樹)
        checkToken: async(token, from = '') => {

            //getAndVerifyAdminUser, reject 時 key: cannotFindUserFromToken / cannotGetUserFromPerm / userNoPermission / userNotAdmin 等
            await getAndVerifyAdminUser(token, from)

            return true
        },
    }


    //parsePayload
    let parsePayload = async (req) => {

        //payload
        let payload = get(req, 'payload')

        //to obj
        if (isestr(payload)) {
            payload = j2o(payload)
        }

        //check
        if (!iseobj(payload)) {
            console.log('payload', getDiagShape(payload))
            srLog.error({ event: 'parsePayload-error', msg: 'invalidPayload' })
            return Promise.reject(`invalidPayload`)
        }

        //from
        let from = get(payload, 'from', '')

        //check
        if (!isestr(from)) {
            console.log('payload', getDiagShape(payload))
            srLog.error({ event: 'parsePayload-error', msg: 'invalidFromInPayload' })
            return Promise.reject(`invalidFromInPayload`)
        }

        //rows
        let rows = get(payload, 'rows', [])

        //check
        if (!isarr1(rows)) {
            console.log('payload', getDiagShape(payload))
            srLog.error({ event: 'parsePayload-error', msg: 'invalidRowsInPayload' })
            return Promise.reject(`invalidRowsInPayload`)
        }

        //inp
        let inp = {
            from,
            rows,
        }

        return inp
    }


    //getGenUserByKV
    let getGenUserByKV = async(keyUser, valueUser, onlyActive = true) => {

        //userFind, 與 getTokenUser 同一判準(pickUniqueUser): 非恰 1 筆不取首筆(目前僅以主鍵 id 呼叫, 恆 ≤ 1 筆)
        //onlyActive 為 false 時不篩 isActive(requireAdmin 判斷「是否在 perm users 表中」用, 停用之列也算在表中)
        let cond = { [keyUser]: valueUser }
        if (onlyActive) {
            cond.isActive = 'y'
        }
        let userRs = await woItems.users.select(cond)
        let { user: userFind } = pickUniqueUser(userRs)

        //check
        if (!iseobj(userFind)) {
            return null
        }

        return userFind
    }


    //requireAdmin: 函數層級之角色檢查(perm-run03 範圍四; dspec/使用者身分驗證原則.md 二.4「函數層級須另檢查角色, 不得只靠部署方之授權設定把關」; w-web呼叫者身分驗證.md C2, 使用者 2026-10-23 裁示採②):
    //改變狀態之 kpFunExt 函數(updateTargets／updatePemis／updateGrups／updateUsers; getWebInfor、getStaEvent、getStaEventTable 為唯讀不在此列)限 perm users 表中有效(isActive='y')且 isAdmin='y' 之使用者.
    //perm 以自身 users 表為權威, 不採 token(getUserByToken)宣稱之 isAdmin(同 getTokenUser); userId 為 getUserIdByToken 回傳之 perm 內 id, 此處再新鮮讀取一次(角色可能於連線後被改, 不信任快取).
    //不符即 reject 固定錯誤鍵 userNotAdmin、零寫入(先於 lockSave／表鎖／任何讀庫), 記 srLog(只記函數名與 userId, 不記 token 與使用者資料); 讀取失敗(ORM 例外)一律視同不符(fail-closed)
    //系統服務用途(R-APP-TOKEN-01): userId 以 'app:' 開頭者(getUserIdByToken 所回者只有系統服務用途為此形, 見 getTokenUser), 不查 perm users 表即視為有效——每個函數呼叫前 getUserIdByToken 已重新驗證 token 與等級, 被撤銷之金鑰無法抵達此處.
    //  userId 只來自 getUserIdByToken, 前端與外部無法提供. 其餘一律以 perm users 表之列為準, 列不存在即不符.
    //
    //回傳 recheck(R-ADMIN-RECHECK-01): 呼叫者須交給寫入核心, 於取得表鎖之後、寫入之前再執行一次——本函數之判定早於取鎖, 等鎖期間操作者可能已被降權、停用或刪除. 條件與此處相同(重讀該列), 不符時同樣 reject userNotAdmin 並記 srLog(另記 stage:'locked').
    //  系統服務用途者回 null(不需再驗): 其等級不在本系統之資料表, 等鎖期間不因他人之寫入而改變; 其金鑰於等鎖期間被撤銷者, 自下一次呼叫起被拒
    //
    //checkAdminRow: 重讀 perm users 表之該列並判其等級, 不符或讀取失敗者 reject userNotAdmin; requireAdmin 與外部同步之鎖內再驗共用. stage 只供 srLog 區分: 未給為進入函數時, 'locked' 為取鎖後再驗
    let checkAdminRow = async (userId, funcName, stage) => {
        let ok = false
        try {
            ok = isAdminRow(await getGenUserByKV('id', userId, false))
        }
        catch (err) {
            srLog.warn({ event: 'requireAdmin-read-fail', err: getDiagBriefErr(err, LOG_ERR_OPT), funcName, userId, stage }) //讀庫失敗之原因(摘要); 處置同不符, 仍記下方 requireAdmin-error 並拒絕
        }
        if (!ok) { //縱深防禦: 資料通道已於連線閘與執行身分要求系統管理者(R-ADMIN-ONLY-01), 此處對新鮮讀取之列再判一次(連線後角色被降級之競態)
            srLog.error({ event: 'requireAdmin-error', msg: 'userNotAdmin', funcName, userId, stage })
            return Promise.reject('userNotAdmin')
        }
    }
    let requireAdmin = async (userId, funcName) => {
        if (isSystemAppId(userId)) {
            return null
        }
        await checkAdminRow(userId, funcName)
        return () => checkAdminRow(userId, funcName, 'locked')
    }


    //requireEditable: 畫面為唯讀者, 後端亦拒絕由畫面呼叫之對應更新函數(R-EDITMODE-01, ADR-054): 能送出該函數之畫面皆唯讀(判準 editMode.mjs, 與前端 LayoutContent*.vue 之條件相同)即 reject 固定語系鍵 saveTableReadOnly、零寫入.
    //於 requireAdmin 之後呼叫(先驗身分, 非系統管理者之回應不因設定而異); 外部同步 /syncAndReplaceTabs 與維護工具不經此處, 不受影響
    let getFuncEdit = createFuncEditable({
        targets: { showMode: showModeEditTargets, mode: modeEditTargets },
        pemis: { showMode: showModeEditPemis, mode: modeEditPemis },
        grups: { showMode: showModeEditGrups, mode: modeEditGrups },
        users: { showMode: showModeEditUsers, mode: modeEditUsers },
    })
    //通過者回傳只採納之欄位名陣列(null 為採納全部): 該表自己之頁唯讀而由他頁之對話框送出者(及使用者頁為 'for:grups' 者)只採納該對話框所能改之指派欄, 其餘以資料庫現值為準
    let requireEditable = async (userId, funcName) => {
        let { editable, pickKeys } = getFuncEdit(funcName)
        if (!editable) {
            srLog.error({ event: 'requireEditable-error', msg: 'saveTableReadOnly', funcName, userId })
            return Promise.reject('saveTableReadOnly')
        }
        return pickKeys
    }


    //resolvePermUserId: /api/getPermUserInfor 之 userId(外部應用傳入)依登入對應解析(perm-run05, 規則帳本 R-MAPKEY-05; 主控 2026-10-24 收件裁示②):
    //mappingBy 為 'id' 時, 外部應用手上只有外部使用者 id(即登入識別: 外部列對 srcKey、後台列對 id), 不知本系統配發之內部 id, 故與登入入口同一判準(keyCheck.findLoginUsers)解析:
    //命中多筆(不論有效與否)→ 拒絕 ambiguousUserFromPerm(不取首筆); 恰 1 筆有效 → 回 { userId: 其內部 id, userFind: 該列 };
    //其餘(查無或恰 1 筆停用)→ 回 { userId: null, userFind: null }(視同查無使用者, 回全停用之空權限, 與修正前查無使用者行為相同);
    //以解析出之列直接算權限, 不再以內部 id 重讀(外審 sol 第一輪#2: 解析與重讀之間該列可被刪除、同 id 被另一人佔用, 重讀會取得另一人之權限);
    //'email'／'name' 時 userId 維持內部 id(行為不變, userFind 為 undefined 表示照舊以 id 讀取). 僅此路由使用: /api/getPerm 之 userIdSelf 已是 getTokenUser 回傳之內部 id, 不得再解析.
    let resolvePermUserId = async (userIdFind) => {
        if (mapKeyOf(mappingBy) !== null) {
            return { userId: userIdFind, userFind: undefined }
        }
        let { user, count } = await findLoginUsers(woItems.users, mappingBy, userIdFind)
        if (count > 1) {
            console.log('mappingBy', mappingBy, 'count', count)
            srLog.error({ event: 'api/getPermUserInfor-error', msg: 'ambiguousUserFromPerm', mappingBy, count })
            return Promise.reject('ambiguousUserFromPerm')
        }
        return iseobj(user) ? { userId: user.id, userFind: user } : { userId: null, userFind: null }
    }


    //getGenUserByUserId
    let getGenUserByUserId = async(userId) => {

        //userFind
        let userFind = await getGenUserByKV('id', userId)

        //check
        if (!iseobj(userFind)) {
            return null
        }

        return userFind
    }


    //getGenUserAndRulesByUserId
    let getGenUserAndRulesByUserId = async (userId, userPre = undefined) => {

        //userFind, userPre 非 undefined 時(含 null＝查無)為呼叫端已解析之列, 直接採用不重讀(resolvePermUserId); 否則依 userId 讀取
        let userFind = (userPre !== undefined) ? userPre : await getGenUserByUserId(userId)
        // console.log('userFind', userFind)

        //grups
        let grups = await woItems.grups.select()
        // console.log('grups', grups)

        //pemis
        let pemis = await woItems.pemis.select()
        // console.log('pemis', pemis)

        //targets
        let targets = await woItems.targets.select()
        // console.log('targets', targets)

        //getUserRules, 評估時之任何例外一律轉為固定語系鍵 cannotGetUserRules: 不得把引擎原文(如 TypeError 的 message)經 getPerm／getPermUserInfor 回給外部應用(R-KEY-PROP-01, 錯誤一律回 key)
        let kur = null
        try {
            kur = getUserRules(userFind, grups, pemis, targets)
        }
        catch (err) {
            console.log('userId', getDiagShape(userId))
            console.log('getUserRules', getDiagBriefErr(err)) //錯誤訊息可能含授權字串之內容(如 JSON 剖析錯誤附原文片段), 只印類別
            srLog.error({ event: 'getGenUserAndRulesByUserId-error', msg: 'cannotGetUserRules', userId: logText(userId) }) //mappingBy 為 email／name 時 userId 即 getPermUserInfor 之查詢參數(請求來源), 單行化並限長
            return Promise.reject(`cannotGetUserRules`)
        }
        // console.log('getUserRules', kur)

        //check
        if (!iseobj(kur)) {
            console.log('userId', getDiagShape(userId))
            srLog.error({ event: 'getGenUserAndRulesByUserId-error', msg: 'cannotGetUserRules', userId: logText(userId) })
            return Promise.reject(`cannotGetUserRules`)
        }

        //grupsNames
        let grupsNames = map(get(kur, 'grups', []), 'name') //kur.grups僅會提供isActive='y', 故grupsNames為有效權限群組名稱
        grupsNames = join(grupsNames, ';')

        return {
            user: {
                ...userFind,
                grupsNames,
            },
            // grups: get(kur, 'grups', []),
            rules: get(kur, 'rules', []),
        }
    }


    //pathStaticFiles
    let pathStaticFiles = 'dist'
    let npmPathStaticFiles = './node_modules/w-web-perm/dist'
    if (fsIsFolder(npmPathStaticFiles)) {
        pathStaticFiles = npmPathStaticFiles
    }
    // console.log('pathStaticFiles', pathStaticFiles)


    //subfolder
    let fnEntryIn = 'index.tmp'
    let fnEntryOut = 'index.html'
    try {
        let fpEntryIn = path.resolve(pathStaticFiles, fnEntryIn)
        if (!fsIsFile(fpEntryIn)) {
            fpEntryIn = path.resolve(pathStaticFiles, fnEntryOut) //本機開發另使用html替代tmp
        }
        if (!fsIsFile(fpEntryIn)) {
            console.log('fpEntryIn', fpEntryIn)
            throw new Error(`invalid fpEntryIn`)
        }
        let fpEntryOut = path.resolve(pathStaticFiles, fnEntryOut)
        let c = chkFsResult(fsReadText(fpEntryIn), 'can not read entry')
        c = replace(c, '/mperm/', '{sfd}/') //方法同genEntry
        c = replace(c, '{sfd}', subfolder)
        c = replace(c, '{urlRedirect}', urlRedirect)
        c = replace(c, '{language}', language)
        if (fsReadText(fpEntryOut).success !== c) { //內容與現檔相同者不重寫
            chkFsResult(fsWriteTextAtomic(fpEntryOut, c), 'can not write entry') //先寫同夾暫存檔再改名: 失敗時現檔不變, 不留空檔或半份檔
        }
    }
    catch (err) {
        console.log('generate entry error', getDiagBriefErr(err))
        console.log(`can not generate ${fnEntryOut}`)
        srLog.error({ event: 'boot-genEntry', key: 'entryHtmlFailed', err: getDiagBriefErr(err, LOG_ERR_OPT) }) //服務照常(API 不受影響, 只是前端入口頁未更新); 事件名同 w-web-sso
    }


    //reBearerAuth: 連線閘 Authorization 標頭之 Bearer 方案(見 verifyConn): `Bearer` 不分大小寫、其後恰一個空白、憑證為非空白字元序列(整段須吻合)
    let reBearerAuth = /^Bearer (\S+)$/i


    //routeResult: hapi 路由失敗(state 為 error)時之 msg 一律為固定語系鍵(R-ROUTE-MSG-01; perm-run01 本輪, 外審 sol#5; 判準在 routeResult.mjs):
    //已知語系鍵原樣回傳, 其餘(Error.message、ORM／I/O 原文、非鍵字串)改回 anUnexpectedErrorOccurred, 原文只入 srLog. 四條 hapi 路由(/api/getUserByToken、/api/getPerm、/api/getPermUserInfor、/syncAndReplaceTabs)皆經此
    let routeResult = createRouteResult({ srLog })


    //verifySyncCaller: POST /syncAndReplaceTabs 之呼叫者驗證(query 之 token → getAndVerifyAppUser), 通過者回傳 { userId, recheck }(執行身分, 及鎖內再驗等級之函數或 null), 否則 reject 固定語系鍵.
    //收取請求本體之前(checkSyncCaller)與處理函數內各呼叫一次, 判準與回覆之鍵只有這一份
    let verifySyncCaller = async (req) => {
        //提供對象為node使用者, 須為系統管理者, 須先檢測token是否有效, 再進行數據變更

        //token
        let token = get(req, 'query.token', '')

        //check
        if (!isestr(token)) {
            console.log('req.query', getDiagShape(get(req, 'query')))
            console.log('token', maskDiagToken(token))
            console.log('[API]syncAndReplaceTabs/check token: invalid token')
            srLog.error({ event: 'api/syncAndReplaceTabs-error', msg: 'tokenNoPermission' })
            return Promise.reject(`tokenNoPermission`)
        }

        //getAndVerifyAppUser, 先驗身分(含系統管理者等級, R-APP-TOKEN-01)再驗 keyTable 等參數(P-5): 未通過驗證者之回應與 srLog 皆與 keyTable 無關, 不得由參數錯誤鍵之差異探測表名
        let { user, isPermRow } = await getAndVerifyAppUser(token, 'syncAndReplaceTabs')

        //check user
        if (!iseobj(user)) {
            console.log('token', maskDiagToken(token))
            console.log('[API]syncAndReplaceTabs/check user: invalid user')
            srLog.error({ event: 'api/syncAndReplaceTabs-error', msg: 'tokenNoPermission' })
            return Promise.reject(`tokenNoPermission`)
        }

        //userId
        let userId = get(user, 'id', '')

        //check userId
        if (!isestr(userId)) {
            console.log('token', maskDiagToken(token))
            console.log('user', getDiagShape(user))
            console.log('[API]syncAndReplaceTabs/check userId: invalid userId')
            srLog.error({ event: 'api/syncAndReplaceTabs-error', msg: 'tokenNoPermission' })
            return Promise.reject(`tokenNoPermission`)
        }

        //recheck, 等級依 perm users 表之列判定者, 由寫入核心於取得表鎖後以同一列再驗(R-ADMIN-RECHECK-01); 系統服務用途與不在表者之等級不在本系統之資料表, 不需再驗
        let recheck = isPermRow ? () => checkAdminRow(userId, 'syncAndReplaceTabs', 'locked') : null

        return { userId, recheck }
    }


    //checkSyncCaller: 於收取請求本體之前驗證 /syncAndReplaceTabs 之呼叫者(跨套件規格〈服務端之檢測原則〉D3; 規則帳本 R-SYNC-PREAUTH-01, ADR-054): hapi 於 onPreAuth 之後才讀本體, 未通過者於此即回覆, 不讀本體.
    //回覆與處理函數內驗證失敗者相同(HTTP 200、{ state:'error', msg:<語系鍵> }). 不改用 gate 'login': 該關卡驗的是 Authorization 標頭之使用者權杖(verifyConn), 本路由驗的是 query 之應用系統權杖, 且其回覆為 401
    let checkSyncCaller = async (req, h) => {
        if (req.route.path !== '/syncAndReplaceTabs' || req.route.method !== 'post') {
            return h.continue
        }
        let r = await pm2resolve(verifySyncCaller)(req)
        if (r.state === 'success') {
            return h.continue
        }
        return h.response(routeResult(r, 'api/syncAndReplaceTabs-error')).takeover()
    }


    //apis, gate 為 w-serv-hapi 1.1.93 起每條路由必填之存取宣告: 四條皆為 'public'(框架不代驗), 身分由各路由自行驗證——getUserByToken／getPerm 驗 client 使用者, getPermUserInfor／syncAndReplaceTabs 驗 app 使用者;
    //不可改 'login': verifyConn 要求系統管理者, 會擋下以 /api/getPerm 查本人權限樹之一般使用者, 且失敗之回覆形狀不同. 「哪條路由由誰能使用」之對照表見 test/tools/accessTable.mjs(R-ACCESS-01)
    let apis = [

        {
            method: 'GET',
            gate: 'public', //身分由 handler 自行驗證(見上)
            path: '/api/getUserByToken', //未登入主頁時需先檢測token, getUserByToken為w-ui-loginout預設值, 若要更改兩邊須同時修改
            handler: async function (req, res) {
                // console.log('getUserByToken', req)

                async function core() {
                    //提供對象為browser使用者, 須先檢測token是否有效, 確認後回傳該使用者之資訊物件

                    //token
                    let token = get(req, 'query.token', '')
                    // console.log('token', token)

                    //check
                    if (!isestr(token)) {
                        console.log('req.query', getDiagShape(get(req, 'query')))
                        console.log('token', maskDiagToken(token))
                        console.log('[API]getUserByToken/check token: invalid token')
                        srLog.error({ event: 'api/getUserByToken-error', msg: 'tokenNoPermission' })
                        return Promise.reject(`tokenNoPermission`)
                    }

                    //getAndVerifyAdminUser, 後台登入檢查只限系統管理者(perm-run01, R-ADMIN-ONLY-01): 一般使用者即使部署方放行亦拒絕(userNotAdmin, 前端顯示「無權進入權限後台」); 一般使用者查本人權限樹走 /api/getPerm
                    let user = await getAndVerifyAdminUser(token, 'getUserByToken')
                    // console.log('user', user)

                    //check
                    if (!iseobj(user)) {
                        console.log('token', maskDiagToken(token))
                        console.log('[API]getUserByToken/check user: invalid user')
                        srLog.error({ event: 'api/getUserByToken-error', msg: 'tokenNoPermission' })
                        return Promise.reject(`tokenNoPermission`)
                    }

                    //info
                    srLog.info({ event: 'api/getUserByToken-success', userId: get(user, 'id', '') })

                    return user
                }

                //pm2resolve core
                let r = await pm2resolve(core)() //w-ui-loginout接收已預設格式用pm2resolve轉過, 須另提取state進行判斷
                r = routeResult(r, 'api/getUserByToken-error') //失敗一律固定語系鍵, 原文只入 srLog
                // console.log('getUserByToken', r)

                return r
            },
        },
        {
            method: 'GET',
            gate: 'public', //身分由 handler 自行驗證(見上)
            path: '/api/getPerm',
            handler: async function (req, res) {
                // console.log('getPerm', req)

                async function core() {
                    //提供對象為node與browser端, 須為client使用者, 須先檢測token是否有效, 再依照token取得使用者資訊物件, 再由其userId查詢回傳該使用者之權限資訊物件

                    //token
                    let token = get(req, 'query.token', '')
                    // console.log('token', token)

                    //check
                    if (!isestr(token)) {
                        console.log('req.query', getDiagShape(get(req, 'query')))
                        console.log('token', maskDiagToken(token))
                        console.log('[API]getPerm/check token: invalid token')
                        srLog.error({ event: 'api/getPerm-error', msg: 'tokenNoPermission' })
                        return Promise.reject(`tokenNoPermission`)
                    }

                    //getAndVerifyClientUser, 發起token的所屬使用者, 驗證僅對client使用者, 不得使用app使用者
                    let userSelf = await getAndVerifyClientUser(token, 'getPerm')
                    // console.log('userSelf', userSelf)

                    //check
                    if (!iseobj(userSelf)) {
                        console.log('token', maskDiagToken(token))
                        console.log('[API]getPerm/check userSelf: invalid userSelf')
                        srLog.error({ event: 'api/getPerm-error', msg: 'tokenNoPermission' })
                        return Promise.reject(`tokenNoPermission`)
                    }

                    //userIdSelf, client使用者的userId
                    let userIdSelf = get(userSelf, 'id', '')
                    // console.log('userIdSelf', userIdSelf)

                    //check
                    if (!isestr(userIdSelf)) {
                        console.log('token', maskDiagToken(token))
                        console.log('userSelf', getDiagShape(userSelf))
                        console.log('[API]getPerm/check userIdSelf: invalid userIdSelf')
                        srLog.error({ event: 'api/getPerm-error', msg: 'tokenNoPermission' })
                        return Promise.reject(`tokenNoPermission`)
                    }

                    //getGenUserAndRulesByUserId, 查找到的client使用者與權限; 第2參傳入驗證時取得之列(userSelf), 直接採用不以 id 重讀:
                    //驗證與重讀之間(含 verifyClientUser 為 async 之等待期間)該列可能被改登入鍵或刪除後同 id 換人, 重讀會回另一人之資料與權限樹(同 /api/getPermUserInfor 之 resolvePermUserId, perm-run01 外審 sol#3)
                    let userWithRulesSelf = await getGenUserAndRulesByUserId(userIdSelf, userSelf)
                    // console.log('getGenUserAndRulesByUserId', r)

                    //check
                    if (!iseobj(userWithRulesSelf)) {
                        console.log('token', maskDiagToken(token))
                        console.log('userSelf', getDiagShape(userSelf))
                        console.log('userIdSelf', getDiagShape(userIdSelf))
                        console.log('[API]getPerm/check userWithRulesSelf: invalid userWithRulesSelf')
                        srLog.error({ event: 'api/getPerm-error', msg: 'tokenNoPermission' })
                        return Promise.reject(`tokenNoPermission`)
                    }

                    //info
                    srLog.info({ event: 'api/getPerm-success', userId: userIdSelf })

                    return userWithRulesSelf
                }

                //pm2resolve core
                let r = await pm2resolve(core)()
                r = routeResult(r, 'api/getPerm-error') //失敗一律固定語系鍵, 原文只入 srLog
                // console.log('getPerm r', r)

                return r
            },
        },
        {
            method: 'GET',
            gate: 'public', //身分由 handler 自行驗證(見上)
            path: '/api/getPermUserInfor',
            handler: async function (req, res) {
                // console.log('getPermUserInfor', req)

                async function core() {
                    //提供對象為node端, 須為app使用者, 須先檢測token是否有效, 再由其userId查詢回傳該使用者權限資訊物件

                    //tokenSelf
                    let tokenSelf = get(req, 'query.token', '')
                    // console.log('token', token)

                    //check
                    if (!isestr(tokenSelf)) {
                        console.log('req.query', getDiagShape(get(req, 'query')))
                        console.log('[API]getPermUserInfor/check tokenSelf: invalid tokenSelf')
                        srLog.error({ event: 'api/getPermUserInfor-error', msg: 'tokenNoPermission' })
                        return Promise.reject(`tokenNoPermission`)
                    }

                    //getAndVerifyAppUser, 發起token的所屬使用者, 驗證須為app使用者
                    let { user: userSelf } = await getAndVerifyAppUser(tokenSelf, 'getPermUserInfor')
                    // console.log('userSelf', userSelf)

                    //check
                    if (!iseobj(userSelf)) {
                        console.log('req.query', getDiagShape(get(req, 'query')))
                        console.log('tokenSelf', maskDiagToken(tokenSelf))
                        console.log('[API]getPermUserInfor/check userSelf: invalid userSelf')
                        srLog.error({ event: 'api/getPermUserInfor-error', msg: 'tokenNoPermission' })
                        return Promise.reject(`tokenNoPermission`)
                    }

                    //userIdFind, 欲查找使用者的userId
                    let userIdFind = get(req, 'query.userId', '')
                    // console.log('userIdFind', userIdFind)

                    //check
                    if (!isestr(userIdFind)) {
                        console.log('req.query', getDiagShape(get(req, 'query')))
                        console.log('tokenSelf', maskDiagToken(tokenSelf))
                        console.log('[API]getPermUserInfor/check userIdFind: invalid userIdFind')
                        srLog.error({ event: 'api/getPermUserInfor-error', msg: 'tokenNoPermission' })
                        return Promise.reject(`tokenNoPermission`)
                    }

                    //resolvePermUserId, mappingBy 為 id 時依登入對應解析出使用者列(外部列傳 srcKey、後台列傳 id; 多筆拒絕), email／name 時維持內部 id
                    let userPerm = await resolvePermUserId(userIdFind)

                    //getGenUserAndRulesByUserId, 查找到的使用者與權限(已解析之列直接採用)
                    let userWithRulesFind = await getGenUserAndRulesByUserId(userPerm.userId, userPerm.userFind)
                    // console.log('getGenUserAndRulesByUserId', userWithRulesFind)

                    //check
                    if (!iseobj(userWithRulesFind)) {
                        console.log('userIdFind', getDiagShape(userIdFind))
                        console.log('[API]getPermUserInfor/check userWithRulesFind: invalid userWithRulesFind')
                        srLog.error({ event: 'api/getPermUserInfor-error', msg: 'userIdNoPermrules' })
                        return Promise.reject(`userIdNoPermrules`)
                    }

                    //info
                    srLog.info({ event: 'api/getPermUserInfor-success', userId: logText(userIdFind) })

                    return userWithRulesFind
                }

                //pm2resolve core
                let r = await pm2resolve(core)() //w-ui-loginout接收已預設格式用pm2resolve轉過, 須另提取state進行判斷
                r = routeResult(r, 'api/getPermUserInfor-error') //失敗一律固定語系鍵, 原文只入 srLog
                // console.log('getPermUserInfor', r)

                return r
            },
        },
        {
            method: 'POST',
            gate: 'public', //身分由 checkSyncCaller(收取本體之前)與 handler 各驗一次(見上)
            path: '/syncAndReplaceTabs',
            handler: async function (req, res) {
                // console.log('syncAndReplaceTabs', req)
                // console.log('syncAndReplaceTabs payload', req.payload)

                async function core() {

                    //verifySyncCaller, 收取本體之前已驗過一次(checkSyncCaller), 此處再驗: 執行身分以此次為準(本體收取期間權杖可能已失效)
                    let { userId, recheck } = await verifySyncCaller(req)

                    //keyTable, 已通過身分驗證者才檢查
                    let keyTable = get(req, 'query.keyTable', '')

                    //check
                    if (!isestr(keyTable)) {
                        console.log('req.query', getDiagShape(get(req, 'query')))
                        console.log('keyTable', getDiagShape(keyTable))
                        console.log('[API]syncAndReplaceTabs/check keyTable: invalid keyTable')
                        srLog.error({ event: 'api/syncAndReplaceTabs-error', msg: 'tokenNoPermission' })
                        return Promise.reject(`tokenNoPermission`)
                    }

                    //check keyTable
                    let allowedTables = ['targets', 'pemis', 'grups', 'users']
                    if (!allowedTables.includes(keyTable)) {
                        console.log('[API]syncAndReplaceTabs/check keyTable: unexpected keyTable', getDiagShape(keyTable))
                        srLog.error({ event: 'api/syncAndReplaceTabs-error', msg: 'invalidKeyTable', keyTable: logText(keyTable) })
                        return Promise.reject(`invalidKeyTable`)
                    }

                    //parsePayload
                    let inp = await parsePayload(req)

                    //syncAndReplaceTabs
                    let r = await sc.syncAndReplaceTabs(userId, inp, keyTable, { recheck })

                    //info
                    srLog.info({ event: 'api/syncAndReplaceTabs-success', userId, keyTable })

                    return r
                }

                //pm2resolve core
                let r = await pm2resolve(core)()
                r = routeResult(r, 'api/syncAndReplaceTabs-error') //失敗一律固定語系鍵, 原文只入 srLog
                // console.log('syncAndReplaceTabs', r)

                return r
            },
        },
    ]


    //tableNamesExec, tableNamesSync
    let tableNamesExec = keys(ds)
    // let tableNamesSync = filter(tableNamesExec, (v) => {
    //     return strright(v, 5) !== 'Items'//不同步數據
    // })
    let tableNamesSync = tableNamesExec


    //WServHapiServer, w-serv-hapi 1.1.6 起設定錯誤於建構時同步拋出: 記 srLog(key)後轉拋(規則帳本 R-INIT-01, ADR-026)
    let optWServHapiServer = {
        port: serverPort,
        pathStaticFiles,
        apiName: 'api',
        apis,
        tokenType: 'Bearer',
        checkTimeoutMs, //框架對 verifyConn、getUserIdByToken、authorizeExec 之時限: 與注入函數同值, 而前兩者內依序呼叫兩個注入函數, 故框架可能先到期(同為拒絕)
        verifyConn: async ({ apiType, authorization, query, headers, req }) => {
            // console.log('verifyConn', `apiType[${apiType}]`, `authorization[${authorization}]`)

            //身分驗證責任(dspec/使用者身分驗證原則.md 第三節, 使用方套件標準註解): 框架(w-converhp、w-serv-hapi、w-serv-webdata、w-serv-orm)不驗證 token, 一律由本套件負責.
            //連線閘(verifyConn)與執行身分(getUserIdByToken)皆須完整驗證(token 有效、本系統使用者存在且啟用、部署方授權); hapi apis 路由各自驗證; 函數層級另檢查角色或成員(updateXxx 限 perm users 表之 isAdmin='y', requireAdmin); 公開入口只限列名者.
            //本函數: 驗連線標頭之 token(getAndVerifyAdminUser: 外部 getUserByToken → perm users 存在且 isActive='y' → 部署方 verifyClientUser(user, apiType) → perm 列 isAdmin='y', R-ADMIN-ONLY-01: 權限後台與資料通道只限系統管理者, 一般使用者查本人權限樹走 /api/getPerm).

            //token: Authorization 須為 Bearer 方案(方案名不分大小寫, 與憑證間為單一空白; perm-run01 本輪 P-3, 對照 w-web-api 1.1.16), 其餘(Basic、Token、無方案、多個空白)一律視同無 token.
            //原以 strdelleft(authorization, 7) 無條件刪前 7 字元而從不驗方案: 前綴恰 7 字元者(含空白; 如 'Digest <token>'、'Bearer<Tab><token>'、任意 7 字元)被截得完整權杖而通過連線閘;
            //  6 字元前綴者('Basic <token>'、'Token <token>')則多截掉權杖首字而得錯誤之權杖, 反而被拒(2026-11-23 排程第 598 項以修前碼起後端實測, 見規則帳本 R-BEARER-01).
            //憑證不另限制字元集(token 形狀屬部署方), 但不含空白.
            let mBearer = reBearerAuth.exec(isestr(authorization) ? authorization : '')
            let token = (mBearer === null) ? '' : mBearer[1]
            // console.log('token', token)

            //check
            if (!isestr(token)) {
                console.log('apiType', apiType)
                console.log('authorization', maskDiagToken(authorization))
                console.log('invalid token')
                srLog.error({ event: 'verifyConn-error', ok: false, apiType, msg: 'tokenNoPermission' }) //認證失敗須入 log 供稽核/統計(CLAUDE.md「log 記錄要點」; 同 w-web-api、w-web-task); 只記 key, 不記 authorization 原值
                return false
            }

            //checkToken, 失敗一律回 false(傳輸層回 permission denied); reject 之 err key 記於 verifyConn log 之 msg
            let b = false
            let msg = ''
            let t0 = performance.now()
            await p.checkToken(token, apiType)
                .then(() => {
                    b = true
                })
                .catch((err) => {
                    //已知語系鍵(固定詞彙)原樣; 其餘為 ORM／I/O 之原文(反查 users 表直接呼叫 woItems 之錯誤, 驅動訊息可能回顯連線字串與資料值), 只寫 getDiagBriefErr 摘要(D6, R-LOG-01)
                    msg = logMsgKey(err, (s) => toOutKey(s, '') !== '')
                })
            // console.log('b', b)

            //整段檢查已逾 checkTimeoutMs: 框架對本函數之時限與此同值且起算較早, 該請求已被拒絕, 故記為失敗而不記成通過(R-CHECK-01 第 6 點; 兩個注入函數各自未逾時而合計逾時者才會到此)
            if (b && performance.now() - t0 >= checkTimeoutMs) {
                b = false
                msg = 'verifyConnTimeout'
            }

            //ip, 對齊sso慣例x-forwarded-for取第1個, fallback到req remoteAddress, 取不到則略過
            let ip = get(headers, 'x-forwarded-for', '').split(',')[0].trim()
            if (!isestr(ip)) {
                ip = get(req, 'info.remoteAddress', '') || get(req, 'socket.remoteAddress', '') || get(req, 'connection.remoteAddress', '')
            }
            ip = logText(ip) //來源 IP 可原文(D6), 唯 x-forwarded-for 為請求標頭(使用端可自填), 單行化並限長

            //origin, 請求標頭(使用端可自填, 標準 Origin 不含路徑與帳密): 只留 origin(wsemi maskDiagHttpUrl)並單行化限長
            let origin = logText(maskDiagHttpUrl(get(headers, 'origin', '')))

            //referer, 只記 origin + pathname(ADR-023): 前端以 ?token= 開站(w-ui-loginout 讀完不清網址), 同源請求之 Referer 預設帶完整網址, 原樣記錄即把使用者權杖寫入 srLog
            let referer = logText(maskDiagHttpUrl(get(headers, 'referer', ''), { keepPath: true }))

            //info, 失敗時 msg 為 err key(cannotFindUserFromToken / cannotGetUserFromPerm / userNoPermission 等), 供資安稽核與統計
            if (b) {
                srLog.info({ event: 'verifyConn', ok: b, apiType, ip, origin, referer })
            }
            else {
                srLog.error({ event: 'verifyConn-error', ok: b, apiType, ip, origin, referer, msg })
            }

            return b
        },
        getUserIdByToken: async (token) => { //可使用async或sync函數
            // console.log('getUserIdByToken', token)

            //身分驗證責任(dspec/使用者身分驗證原則.md 第三節, 使用方套件標準註解; 規則 w-web呼叫者身分驗證.md 規則 4): 框架(w-converhp、w-serv-hapi、w-serv-webdata、w-serv-orm)不驗證 token, 一律由本套件負責.
            //連線閘(verifyConn)與執行身分(getUserIdByToken)皆須完整驗證(token 有效、本系統使用者存在且啟用、部署方授權); hapi apis 路由各自驗證; 函數層級另檢查角色或成員; 公開入口只限列名者.
            //本函數: 資料通道只傳遞 token, 反查使用者即驗證身分之步驟(w-serv-orm 1.1.10 起 ORM 層不做使用者檢查): 與連線閘同等完整——經 getAndVerifyAdminUser(外部 getUserByToken → perm users 存在且 isActive='y' → 部署方 verifyClientUser → perm 列 isAdmin='y'),
            //任一關不過即 reject(框架據此不執行函數, fail-closed)並記 srLog, 不回顯 token 與使用者資料. 請求標頭與本體 __sysToken__ 縱為不同 token, 兩個身分亦各經完整驗證(框架不比對兩 token).
            //回傳 perm users 表內該使用者之 id(非外部 token 宣稱之 id): 稽核欄位(userId／userIdUpdate)與函數層級角色檢查(requireAdmin)皆以 perm 內之列為準; mappingBy 為 email／name 時兩者可不同.
            //from 取 'main': 本函數只在資料通道 RPC／表操作(apiType 'main')之執行身分反查時被框架呼叫(上傳下載通道無監聽), 與連線閘對同一請求所用之 apiType 一致, 使部署方 verifyClientUser 依 from 分流之政策兩處一致, 不引入新的 from 值.
            //perm-run01(R-ADMIN-ONLY-01): 與連線閘同為「只限系統管理者」——另要求 perm 列 isAdmin='y' 且 isActive='y'(getAndVerifyAdminUser), 否則 reject userNotAdmin, 框架即不執行函數(含唯讀函數與表 select).
            let user = null
            try {
                user = await getAndVerifyAdminUser(token, 'main')
            }
            catch (err) {
                let key = toOutKey(err, 'cannotFindUserId') //已知語系鍵原樣(cannotFindUserFromToken／cannotGetUserFromPerm／userNoPermission／userNotAdmin 等), 其餘(ORM／I/O 原文、Error)一律 cannotFindUserId, 不外送原文
                srLog.error({ event: 'getUserIdByToken-error', msg: key })
                return Promise.reject(key)
            }
            let userId = get(user, 'id', '')
            if (!isestr(userId)) {
                srLog.error({ event: 'getUserIdByToken-error', msg: 'cannotFindUserId' })
                return Promise.reject(`cannotFindUserId`)
            }
            //系統服務用途之應用系統身分(P-2)回其外部 id('app:<金鑰主鍵>'), 其餘回 perm 列之主鍵(不以 'app:' 開頭, 見 getTokenUser); 稽核欄 userId／userIdUpdate 記之
            return userId
        },
        //系統函數身分關卡(dspec/使用者身分驗證原則.md 二.7、二.8; 規則帳本 R-SYSFUNCS-01): 只公開 [sys:getFuncList](只回函數名稱, 無敏感內容);
        //[sys:polling](取走廣播與同步表時間戳)與 [sys:getTableTags](同步表名與時間戳)須有效身分——前端元件(w-serv-hapi 1.1.8／w-serv-webdata 1.1.16／w-serv-broadcast 1.1.12 起)於輪詢本體帶 __sysToken__, 每輪經 getUserIdByToken 反查.
        //框架預設三者皆公開(相容既有前端元件), 未顯式設定即退回全公開, 故不可省; 缺 __sysToken__ 鍵之輪詢(已發布之舊前端建置檔)升版後被拒, 需重新載入頁面.
        //本套件 getUserIdByToken 為真實反查且對空 token／非系統管理者 fail-closed, 連線閘亦先擋: 所列 [sys:getFuncList] 實際仍須有效系統管理者身分, 只是設定之表述.
        //登入前不連線: src/main.js 之 useWaitToken: true 使前端元件在有 token 之前不輪詢、不取函數清單(與 w-web-sso 不同: sso 登入頁登入前須連線, 故另公開 [sys:polling]), 本套件不需公開 [sys:polling].
        //前提由 test/unit-sysFuncsSite.test.mjs 靜態守護, 行為由 test/api-sysFuncs.test.mjs 守護; 此設定只管三個系統函數, 不影響 kpFunExt.
        sysFuncsPublic: ['[sys:getFuncList]'],
        corsOrigins: ['*'],
        useDbOrm: true,
        kpOrm: woItems,
        //operOrm: procOrm 之包裝(輸入為 userId, tableName, methodName, input), ORM 拒絕之原文只入 srLog、對前端回 key(規則帳本 R-ORM-02)
        operOrm: wrapOperOrm(procOrm, { srLog }),
        tableNamesExec,
        //資料通道只開 select(ADR-026、ADR-015 Update; 規則帳本 R-WSD-01): 前端同步只用 select, 寫入一律經 kpFunExt 之 updateXxx(lockSave、表鎖、寫入前驗證、整表比對);
        //裸 insert/save/del/delAll 繞過上述不變式, 2026-10-14 起不開放(直呼回 can not find function); 對自寫客戶端直呼裸表操作之部署方為行為變更(README Upgrade Notes)
        methodsExec: ['select'],
        //authorizeExec: w-serv-webdata 1.1.7 起 useDbOrm:true 必填; 只對已取得 userId 之 select 放行(methodsExec 之外之第二道), 拒絕記 srLog event 'authorizeExec'.
        //連線者身分之授權在 verifyConn(getAndVerifyAdminUser: 完整驗證＋限系統管理者), 此處不重做
        authorizeExec: createAuthorizeExec({ srLog }),
        tableNamesSync,
        kpFunExt: { //接收參數第1個為userId, 之後才是前端給予參數

            getWebInfor,

            //updateXxx 第 3 參 opt 為用戶端給之 { baseline, returnRows }(草稿載入基準, F-26, R-BASELINE-01; 是否於成功回傳附寫入後之列, 規格第 8 節), 其餘鍵一律不採納(pickKeysOnly 等為伺服端設定, 更不轉給 procOrm); 未給(舊客戶端)見 procCore 之處置
            //四個寫入函數皆先經 requireAdmin(函數層級角色檢查, perm-run03 範圍四): 非 perm users 表中有效之系統管理者 → userNotAdmin、零寫入;
            //再經 requireEditable: 能送出該函數之畫面皆唯讀 → saveTableReadOnly、零寫入(R-EDITMODE-01);
            //requireAdmin 回傳之 recheck 以伺服端設定(第 4 參)交給寫入核心, 於取得表鎖之後再驗一次(R-ADMIN-RECHECK-01)
            updateTargets: async (userId, rows, opt) => {
                let recheck = await requireAdmin(userId, 'updateTargets')
                await requireEditable(userId, 'updateTargets')
                return await pc.updateTargets(userId, rows, opt, { recheck })
            },
            updatePemis: async (userId, rows, opt) => {
                let recheck = await requireAdmin(userId, 'updatePemis')
                await requireEditable(userId, 'updatePemis')
                return await pc.updatePemis(userId, rows, opt, { recheck })
            },
            updateGrups: async (userId, rows, opt) => {
                let recheck = await requireAdmin(userId, 'updateGrups')
                let pickKeysOnly = await requireEditable(userId, 'updateGrups')
                return await pc.updateGrups(userId, rows, opt, { pickKeysOnly, recheck })
            },
            updateUsers: async (userId, rows, optClient) => {
                let recheck = await requireAdmin(userId, 'updateUsers')
                let pickKeysOnly = await requireEditable(userId, 'updateUsers')
                let opt = pickClientOpt(optClient)
                opt.pickKeysOnly = pickKeysOnly //伺服端設定, 於過濾用戶端 opt 之後才加
                return await pc.updateUsers(userId, rows, opt, { recheck })
            },

            getStaEvent: async (userId, timeLength, timeInterval) => {
                try {
                    let rs = await psi.getStaEvent(userId, timeLength, timeInterval)
                    srLog.info({ event: 'getStaEvent-success', userId })
                    return rs
                }
                catch (err) {
                    srLog.error({ event: 'getStaEvent-error', userId, msg: logResKey(err) })
                    throw err
                }
            },

            getStaEventTable: async (userId) => {
                try {
                    let rs = await psi.getStaEventTable(userId)
                    srLog.info({ event: 'getStaEventTable-success', userId })
                    return rs
                }
                catch (err) {
                    srLog.error({ event: 'getStaEventTable-error', userId, msg: logResKey(err) })
                    throw err
                }
            },

        },
        //fpTableTags: 各資料表時間戳檔案(供前端判定是否需重新同步)。
        //w-serv-hapi 1.0.87 起之正式名稱; 舊名 fnTableTags 於該版之前傳下去等同未給(w-serv-webdata 只讀 fpTableTags),
        //故 1.0.86 及之前實際寫的是預設之 ./tableTags.json, 升版後改用本檔名。
        fpTableTags: 'tableTags-web-perm.json',
    }
    try {
        instWServHapiServer = new WServHapiServer(optWServHapiServer)
    }
    catch (err) {
        console.log('WServHapiServer init error', getDiagBriefErr(err))
        srLog.error({ event: 'WServHapiServer-init-error', msg: getDiagBriefErr(err, LOG_ERR_OPT) })
        throw err
    }


    //掛載 checkSyncCaller: w-serv-gate 不收路由自帶之 options.ext.onPreAuth, 故掛於 hapi 伺服器. 於 onPreStart(開始監聽之前、全部路由註冊之後)才加, 使框架關卡之檢查先執行, 且監聽後之每一個請求皆已受檢;
    //getServer 於建構後立即得到伺服器實體, 早於框架啟動伺服器(其啟動先等一輪計時器). 掛載失敗者記 srLog, 處理函數內之驗證仍在(未通過者零寫入), 只是本體會先被收取
    instWServHapiServer.getServer()
        .then((server) => {
            server.ext('onPreStart', () => {
                server.ext('onPreAuth', checkSyncCaller)
            })
        })
        .catch((err) => {
            srLog.error({ event: 'WServHapiServer-init-error', msg: getDiagBriefErr(err, LOG_ERR_OPT) })
        })


    return instWServHapiServer
}


export default WWebPerm
