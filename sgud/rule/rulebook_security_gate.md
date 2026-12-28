# 規則帳本:檢查函數、啟動設定、唯讀頁、同步端點之先驗、授權對照表、統計之防護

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

## R-OPT-01 影響身分、位址與保留之設定,給了而無效即於建構時拋錯

1. `serverPort`(1～65535)、`mappingBy`(三值)、`logNumKeep`(1～1000000000)給了而無效者,建構時拋 `invalid opt.<鍵>: must be <允許之值>`,不帶輸入值,不靜默改用預設.其餘設定無效時用預設.
2. 三鍵皆先於建立日誌檔與開啟資料庫之前檢查.
3. `undefined`、`null` 為未給;`logNumKeep` 之空字串亦為未給(沿用舊行為),另兩鍵之空字串為給了而無效.
4. `serverPort` 為 0 亦拒:w-serv-hapi 不收 0,收下會改聽另一個埠.
5. 是否為「只採納指定欄位」之模式以 `isarr1(pickKeysOnly)`(陣列且至少一個元素)判斷,不以元素是否有值判斷:後者會使 `['']` 退回整表寫入.

- 站點:`server/WWebPerm.mjs` 之 `rd.strictInt('serverPort'`、`rd.strictEnum('mappingBy'`;`server/srLog.mjs` 之 `rd.strict('logNumKeep'`;`server/procCore.mjs` 之 `isarr1(pickKeysOnly)` 三處.
- 盤點:`grep -rnE "rd\.strict" server` 得 3 列;`grep -c "isarr1(pickKeysOnly)" server/procCore.mjs` 得 3.
- 測試:`unit-wwebperm-init` INIT-003、INIT-004、SITE-OPT-002;`unit-procCore-external` EXT-G12、EXT-G13.

## R-EDITMODE-01 畫面為唯讀者,後端亦拒絕由畫面呼叫之更新函數

1. 一頁為唯讀:該頁之 `showModeEdit*` 與 `modeEdit*` 都不是 `'y'`,且使用者頁之 `modeEditUsers` 不是 `'for:grups'`.`showModeEdit*` 為 `'y'` 者畫面有編輯開關,使用者可自行切成編輯,故不是唯讀.
2. 更新函數於「能送出它之頁全部唯讀」時拒絕:`reject 'saveTableReadOnly'`、零寫入、記 `requireEditable-error`.對應表 `SAVE_PAGES`:`updateTargets` ← 管理對象頁;`updatePemis` ← 權限頁;`updateGrups` ← 群組頁、權限頁;`updateUsers` ← 使用者頁、群組頁.只看該表自己之兩鍵會擋掉由另一頁開啟之對話框之合法存檔.
3. 判準只有 `server/editMode.mjs` 一份;次序在 `requireAdmin` 之後,非系統管理者之回應不因設定而異.
4. `POST /syncAndReplaceTabs` 與離線維運工具不經此判準.
5. 新增可送出更新函數之畫面時,同步 `SAVE_PAGES`.
6. 已知限制:兩頁設定不同(如群組頁可編、使用者頁唯讀)時,後端不另限制可改之欄位.

- 站點:`server/WWebPerm.mjs` 之 `await requireEditable(` 四處;前端四頁之 `showIsEditable`、`isEditable` 與 `$fapi.update*` 六處.
- 盤點:`grep -c "await requireEditable(" server/WWebPerm.mjs` 得 4;`grep -rnE '\$fapi\.update(Targets|Pemis|Grups|Users)\(' src` 得 6 列.
- 測試:`unit-editMode` EM-001～008(兩鍵 × 九值 × 四頁,前端與後端逐格對照;八個設定值之接線);`api-editModeSave`(真後端).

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

- 站點:`server/procStaInfor.mjs`、`server/staLogs/staLogsCore.callWorker.mjs`、`server/staLogs/staLogsCore.shellWorker.mjs`、`server/staLogs/staLogsCore.mjs`.
- 測試:`unit-staInforGuard` STG-001～009.
