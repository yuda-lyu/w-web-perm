# 規則帳本:檢查函數、啟動設定、唯讀頁、同步端點之先驗、授權對照表、統計之防護、語系擴充、SDK 之連線回呼

本檔為 2026-12-28 wp1532 新增之分冊,索引見 `rulebook.md`.設計理由見 `spec/設計要點與取捨.md` ADR-054.跨套件規格:〈服務端之檢測原則〉D1、D3、D6,〈輸入參數之檢測機制〉K3、V4,〈診斷輸出與遮罩〉D6.

## R-CHECK-01 部署方之檢查函數只收 true,每次呼叫有時限

1. `verifyClientUser`、`verifyAppUser` 只有得到恰為 `true` 才通過.`false` 為一般之否決,不記警告;其他值一律拒絕,並記 `srLog.warn({ event: 'inject-<函數名>-fail', reason: 'notBoolean', upstreamType })`,只記型別,不記值.
2. 三個注入函數(另含 `getUserByToken`)每次呼叫各有時限 `opt.checkTimeoutMs`(名稱、預設 10000、檢核皆同 w-serv-hapi);逾時視同失敗並記 `reason: 'timeout'`.同一值亦交給 w-serv-hapi.
3. 是否為本層之逾時以 `pmTimeout` 之事件判定,不看錯誤之代碼(注入函數自身亦可能以相同代碼 reject).
4. 時限對同步執行之函數無效,README 與 JSDoc 須寫明.
5. 使用端呼叫 `verify*` 之結果一律以 `b !== true` 判拒絕,不以真假值判斷.
6. 連線閘內依序呼叫兩個注入函數,各自未逾時而合計逾 `checkTimeoutMs` 者,框架已先拒絕該請求:稽核日誌記 `verifyConn-error`(`msg: 'verifyConnTimeout'`),不記成通過.

- 站點:`server/wrapInjected.mjs`(實作);`server/WWebPerm.mjs` 之 `wrapInjected(` 三處、`b !== true` 三處、`optWServHapiServer.checkTimeoutMs` 一處.
- 盤點:`grep -c "= wrapInjected(" server/WWebPerm.mjs` 得 3;`grep -c "b !== true" server/WWebPerm.mjs` 得 3.
- 測試:`unit-wrapInjected` WRAP-010～015、WRAP-SITE-003;`api-accessRoute` AR-003、AR-004、AR-008;`unit-wwebperm-init` SITE-OPT-002.

## R-CALLBACK-WAIT-01 使用端函數之回傳以 isThenable 判斷是否等待

1. 使用端之函數可能回傳有 `then` 方法而非原生 Promise 之物件. 判斷要不要等待一律用 wsemi `isThenable`, 不用 `ispm`(它以物件之型別標籤判斷, 其他 Promise 實作會被當成一般物件).
2. 三個注入函數之等待另由 `wrapInjected` 保證(其包裝為非同步函數). `WWebPerm.mjs` 之判斷保留, 使單看該處即知結果已等待.
3. 讀取 `then` 即拋錯之物件, 視同該函數失敗(`inject-<函數名>-fail`), 不得使驗證通過, 亦不得使請求停住.
4. 判定後要呼叫 `.catch`、`.finally` 者先轉成原生 Promise(只有 `then` 之物件沒有這兩個方法).

- 站點: `server/WWebPerm.mjs` 之 `isThenable(` 4 處(`getExtUser`、`verifySystemApp`、`getAndVerifyClientUser`、`getAndVerifyAppUser`); `src/perm.mjs` 之 `callBack`(以 `Promise.resolve(r)` 轉換後才 `.catch`). `src/getPerm.mjs`、`src/getPermUserInfor.mjs` 之 `funConvertPerm` 一律 `await`, 不需判斷.
- 盤點: `grep -c "ispm(" server/WWebPerm.mjs` 得 0; `grep -c "if (isThenable(" server/WWebPerm.mjs` 得 4.
- 測試: `api-injectReturn` AIR-001、AIR-002(四處 × 同步值、原生 Promise、只有 `then` 之物件、自設標籤之子類、同步拋錯、`then` 讀取即拋錯).

## R-OPT-01 建構選項一律由讀取器取一次;影響身分、位址與保留者給了而無效即拋錯

1. `serverPort`(1～65535)、`mappingBy`(三值)、`logFd`(可作路徑之字串)、`logNumKeep`(1～1000000000)給了而無效者,建構時拋 `invalid opt.<鍵>: must be <允許之值>`,不帶輸入值,不靜默改用預設.
2. 四鍵皆先於建立日誌檔與開啟資料庫之前檢查.
3. `undefined`、`null` 為未給;`logNumKeep` 之空字串亦為未給(沿用舊行為),另三鍵之空字串為給了而無效.
4. `serverPort` 為 0 亦拒:w-serv-hapi 不收 0,收下會改聽另一個埠.
6. 其餘各鍵給了而無效者用預設值.全部鍵皆以 wsemi `getOptReader('w-web-perm', opt, …)` 讀取(只讀自有鍵、每鍵一次),`opt.debug` 為 `true` 時每鍵每行程提示一次,未宣告之鍵亦提示一次;提示只有鍵名與允許之值,不帶所給之值.標籤一律 `'w-web-perm'`,含 `srLog.mjs` 與 `procLang.mjs` 內之讀取.
7. 允許之值:`subfolder`、`urlRedirect`、`webLogo` 為字串(空字串有效);`language` 為 `eng`、`cht`;y/n 旗標只收 `'y'`、`'n'`(`modeEditUsers` 另收 `'for:grups'`),其餘一律當 `'n'`(收嚴,不可放寬);`cascadeRename`、`lockExternalRows` 同一收法(`false`、`'n'` 為關,`true`、`'y'` 為開,其餘為預設之開);欄寬為正數或正數字串,空字串為用前端預設;`logInterval` 為 `hr`、`day`;`staEventMock` 為 `false`、`true`、`'many'`(示範資料不得因其他值而顯示).
8. 新增之鍵須同時列入 `OPT_KEYS`、JSDoc 與 README 之選項表.
9. `logFd` 只在入口讀一次,往下以引數傳遞;`srLog`、`procStaInfor`、`staLogs/**` 不再各自判斷其有效性,寫入與統計讀取必為同一夾.
10. 首頁檔 `dist/index.html` 由樣板產生時以 `fsReadText`、`fsWriteTextAtomic` 加 `chkFsResult` 讀寫;內容與現檔相同者不重寫;寫不成者記 `boot-genEntry` 後繼續啟動,不留空檔、半份檔或暫存檔.
5. 是否為「只採納指定欄位」之模式以 `isarr1(pickKeysOnly)`(陣列且至少一個元素)判斷,不以元素是否有值判斷:後者會使 `['']` 退回整表寫入.

- 站點:`server/WWebPerm.mjs` 之 `rd.strictInt('serverPort'`、`rd.strictPath('logFd'`、`rd.strictEnum('mappingBy'`;`server/srLog.mjs` 之 `rd.strict('logNumKeep'`;`server/procCore.mjs` 之 `isarr1(pickKeysOnly)` 三處.
- 盤點:`grep -rnE "rd\.strict" server` 得 4 列;`grep -c "isarr1(pickKeysOnly)" server/procCore.mjs` 得 3;`grep -rn "getOptReader(" server src` 得 4 列(三列標籤 `'w-web-perm'`,另一列為 `validateRows.mjs` 之內部函數);`grep -cE "get\(opt, " server/WWebPerm.mjs` 得 0.
- 測試:`unit-wwebperm-init` INIT-003、INIT-004、SITE-OPT-002;`unit-procCore-external` EXT-G12、EXT-G13、EXT-G14(空字串主鍵不當成重複);`api-optRead` OR-1～OR-6(真後端:全部未給、各鍵有效、各鍵無效、首頁檔);`unit-srLogStats` ST-004(`logInterval`)、ST-005(未給 log 資料夾者寫入與統計皆用工作目錄下之 `logs`);`unit-validateRows` VR-OPT-001、VR-OPT-002(提示之全文與次數);`unit-fetchJson-sdk` FJ-015、FJ-016(`provideTabs` 引數之檢核,相對網址可用);`unit-procCore-idless` IL-C05(主鍵為布林、物件、陣列者拒收).

## R-EDITMODE-01 畫面為唯讀者,後端亦拒絕由畫面呼叫之更新函數

1. 一頁為唯讀:該頁之 `showModeEdit*` 與 `modeEdit*` 都不是 `'y'`,且使用者頁之 `modeEditUsers` 不是 `'for:grups'`.`showModeEdit*` 為 `'y'` 者畫面有編輯開關,使用者可自行切成編輯,故不是唯讀.
2. 更新函數於「能送出它之頁全部唯讀」時拒絕:`reject 'saveTableReadOnly'`、零寫入、記 `requireEditable-error`.對應表 `SAVE_PAGES`:`updateTargets` ← 管理對象頁;`updatePemis` ← 權限頁;`updateGrups` ← 群組頁、權限頁;`updateUsers` ← 使用者頁、群組頁.只看該表自己之兩鍵會擋掉由另一頁開啟之對話框之合法存檔.
3. 判準只有 `server/editMode.mjs` 一份;次序在 `requireAdmin` 之後,非系統管理者之回應不因設定而異.
4. `POST /syncAndReplaceTabs` 與離線維運工具不經此判準.
5. 新增可送出更新函數之畫面時,同步 `SAVE_PAGES`;由他頁之對話框送出者另同步 `PICK_KEYS`(該對話框所能改之欄).
6. 該表自己之頁唯讀而只由他頁之對話框送出者(群組頁之「所屬使用者」→ `updateUsers`、權限頁之「所屬群組」→ `updateGrups`),只採納該對話框所改之欄(`cgrups`、`cpemis`);其餘欄位、新增、刪除與順序以資料庫現值為準(日誌事件 `updateTabItems-pickKeysOnly`).使用者頁為 `'for:grups'` 者同此.判定為 `server/editMode.mjs` 之 `createFuncEditable` 所回之 `pickKeys`,套用沿用 `procCore` 之 `pickKeysOnly`.

- 站點:`server/WWebPerm.mjs` 之 `await requireEditable(` 四處;前端四頁之 `showIsEditable`、`isEditable` 與 `$fapi.update*` 六處.
- 盤點:`grep -c "await requireEditable(" server/WWebPerm.mjs` 得 4;`grep -rnE '\$fapi\.update(Targets|Pemis|Grups|Users)\(' src` 得 6 列.
- 測試:`unit-editMode` EM-001～009(兩鍵 × 九值 × 四頁,前端與後端逐格對照;八個設定值之接線;採納範圍);`api-editModeSave`(真後端,ES-5 為第 6 點);`unit-procCore-updateTabItems` UNIT-UTI-014(群組只採納權限指派一欄;用戶端自帶同名設定不生效);`e2e-rela-user-grup` E2E-017(使用者頁唯讀、群組頁可編之存檔).

## R-SYNC-PREAUTH-01 同步端點於收取本體之前驗證呼叫者

1. `POST /syncAndReplaceTabs` 於 hapi 之 `onPreAuth`(讀取本體之前)以 `checkSyncCaller` 驗證;未通過者當下回覆,回覆與處理函數內者相同(HTTP 200、`{ state: 'error', msg: <語系鍵> }`).
2. 處理函數內之檢查保留,執行身分以處理函數內之結果為準(收取期間權杖可能已失效).兩處共用 `verifySyncCaller`.
3. 該路由之 `gate` 為 `'public'`,不得改 `'login'`:`'login'` 所驗者為標頭之使用者權杖,本路由驗網址參數之應用系統權杖,且回覆形狀不同.
4. 掛載於 `onPreStart`(全部路由註冊之後、監聽之前):w-serv-hapi 不收路由自帶之 `options.ext.onPreAuth`.
5. 未通過者之本體不收取,亦不收下丟棄(D3):hapi 回覆後關閉連線,本體很大而仍在傳送之請求端可能只看到連線中斷.此與 w-serv-gate 之關卡相同,README 須寫明;不得為使其看得到回覆而改為先收完.測試對此種請求只斷言「相同回覆或連線中斷,零寫入」,不斷言必為回覆.

- 站點:`server/WWebPerm.mjs` 之 `verifySyncCaller` 定義 1、呼叫 2;`server.ext('onPreAuth', checkSyncCaller)` 1.
- 盤點:`grep -cE "verifySyncCaller\)?\(req\)" server/WWebPerm.mjs` 得 2.
- 測試:`api-accessRoute` AR-005;`unit-appToken` AT-S4、AT-S4b、AT-S6.

## R-ACCESS-01 路由與函數之授權對照表

1. 全部 hapi 路由、全部對前端開放之函數、各表經資料通道可用之方法、公開之系統函數,皆列於 `test/tools/accessTable.mjs`,並寫明誰能使用與在何處檢查.
2. 靜態測試以語法樹讀出現況與該表逐一比對,兩邊多或少一項即紅;另以執行中之伺服器核對路由表與函數清單.
3. 新增路由或函數者先列入該表.授權仍於各處理函數內檢查,不改寫為宣告式組裝.

- 測試:`unit-accessTable` ACC-001～004;`api-accessRoute` AR-001;動態之「呼叫者 × 入口」矩陣見 `api-callerMatrix`.

## R-STA-GUARD-01 統計之防護

1. 快取鍵與查詢皆用正規化後之 `timeInterval`(`day` 或 `hr`),不用請求給的原值,快取筆數不隨任意值增加.
2. 以工作執行緒掃描者有時限(`WORKER_TIMEOUT_MS`,10 分鐘);逾時即終止該執行緒並回報失敗,下一次查詢重新執行.
3. 掃描失敗記原因(`getStaEvent-scan-fail`、`getStaEventTable-scan-fail`,只記摘要),對前端之回覆不變.
4. 錯誤文字以 wsemi `getErrorMessage` 取得,不自寫 `err.message || err`.
5. 以事件名為鍵之計數一律用無原型物件或 `Map`,總數(輸出之 `count`)另存,事件名為 `count`、`constructor`、`__proto__`、空字串者不得使任一數字出錯.事件名恰為 `count` 者於統計圖之資料只出現於總數(輸出形狀不變),統計表照列.
6. `timeLength` 與 `timeNow` 之範圍檢查只有一份,統計圖與統計表共用;`timeNow` 無效者視為未給.

- 站點:`server/procStaInfor.mjs`、`server/staLogs/staLogsCore.callWorker.mjs`、`server/staLogs/staLogsCore.shellWorker.mjs`、`server/staLogs/staLogsCore.mjs`;前端讀取各系列計數為 `src/components/LayoutContentStaInfor.vue`(`getOwn`).
- 測試:`unit-staInforGuard` STG-001～009;`unit-staLogs-eventKeys` SK-001～003;`unit-listPages` LP-007.

## R-LANG-EXT-01 語系擴充之某鍵無效者略過,不使啟動失敗

1. `opt.kpLangExt` 之某鍵,其值不是「語系對文字」之物件(`null`、字串、陣列、空物件等)者略過該鍵,內建之同名鍵維持原文字,啟動照常;`opt.debug` 為 `true` 時提示一次,不帶內容.
2. `opt.webName`、`opt.webDescription`、`opt.kpLangExt` 整個無效者視為未給,提示方式三者一致(有無提示只看 `opt.debug`).
3. 合併次序:內建 → `kpLangExt` → `webName`、`webDescription`(同名鍵以後者為準).

- 站點:`server/procLang.mjs` 之匯出函數.
- 測試:`unit-procLang` PL-001～004;`api-optRead` OR-2、OR-3.

## R-SDK-CALLBACK-01 `perm.conn` 之落定只依連線結果

1. `conn(url, { permSuccess, permError })` 之 Promise 只依連線結果落定;兩個回呼仍於落定之前呼叫.
2. 回呼同步拋錯或回傳之 Promise 被拒,皆不改變落定,也不留未處理之拒絕;各以一則固定文字加 `getDiagBriefErr` 輸出至 console(R-CONSOLE-NOVAL-01).
3. `permSuccess` 失敗時不呼叫 `permError`.
4. 判斷回傳值是否為 thenable 用 wsemi `isThenable`,不自寫.

- 站點:`src/perm.mjs` 之 `callBack`(呼叫兩處).
- 盤點:`grep -c "callBack(perm" src/perm.mjs` 得 2.
- 測試:`unit-perm-conn` CN-001～004(回呼 × 連線成敗 × 落定方式).
