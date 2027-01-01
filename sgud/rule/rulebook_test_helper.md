# 規則帳本:測試輔助與夾具

本檔由 `rulebook_test.md` 於 2026-12-26 續拆(只搬移,標題與內容不變),索引見 `rulebook.md`.內文之「本檔」「上節」「下表」等為拆分前之說法.

## 測試輔助之生命週期(2026-10-14, ADR-026)

- **R-E2E-SEED-01 取 base seed 之臨時瀏覽器一律經 `captureBaseSeedOnce`**: `test/tools/e2e-setup.mjs` 之 `captureBaseSeedOnce(key)` 於 try/finally 內 `launchBrowser` → `openApp` → `captureBaseSeed`, finally 必 `close`(openApp 拋錯時不遺留 Chrome; 原 14 處手寫 `const b = await launchBrowser(); const pp = await openApp(b); …; await b.close()` 無 try/finally, 2026-10-14 基準遺留 15 個 Chrome 使 mocha 不結束). 盤點指令: `rg -n "launchBrowser\(\); const pp = await openApp" test` 應零命中、`rg -n "captureBaseSeedOnce\(" test` 應 14 處(7 檔 × 產製端與比對端).
- **R-E2E-SPAWN-01 後端子行程之 stderr 保留尾段, 非預期結束即印出**: `spawnSrv` 保留 stdout／stderr 末 4 KB, 子行程非因 restartBackend／cleanup 而結束且離開碼非 0 時以 `[e2e-setup] child exited unexpectedly (code=…)` 印出尾段(後端啟動即崩潰時, 原只見 readiness 60 s 逾時之 `server not ready`). 盤點: `rg -n "function spawnSrv" -A12 test/tools/e2e-setup.mjs`. 驗證: 以壞設定啟動之實測(見 experience 2026-10-14).

## 測試輔助之規則: 外部列夾具之收尾與還原(2026-10-22 run09; 來源: 主控全套 `af43394` 之 12 敗同一根因〔`<主控根>/dnow/20261021095534/master-final.log`〕)

### R-TEST-EXT-CLEAN-01 外部列夾具只經單一入口 `cleanExternalFixtures` 移除並回驗; 收尾不得以系統管理者寫入、reseed 或各檔自寫 delAll 代之

軸: 夾具建立方式 { 經 `/syncAndReplaceTabs`〔外部列, `from` 非空字串〕, 系統管理者寫入 RPC〔後台列, `from` 為 `''`〕, `restartBackend` 之 `seedExtra` 旁路〔後台歷史列〕 } × 收尾手段 { 同步路徑重送、測試框架直接重置〔`purgeExternalRows`〕、系統管理者寫入 `updateXxx`、`restartBackend({ reseed:true })`、各檔自寫 `woItems[kt].delAll({ from })` } × 執行方式 { 逐檔隔離〔每檔重種 ./db〕, 單一 mocha 行程〔`npm test`, 後端與 ./db 共用〕 }。

- **根因(證據)**: 全套 `af43394`〔3199 過、12 敗〕: `e2e-init` E2E-006 經 `/syncAndReplaceTabs` 灌入 `id-mk-dup`(`from=appE2eInit006`), 收尾 `restartBackend('./settings.json', { reseed:true })` 在單一 mocha 行程內刪不掉 `./db`〔api 檔經 `getWoItems()` 使**本行程**持有 lmdb 映射, `wipeDbVerified(strict:false)` 退化為 upsert, 只補種子列、不移除多餘列〕, 於是退而以**系統管理者寫入** `updateUsers` 移除 → 回 `saveExternalRowChanged`(run07 起後台不得刪外部列, 產品正常運作)。`id-mk-dup` 殘留使其後 `e2e-ref-cascade`／`e2e-rela-user-grup`／`e2e-targets`／`e2e-users` 之 `captureBaseSeedOnce('users')` 擷取到 5 筆而失敗〔守門正常運作〕。**問題在測試收尾, 不在產品, 也不在前置檢查。**
- **規則**:
  1. **外部列(`from` 非空字串)夾具之移除只有兩條合規路徑**: ①**同步路徑**——同一 `from` 重送不含該列之批次(只在分區仍保留 ≥1 列時可用; 外部同步端點拒空 rows〔`isearr` 閘, ADR-008〕, 清空整個分區走不通); ②**測試框架之直接重置**——經單一入口 `cleanExternalFixtures`(`test/tools/api-setup.mjs`; 底層 `purgeExternalRows`, 直接刪庫內該 `from` 之列, 不經產品寫入入口, **產品 Lv1 守門與前置檢查皆不放寬**; 對照案 `api-cleanExternal` CE-003: 系統管理者寫入仍回 `saveExternalRowChanged`)。
  2. **禁止**: ①以系統管理者寫入(`updateUsers`／`updateGrups`／`updatePemis`／`updateTargets`)移除外部列; ②倚賴 `restartBackend({ reseed:true })` 移除夾具(逐檔隔離才會真重種; 單一行程只 upsert 種子列, 不移除多餘列, 見 `e2e-setup.mjs` `restartBackend` 註解); ③各檔自寫 `woItems[kt].delAll({ from })`; ④為過關放寬 `assertPristineSeed`／`captureBaseSeedOnce` 前置檢查或產品之外部列保護。
  3. **每個建立外部列夾具之測試檔須在收尾呼叫 `cleanExternalFixtures`**(或其同系底層 `restoreTables`／`purgeExternalRows`／`createIsolation`)並**回驗**: 函式內建①經資料通道 `select` 偵測〔無待清者不 import `g_mOrm`, 不使本行程新增 lmdb 映射〕②移除③再 `select` 確認無殘留; 整檔只動外部夾具者加 `pristine:true`(各表主鍵集合＝種子, 後台多餘列即拋錯)。只清自己專屬之 `from`(`froms`), 不動他人分區; 收尾快照本身含外部列者以 `keepIds` 保留。
  4. **夾具各用專屬 `from`(檔名可辨)**: `assertPristineSeed` 訊息於多出之外部列主鍵後註記 `(from=…)`(如 `id-mk-dup(from=appE2eInit006)`), 前置檢查失敗時即可指向遺留之檔。
  5. 後台列夾具(`from` 為 `''`, 系統管理者寫入 RPC 或 `seedExtra` 旁路建立)之收尾不在本規則: 仍走 `restoreTables`／`restoreDbOnce`／`editTableRows`(系統管理者寫入可刪後台列; `restoreTables` 內已先 `purgeExternalRows`)。
- **站點全集(2026-10-22 run09 盤點; `unit-e2e-lifecycle` LC-004 以靜態掃描釘住建立外部列夾具之檔〔2026-10-23 perm-run01 起 16 檔; 原 14 檔〕, 新增者須同步更新該清單與本表)**:

| 檔 | 外部列夾具之 `from` | 收尾 | 判定 |
|---|---|---|---|
| `e2e-init`(E2E-006) | `appE2eInit006` | `restartBackend(reseed)` 後 `cleanExternalFixtures({ kts:['users'], froms:[FROM_006], pristine:true })` | **本輪修正**(原: 系統管理者寫入 `updateUsers` 移除 → `saveExternalRowChanged`) |
| `api-authMerge` | `appTest-chm`／`appTest-chm2` | `cleanExternalFixtures({ froms })` | 本輪改走單一入口(原自寫 `delAll({ from })`) |
| `api-getPermUserInfor` | `appTest-oi`／`appTest-ap` | 同上 | 同上 |
| `api-tokenSafety` | `apiTokenSafety`／`apiTokenSafety-blocked` | 同上 | 同上 |
| `api-syncAndReplaceTabs` | `appTest-1`～`appTest-27b` | 同上 | 同上 |
| `api-mapKey` | `appMk-*` | `cleanExternalFixtures({ kts:['users'], froms })`; 旁路後台歷史列〔`from ''`〕仍以 id `delAll` | 同上(後台列刪除屬規則 5, 不動) |
| `api-mapKeyId`(perm-run04) | `appMi-*` | `cleanExternalFixtures({ kts:['users'], froms })`＋`restoreTables(BASE)`(`afterEach` 與 `after`; 後台夾具列隨 users 整表還原移除) | 同上 |
| `api-callerMatrix`(perm-run01 第三輪) | `appMatrix` | 每格同步後即 `cleanExternalFixtures({ kts:['grups'], froms:[F_SYNC] })`; `after` 再清一次並 `restoreBase` | 同上(新增; LC-004 清單已登記) |
| `api-keyProp` | `appKeyProp` | `restoreTables`(內含 `purgeExternalRows`) | 原已合規, 未動 |
| `api-externalRows` | `appExt`／`appKeep`／`appRenum` 等 | `restoreTables`＋`purgeExternalRows` | 原已合規, 未動 |
| `api-updateTabs` | `appTest-uk4`／`appTest-uk5` 等 | `restoreBaseSeed` → `purgeExternalRows` | 原已合規, 未動 |
| `api-refCascade` | `appRC`／`appRC-d`／`appRC1` 等 | `restoreAll` → `purgeExternalRows()`, 之後才 `restartBackend(reseed)` | 原已合規, 未動 |
| `e2e-array-form` | `appArrForm` | `restoreTables`; 旁路歷史同名列〔後台列〕段 `reseed` 後殘留則 `restoreTables` | 原已合規, 未動(本輪未擴大跑此檔: 未改其呼叫之任一函式之行為) |
| `e2e-external-rows`／`e2e-ref-cascade` | `appExtU`／`appExtG`／`appExtWarn`／`appExtLate`／`appRefCascade` | `createIsolation().restore()` → `restoreTables` | 原已合規, 未動 |
| `api-cleanExternal`(新) | `appCe-1`／`appCe-2` | 本入口之行為契約 CE-001～007 | 新增 |
| `api-baseline`(perm-run01 新) | `appAbSync` | `purgeExternalRows`(`froms:[F_SYNC]`; 全表以 `keepIds` 保留種子列)後依「targets → pemis → grups → users」以系統管理者寫入還原四表(同 `api-refCascade` 之 `restoreAll`; 不用 `restoreTables`——其次序 users→grups→pemis 在群組改名連帶之後會使 grups 改回原名被 `renameCascadeNameInUse` 拒收) | 新增(2026-10-23) |
| `e2e-concurrent-edit`(perm-run01 新) | `appCeX` | `createIsolation`(含本檔對 targets 表之擷取／還原: 共用快照只含 users／grups／pemis, 見 R-E2E-ISO-01) | 新增(2026-10-23) |

  自起後端而資料庫為本檔專屬者(不 import `api-setup`, 以 `be.stop()` 刪除整個資料夾)不在上表, 登記於 `unit-e2e-lifecycle` 之 `ISOLATED_OWN_DB`: `api-accessRoute`、`api-editModeSave`、`api-adminRecheck`、`api-appIdentity`、`api-injectReturn`(後三者 2027-01-01 增).
  其餘 `reseed` 站點: `api-verifyConn-auth` after(還原 admin `isActive`, 不建立多餘列, upsert 足夠)——不涉外部列。
- **盤點指令(可重跑; 期望為 2026-10-22 run09 實測)**:
  ```
  # 1) 各檔自寫 delAll({ from … }) 收尾. 期望: 0 命中(唯一入口在 test/tools/api-setup.mjs)
  rg -n "\.delAll\(\s*\{\s*from\b" test/api-*.test.mjs test/e2e-*.test.mjs
  # 2) 單一入口之使用點. 期望: api-authMerge 1／api-getPermUserInfor 2／api-mapKey 1／api-syncAndReplaceTabs 1／api-tokenSafety 1／e2e-init 1／api-cleanExternal 13(含註解)／unit-e2e-lifecycle 2／tools/api-setup.mjs 5(定義與註解)
  rg -c "cleanExternalFixtures\(" test
  # 3) e2e-init 不得以系統管理者寫入收尾. 期望: 0 命中
  rg -n "updateUsers" test/e2e-init.test.mjs
  # 4) reseed 站點(收尾不得倚賴其移除多餘列). 期望(含註解): api-mapKey 1／api-verifyConn-auth 1／api-refCascade 1／e2e-array-form 1／e2e-init 2／api-cleanExternal 1(註解)
  rg -c "reseed: ?true" test/*.test.mjs
  ```
- **測試**: `api-cleanExternal`(CE-001～007, 真後端: 限定分區、不限分區＋pristine、**系統管理者寫入仍刪不掉外部列〔不放寬產品〕**、`keepIds`、pristine 回驗不放寬且訊息含 `from`、`froms` 含 `''` 即拋錯、無外部列回 0)、`unit-e2e-lifecycle`(LC-004／004b 站點不變式與判定器自測、LC-005 e2e-init E2E-006 收尾形狀、BS-002b `(from=…)` 註記)。**修前紅**: 全套順序之單一 mocha 行程重現(見 run09 報告); 靜態不變式對 `af43394` 之檔亦會紅(LC-004: 5 檔自寫 `delAll({ from })`; LC-005: e2e-init 無 `cleanExternalFixtures`)。
- **驗證紀錄(2026-10-22 run09; 同一 mocha 行程、依全套相對順序)**: `api-*`(14 檔)→ `e2e-external-rows` → `e2e-init` → `e2e-ref-cascade` → `e2e-rela-user-grup` → `e2e-targets` → `e2e-users` → `unit-*`(50 檔): **修後 3105 passing／1 pending／0 failing(51 分 57 秒, 離開碼 0)**; 修前同順序(不含 unit、api 為 13 檔)**295 passing／12 failing**(失敗項與主控全套逐項相同: E2E-006×2、ref-cascade before／after all×4、rela-user-grup before all×2、targets run06 段 before／after all×2、users before all×2)。既有標準圖 0 張改變(`git status test/pics` 無輸出), `./testPending/` 無新增。未跑之 e2e 檔(array-form／grups／layout／pemis／rela-grup-pemi／rela-pemi-rule／stainfor)由主控收尾輪全套涵蓋。偶發註記: 修後第 2 輪曾有 `api-refCascade` API-RC-044 一案「srLog 30 秒內讀到 0 行」(同碼首輪與第 3 輪皆通過), 見 `sgud/exp/experience.md` run09 末條。

## 單一行程全跑之 DB 收尾對稱、授權資料共用解碼、欄位值純量(2026-10-20 run01, ADR-030; 來源: 主控第 89、92 項建議書 `建議w-web-perm修正.md`)

### R-E2E-ISO-01 e2e 檔須在檔尾還原自己改過的表, 擷取 base seed 須守門(第 89 項)

軸: 前檔最後一案是否遺留改動 × 後檔是否擷取同一張表為 base seed × 執行方式(單一 mocha 行程〔`npm test`〕/ 逐檔隔離 runner〔每檔重種 ./db〕).

- **規則**: ①每個以 `resetDb(browser, '<key>', BASE_SEED)` 在每案前還原 DB 的 e2e 檔, 其**每個語系 describe 之 `after`** 以獨立一行無條件之 `await restoreDbOnce('<key>', BASE_SEED)`(`test/tools/e2e-setup.mjs`)把該表還原為檔首擷取之 base seed(擷取 ↔ 還原對稱); ②`captureBaseSeedOnce(key)` 擷取後以 `assertPristineSeed(key, seed)`(`test/tools/baseSeed.mjs`)守門: **主鍵集合**須等於種子(取自各表 schema 之 `funTest`: users 4／grups 4／pemis 4／targets 22), 前檔遺留於檔案起點即以可讀訊息失敗(實得／應為筆數、多出與缺少之主鍵、各列名稱). 守門只比主鍵集合, 不比欄位內容(同主鍵之內容遺留由①防止, 見下「限制」). **注意**: 若前檔遺留的是「同主鍵、內容已變」, 守門不會擋, 後檔擷取後其檔尾還原會把該遺留當成 base seed 固化並延續到後續各檔(外審 minimax R2#4); 這類遺留的防線只有各檔自己的檔尾還原.
- **根因(證據)**: 單一 mocha 行程內各 e2e 檔共用同一後端與 `./db`; `e2e-rela-user-grup` 最後一案 E2E-010 以 `updateUsers` 加入同名使用者 `id-for-mary-dup`(`mary.dup@example.com`), 其還原只靠「下一案前的 `resetDb`」, 該檔最後一案之後無人還原; 下一個動 users 表的檔 `e2e-users` 於 `before` 以 `captureBaseSeedOnce('users')` 擷取到 5 筆, 把遺留凍結成 `BASE_SEED`(之後每案前 `resetDb` 都還原成 5 筆)——截圖多一列(diff 2911～15310 px)、「DB 仍為 4 筆 base seed」(實得 5)、結果 modal 筆數不符, 共 24 案. **逐檔隔離 runner 每檔重種 DB, 故看不到**. 證據鏈(`tmp/run89/`): ①`api-*` 全部＋`e2e-users` 同一行程 99/99 全綠(api 檔與 mocha 行程持有 lmdb 映射皆無罪); ②**最小重現**(無任何 api 檔、mocha 行程未開 lmdb): `npx mocha --no-parallel test/e2e-rela-user-grup.test.mjs test/e2e-users.test.mjs --grep "E2E-010-same-name-users|E2E-001-list-view"` 修前 2 過 2 敗, 敗者為 `users-eng-E2E-001-list-view` diff=15183px、`users-cht-E2E-001-list-view` diff=15310px(與基準全跑日誌同值), 跑後 `./db` users 5 筆含 `id-for-mary-dup`; ③修後同指令 4／4 過, 起點／下一檔起點／全部結束後之各表內容摘要相同.
- **「lmdb 映射」非主因**: 基準日誌 89 行之 `seedDb 無法刪除 ./db（仍有行程持有 lmdb 映射）EPERM` 警告為 `api-verifyConn-auth` after-hook 之 `reseed`(`strict:false`)路徑: mocha 行程因 `getWoItems()` 持有 lmdb 映射, Windows 刪不掉 `./db`, 改在既有 DB 上 upsert; 該段之後 api 各檔皆已自行還原(api 全部跑完後 users 表 4 筆), 且 ①顯示僅 api 前綴不致使 `e2e-users` 失敗, ②無 api 檔之最小重現仍失敗. 此警告為預期(同行程內無法解除自己的映射), **不是**本項之因; 若將來真需 hermetic reseed, 須把 `getWoItems` 改為不在 mocha 行程開 lmdb(如經資料通道 `select` 讀), 屬另案.
- **不以「改成每檔獨立行程」掩蓋**: `npm test` 字串固定不得改(全域 §16.5); 修法在 harness(檔尾還原＋擷取守門), 單一行程全跑可綠(見 ADR-030 與修正報告之全套結果).
- **限制**: ①還原走業務寫入 API(`$fapi.update<Key>(seed)` 整表 diff), `order` 會重編(全新種子為 0 起算, 任何 UI `updateXxx` 後為 1 起算)、稽核時間由伺服器重給——「還原」指業務欄位相同, 不是全欄位位元相同; 既有 e2e 皆如此, 斷言與標準圖不涉及這些欄位. ②`restoreDbOnce` 只還原該檔 `key` 那一張表; 檔內案例若改了他表須另行還原(目前 7 檔皆只改自己的表, 見站點全集). ③守門不比欄位內容.
- 站點全集(2026-10-20 `rg -l "resetDb\(browser" test`): `e2e-grups`(grups)、`e2e-pemis`(pemis)、`e2e-targets`(targets)、`e2e-users`(users)、`e2e-rela-grup-pemi`(grups)、`e2e-rela-pemi-rule`(pemis)、`e2e-rela-user-grup`(users)共 7 檔**皆已套**; 不改資料之 e2e(`e2e-init`、`e2e-layout`、`e2e-stainfor`)刻意不套(只換設定並於 finally 還原). `e2e-array-form`(不用 `resetDb`, 夾具為 `from='appArrForm'` 分區; **不受 LC-002 靜態不變式守護**——該不變式以 `resetDb(browser,…)` 為觸發, 將來新增同型〔不用 resetDb 卻改共用表〕之 e2e 檔須擴充不變式或自行對稱收尾; 外審 minimax#5、R2#6 接受之風險): `before` 以資料通道讀 users／grups／pemis 現況(依 `order` 排序並檢查 `r.ok`、非空: `select` 依主鍵排序而 `updateXxx` 以陣列位置重給 `order`, 不排序直接送回會使 users 列序反轉; select 失敗不得當成空表而送出整表清空), `after` 以 `updateXxx` 原樣寫回(`restoreTables`; 擷取 ↔ 還原對稱, 不留夾具列、不改 base 列原文).
- 盤點指令: `rg -c "restoreDbOnce\(" test/e2e-*.test.mjs`(7 檔各 1)、`rg -l "resetDb\(browser" test`; 可執行版 `unit-e2e-lifecycle` LC-001(盤點 7 檔)／LC-002(以括號配對解出每個語系 describe 與其 after 本體, 要求頂層獨立一行無條件之 `await restoreDbOnce(同一表, BASE_SEED)`; 條件包覆、單行 if、缺 after、不同表鍵、移到 describe 外皆不合格)／LC-002b(判定器自測)／LC-003(守門在 `captureBaseSeedOnce`)／BS-001～004(`assertPristineSeed` 契約, 含同筆數換一列).
- **LC-002 判定器之能力邊界(sol 第三輪#3, 讀碼屬實, 本輪未改)**: 判定器為「括號配對＋逐行正規式」, 非 AST. 能擋: 區塊 `if (…) {…}`、單行 `if`、缺 after、不同表鍵、移到 describe 外(LC-002b 自測). **擋不住**刻意構造者: ①`if (false)` 單獨成行、下一行才是 `await restoreDbOnce(…)`; ②把整個 `after(…)` 註冊包在 `if(false){…}` 內(語系 describe 本體內即不頂層); ③after 區塊放在未使用的模板字串內. 反向誤判: 原始碼含合法的 `/{/` 之類正規式字面值時括號配對失準, 會誤拒. 現有七檔皆不含上述形狀, LC-001／LC-002 目前正確; 要完整兌現須改為 AST 判定(**待裁示/另案**, 屬防誤用而非現況缺陷).
- 測試: `unit-e2e-lifecycle`; 全域驗證為 `npm test` 單一行程全綠(連跑兩次, 見修正報告).

### R-AUTH-DECODE-01 授權資料(cgrups／cpemis／crules)之解碼只有一個擁有者, 伺服端與五個編輯元件共用(第 92 項①, 站點 35)

軸: 資料形式(物件形式 `{ "名稱": 值 }` ／ 陣列形式 `[{ "name": "名稱", … }]`, 外部應用可直接寫入後者) × 資料種類(`cgrups`／`cpemis` 帶 mode ／ `crules` 不帶) × 讀取者(伺服端 `getUserRules` ／ 五個編輯元件) × 後果(顯示 ／ 存檔).

- **規則**: 授權資料之解碼唯一擁有者為 `src/js/cvKpToArr.mjs`(自 `getUserRules` 抽出, 語意逐行不變); 編輯元件以 `src/js/cvKpToObj.mjs` 統一為「以名稱為鍵之物件」後再依名稱查值(`getOwn`／`getRuleEnable`), 使**編輯器顯示啟用 ⇔ 該元素被伺服端採納(納入合併)**(等式指元素層級, 不是最終權限樹: 群組存在但其權限全停用時, 最終授權仍為空而編輯器仍顯示該群組啟用); **存檔輸出形式維持物件形式**(三個直接編輯器 `VeCgrups`／`VeCpemis`／`VeCrules` 一律寫 `{ 名稱: … }`; 兩個關聯對話框 `VeGrupBlngUsers`／`VePemiBlngGrups` 僅於「解碼後內容與欲寫出者不同」時改寫庫內字串, 內容相同則原字串〔含原陣列形式〕不動——契約是「授權不變」, 不保證轉成物件形式). `cvKpToObj(kp, { hasMode })`:
  - **陣列形式**: `hasMode: false`(`crules`): 鍵依 JS 屬性鍵轉型取得, 與伺服端 `kpRule[vv.name] = vv.isActive` 同(`name: 5`→`'5'`、`true`→`'true'`、`['T1']`→`'T1'`、非物件元素之索引→`'0'`), 同名後者覆蓋. `hasMode: true`(`cgrups`／`cpemis`): 伺服端 `arrFinder` 以 `===` 比對名稱, 非字串名稱與非物件元素不授權而略過; `isActive:'y'` 而 mode 缺漏或不合法(非 `OR`／`AND`)者伺服端不納入合併(**不授權**), 解碼改為 `isActive:'n'`(否則編輯器顯示啟用、存檔補預設 OR 而把「不授權」變成「授權」——外審 minimax#1); 同名重複以「有效啟用元素」(`y` 且 mode 合法)為準: 模式一致合為一個啟用項(與伺服端逐項合併等價), 無有效啟用元素為 `n`, **AND 與 OR 並存(物件形式無法無損表示)時保留 AND 支、捨 OR 支**——sol#4 夾具實測取末項與停用皆增權; 保留 AND 支則不增(只有一個 AND 群組/權限時: 捨去 OR 支使 OR 聯集變小, `objAND` 對不在 AND 支內之鍵不改動、對 AND 支獨有之鍵設 `n`, 結果不會變大——PR-001／PR-003 窮舉驗證; 理由不是「OR 聯集單調」一句話能涵蓋, 外審 minimax R2#3 指出, 兩支同屬一個群組/權限、內容相同是關鍵; ≥2 個 AND 者屬下述既有順序依賴).
  - **物件形式**: 值內 `name` 去掉(外層鍵為名, R-AUTH-PATH-01; 否則關聯對話框的 `grups.push({ name: k, ...v })`／`kpGrupNew[g.name]` 讓存檔把授權改指值內 name——外審 sol#5, HEAD 既有), `hasMode` 時另把 `y` 而 mode 不合法者改 `n`(物件形式之缺 mode 啟用顯示在 HEAD 即存在, 本輪一併收緊); 無需修改者仍回同一參考.
- **限制(run01 當時之已知限制; 2026-10-20 run02 已取代: ①由 R-AUTH-ORDER-01 保序解決、②由 R-AUTH-LOSSY-01 fail-closed 解決、③由 R-SYNC-NAME-01 入口拒收解決、④不變)**: ①**AND 合併依群組順序**(既有: `mergeRules` 的 `objAND` 對不含於後者之鍵不動、對後者獨有之鍵設 `n`, 結果因群組順序而異), 編輯器存檔依對話框(群組表)順序重寫鍵, 故兩個以上 AND 群組且規則集不同時, **任何**編輯器存檔(物件形式亦然)都可能改變授權, **方向可為增權也可為減權(換標的)**, 群組層(`cgrups`)與權限層(`cpemis`, 同一個 `mergeRules`)皆然——非本輪引入, `PR-001`／`PR-003` 窮舉略過此類組合(計數於斷言), `PR-004` 把「可增權」的方向固定成可重跑證據(外審 minimax R2#1、#2); ②同名 AND／OR 並存者見上——**僅在整組只有這一個 AND 名稱時**授權只會變小; 若同時另有 ≥1 個其他 AND 名稱(sol 第三輪#2), 捨去 OR 支會使 AND 合併之初值由 OR 聯集改為首個 AND 支, **不換序亦可能增權**(`PR-005` 固定: T1 由 n 變 y), `PR-001`／`PR-003` 窮舉略過此類組合; ③**空字串名稱**(sol 第三輪#1): 編輯器路徑 `updateTabItems` 之 `ckKey(rows,'name')` 以 `isestr` 拒收空名稱(`saveRowFieldInvalid`), 但外部同步 `syncAndReplaceTabs`(`WWebPerm.mjs:651` 前之 `validateRows`)只要求主鍵 `id` 非空, 不檢查 `name`, 故群組/權限可帶 `name:''` 入庫, 伺服端 `arrFinder` 以 `===` 比對而採納之; `cvKpToObj`(`isestr(r.name)`)與直接編輯器 `doSave`(`isestr(name)` 略過)皆視空名稱為無效, 故編輯器存檔會移除該授權(陣列/物件形式皆然, 既有行為, 方向可為增權=解除 AND 限制, 亦可為減權)——建議於同步入口對 grups／pemis 之 `name`、targets 之 `id` 要求非空(**待裁示, 本輪未改**); ④`cgrups`／`cpemis` 的 `mode` 預設值: 編輯器對缺 mode 的停用列顯示 OR(存檔寫 `{mode:'OR', isActive:'n'}`, 授權不變).
- 〔run02: 清單頁 5 處已全數套用, 見 R-AUTH-LIST-01; 下列為 run01 當時之盤點〕站點全集(2026-10-20 `rg -n "JSON5\.parse\(" src`, `unit-cvKpToObj` SITE-AD-001 逐檔計數): 五元件共 9 處**皆已套**〔run02 起現況為 11 處: `VeGrupBlngUsers` 與 `VePemiBlngGrups` 各 4——另含 `doSave` 有損檢查用之 `kpRaw` 一處, 見 `unit-cvKpToObj` SITE-AD-001 之 `SITES` 表〕(`VeCgrups` 1／`VeCpemis` 1／`VeCrules` 1／`VeGrupBlngUsers` 3／`VePemiBlngGrups` 3; 帶 mode 者傳 `{ hasMode: true }`); **未套(待裁示, 僅唯讀顯示、不寫回, 站點 37; `SITE-AD-001` 之 `SITES` 表把這三檔記為 `wrapped: 0` 只是「現況盤點」, 非既定事實——修正站點 37 時同步改該表)**: 清單頁 `LayoutContentGrups`(2)／`LayoutContentPemis`(2)／`LayoutContentUsers`(1)——外審實測較「顯示為空」更差: `LayoutContentUsers.getCgrupsText` 對陣列形式把**陣列索引當群組名**(「1 個群組(0)」); `LayoutContentPemis` 之 crules 計數直接比較值是否為 `'y'`, 套 `cvKpToObj` 後值為 `{isActive:'y'}` 仍計 0, 須同時改用 `getRuleEnable`(物件值形式 `{T1:{isActive:'y'}}` 於 HEAD 即誤顯示); 與五元件同源但超出第 92 項「五元件」範圍, 且須跑清單頁 e2e; 另 `mShare.mjs` 之 `cvStrToArr`(伺服端解碼入口)為預期保留.
- 盤點指令: `rg -n "JSON5\.parse\(" src`; 可執行版 `unit-cvKpToObj`(CO-001～009 函數契約; DF-001～006 與伺服端 `getUserRules` 差分; **PR-001 窮舉 4369 組 cgrups 陣列形式〔2 群組 × mode{OR,AND,缺,or} × isActive{y,n}, 長度 ≤ 3〕: 存檔後授權相等, 同名 AND／OR 並存者不增, ≥2 個 AND 群組者略過; PR-002 窮舉 259 組 crules; PR-003 權限層〔cpemis〕同型窮舉 4369 組; PR-004 固定「≥2 個 AND 群組存檔可增權」之既有限制方向**; SITE-AD-001 全站 `JSON5.parse(` 分類〔新增讀取點即紅〕、SITE-AD-002 `mShare` 不再內嵌解碼)、`unit-eachOwn` SITE-OI-001(解碼走訪仍 `eachOwn`).
- 測試: `unit-cvKpToObj`; `e2e-array-form`(AF-000 對照組＋AF-001～006: 真後端、真瀏覽器、真對話框; 夾具含缺 mode 之啟用元素〔M2／P2: 須顯示停用、存檔後授權不變且不得補成啟用〕與物件形式值內 name 指向 M2 之使用者〔AF-006〕; **語意斷言為主、不產標準圖**, 產圖須另行取得授權).

### R-FIELD-SCALAR-01 schema 欄位值須為純量, 非純量於破壞步驟之前整批拒絕(第 92 項②, 站點 36)

軸: 寫入路徑(後台整表寫入 `updateTabItems` ／ 外部同步 `syncAndReplaceTabs`) × 欄位值型別(字串／數字／布林／null／undefined ／ 物件／陣列／巢狀／函數／symbol／bigint).

- **盤點(schema 有無合法物件型欄位)**: `src/schema/tables/{users,grups,pemis,targets}.mjs` 之**有效**欄位(註解掉的 `isActive` 不計)型別只有 `STRING`(users 10／grups 7／pemis 7／targets 6)、`INTEGER`(各 1)、`TEXT`(users 2／grups 2／pemis 2／targets 1); `cgrups`／`cpemis`／`crules` 為 `TEXT` 存 **JSON 字串**; **無合法物件型欄位**.
- **規則**: `server/validateRows.mjs` 之 `validateRowsBeforeWrite` 對待寫入之列的每個欄位值要求純量(字串、數字、布林、null、undefined); 非純量回 `{ reason: 'fieldNotScalar', k, field }`. 兩條寫入路徑在第一個破壞步驟(`del`／`delAll`)之前呼叫它: 後台 → `saveRowFieldInvalid`、外部同步 → `invalidRows`(srLog 記 `reason:'fieldNotScalar'` 與欄名). `rowsIdOnly`(未寫入之既有列)不驗. 修前 `{ description: { value: '<標記>' } }` 避過預檢(預檢只看 `isestr(vv)`), 寫入時由 w-serv-orm 靜默改寫(非拒絕). **數字不限有限**: `NaN`／`±Infinity` 視為純量放行(型別為 INTEGER 的欄位由 ORM 處置; 與主鍵檢查把非有限數字視為「未給」是不同層的取捨, 外審 minimax#7 已知).
- 站點全集(2026-10-20 `rg -n "\.(insert|save|del|delAll|mix)\(|\bprocOrm\(" server`): 寫入呼叫共 2 處檔案——`server/procCore.mjs`(`del`／`insert`／`save`, 之前 :199 驗證)、`server/WWebPerm.mjs`(`delAll`／`insert`, 之前 :651 驗證); `server/dataChannel.mjs` 之 `procOrm` 為泛用轉呼叫且只放行 `select`(ADR-026), 非寫入站點. 可執行版: `unit-validateRows` SITE-NS-001(掃描器放寬為任意 `.insert(`／`.save(`／`.del(`／`.delAll(`／`.mix(`／`procOrm(` 呼叫並比對首個驗證與首個寫入之行序; 限制: 只比各檔首個呼叫, 不證明每條控制流程先驗後寫)／SITE-NS-001b(掃描器自測).
- 測試: `unit-validateRows`(VR-NS-001～005、SITE-NS-001／001b; VR-007／VR-OI-003 依新行為調整)、`unit-procCore-writeValidate`(WV-NS-001～003, 003 含庫內舊非純量列未變更不阻擋他列、變更後則拒絕)、`api-updateTabs`(API-updateTabs-NS-001～003, 四表 × 五種非純量〔含 `{value:'<script>…'}`〕經真後端)、`api-syncAndReplaceTabs`(API-sync-018／019, 三表; 先建立舊列, 拒收後該 from 分區與其他 from 之全部列逐位元不變).

## 測試讀後端 srLog: 以檔案位置定位, 不比對跨行程時鐘(2026-10-22 run10; 來源: 主控全套 `af43394` 之 API-RC-044 偶發失敗〔`<主控根>/dnow/20261021095534/master-final2.log`〕, run09 同案偶發)

### R-SRLOG-MARK-01 測試讀「某動作之後後端新增的 srLog 行」一律經 `markSrLog()`＋`readSrLogSince(mark)`; 不得以測試行程的 `Date.now()` 與 log 行的 `time` 比大小

軸: 比較的兩個時鐘 { 同一行程〔`Date.now() - t`〕, 跨行程〔測試行程 `Date.now()` vs 後端 pino 蓋的 `time`〕 } × 動作到記 log 的間隔 { 數十 ms 以上, 約 1～3 ms〔拒絕路徑: 前置檢查即拒、不寫庫〕 } × 配對 { 每個測試行程 × 後端行程組合各有固定時鐘偏差 }。

- **根因(證據)**: `readSrLogSince(t0)` 取 `o.time >= t0`, `t0` 是**測試行程**的 `Date.now()`、`o.time` 是**後端行程**的 `Date.now()`(pino 蓋印)。兩個 node 行程的 `Date.now()` 在本機實測彼此有 1～2 ms 的偏差(同一配對內短時間穩定、隨配對而異; 成因推測為各行程獨立校準高解析計時器與系統時間, **未查 V8 原始碼證實**, 但偏差本身已由 probe-clock／repro-clock 實測)。請求到記 log 僅隔約 1～2 ms 時, 偏差使目標行 `time < t0` 而被濾掉; 其後後端閒置, 不再有新行, `waitLines` 等滿 30 秒, 回報「30000 ms 內 srLog 未見預期之行(讀到 0 行)」。**不是**寫入延遲、**不是**檔案 mtime 落後、**不是**讀錯檔:
  1. 失敗當下該行確實在檔內: `logs/2026-10-22T14.log` 有 `14:57:41.641 syncAndReplaceTabs-error / renameCascadeNameInUse`(pid 6104, 前一行 `updateUsers-success` 在 .639, 兩行僅隔 2 ms), 且全部歷史 log 中「某 pid 於 renameCascade* 錯誤行後空窗 ≥ 25 秒」只有兩次: 13:04:35(run09 的偶發失敗)與 14:57:41(本次), 皆為 API-RC-044 第一個子案(NameInUse; 該案 `t0` 取在請求前一刻、後端前置檢查即拒, 間隔最短)。檢視指令: `node tmp/run10/scan-stall.mjs 25 1`。
  2. 排除寫入延遲: 旁觀者行程(`tmp/run10/observer.mjs`, 50 ms 輪詢)對 31611 行後端 log 量「pino time → 檔案可讀」最大 77 ms。
  3. 排除 mtime 落後: 他行程持有握把追加寫入時 `statSync().mtimeMs` 隨每次寫入即時更新(`tmp/run10/probe-mtime.mjs`, 落後約 −1 ms)。
  4. 時鐘偏差實測: `tmp/run10/probe-clock.mjs`——10 個子行程中 6 個出現「伺服端時間戳早於請求前所取的 t0」, 取樣 6384 次中 1907 次(29.87%)因果倒置, 最大 −2 ms。
  5. 真後端對照重現(`tmp/run10/repro-clock.mjs`, `tmp/run10/repro-clock.results.txt`): 9 組(測試行程, 後端行程)配對共 2600 次請求, 新式標記全部讀到(2600/2600); 舊式漏讀 451 次(17.3%), 集中在 2 組配對(236/300 與 215/300), 其餘 7 組 0 漏讀; 漏讀數恰等於負 margin 數。偏差為負且大於請求到記 log 的間隔時才失敗, 故自然失敗率低(已知僅 2 次, 一次在 run09 的 3 輪中、一次在主控 final2 全套; 本輪修前單檔 0/10、`api-*` 同行程 0/3 皆未重現)。
  6. **可控故障注入(修前紅/修後綠)**: 令測試行程 `Date.now()` 提前 10 ms(`mocha --require skew-preload.cjs`, `SKEW_MS=10`; 後端為另一行程不受影響)——修前讀法(git `af43394` 之 `api-refCascade`＋`api-setup`)7 敗/40, 含 API-RC-044, 錯誤訊息與主控全套的逐字相同(「NameInUse reason: 30000 ms 內 srLog 未見預期之行(讀到 0 行)」); 修後 `api-refCascade` 3 輪 0 敗(各 40 過); 真後端對照腳本 `SKEW_MS=10`／`3` 下舊式 0/200、新式 200/200。**日後改動 `readSrLogSince`／`markSrLog`／`waitLines` 者, 驗證須含此注入(任一偏差量, 後端時鐘不得影響讀取結果)。**
  證據腳本(`scan-stall.mjs`／`scan-logs.mjs`／`show-window.mjs`／`observer.mjs`／`probe-mtime.mjs`／`probe-clock.mjs`／`repro-clock.mjs`／`skew-preload.cjs`／`loop.mjs`)與原始輸出隨報告存於 `<主控根>/dnow/20261021095534/agent-out/run10-evidence/`(`./tmp/` 為暫存區會清除; 重跑須複製回本 repo 的 `./tmp/run10/`, 其中 `repro-clock.mjs` 以 `../../test/tools/api-setup.mjs` 相對路徑引用)。
- **規則**:
  1. 動作**之前**呼叫 `await markSrLog()`(`test/tools/api-setup.mjs`)取標記: 送一個不在白名單的 `keyTable` 哨兵請求(後端只記一行 `api/syncAndReplaceTabs-error` / `invalidKeyTable` 後拒絕, 不動資料)並等它落檔, 標記＝此刻各 log 檔位元組數。同一後端行程的 srLog 依呼叫序落檔, 見哨兵即其前各行已落檔, 故前一步驟仍在 pino 管線中的行不會落到標記之後。
  2. `readSrLogSince(mark)`(核心 `test/tools/srLogMark.mjs`)只讀標記之後新增的**完整行**(以位元組定位; 尾端殘行不計、不可解析之行略過; 標記之後才建立的新檔〔跨小時〕自頭讀; 只看最新 3 個 log 檔); **不看行內任何時間欄位**。傳入時間戳等非標記值拋 `TypeError`(fail-closed: 殘留的舊式呼叫立即失敗而非靜默退回比對時鐘)。
  3. 等 log 仍須以「預期的行」等待(`waitLines`), 不得讀到空集合即斷言「無外洩」; `waitLines` 之 30 秒上限不改、不放寬、不加重試。
  4. 同行程內的 `Date.now() - t` 計時(如 API-RC-070 的 30 秒內完成)不受影響; 跨行程比時鐘的新寫法一律禁止(不論是 log 行、`timeUpdate` 與測試端時間, 或其他後端蓋印時間)。
- **站點全集(2026-10-22 run10 盤點)**:

| 檔 | 標記站點 | 判定 |
|---|---|---|
| `api-refCascade` | 9(`waitLines` 呼叫處; `let mark = await markSrLog()`) | 已改; 第 1052 行 `tRun`〔同行程計時〕改名避開 |
| `api-externalRows` | 8(含 `expectStale`) | 已改 |
| `api-tokenSafety` | 1(`before` 取標記, 哨兵行用 pid＋Date.now 作唯一字串) | 已改 |
| 其他測試讀 srLog 者 | 無(`readSrLogSince` 僅此 3 檔使用) | — |

- **盤點指令(可重跑)**:
  ```
  # 1) 殘留的跨行程時鐘比較. 期望: 僅 srLogMark.mjs／api-setup.mjs 之說明註解與 unit-srLogMark SLM-001 之對照斷言
  rg -n "\.time\s*>=|time\s*>=\s*t0" test
  # 2) 標記站點數. 期望: api-refCascade 9／api-externalRows 8／api-tokenSafety 1
  rg -c "markSrLog\(\)" test/api-refCascade.test.mjs test/api-externalRows.test.mjs test/api-tokenSafety.test.mjs
  # 3) 讀取呼叫皆傳標記. 期望: 無 readSrLogSince(t0 / Date.now 形式
  rg -n "readSrLogSince\(" test
  # 4) 重現(對照): 真後端新舊讀法並列(腳本自證據夾複製到 ./tmp/run10/; 需 11006 空閒). 期望: 新式 N/N; 舊式漏讀數依配對而異(多數配對為 0, 約每 5 組有 1 組大量漏讀)
  node tmp/run10/repro-clock.mjs 300
  ```
- **測試**: `unit-srLogMark`(SLM-001～010: 時鐘偏差下仍讀到、標記前不讀、殘行、跨小時、位元組定位／CRLF／不可解析行、檔名篩選、哨兵〔管線中前序行、延遲落檔、新檔、等不到拋錯〕、非標記拋 TypeError); 端到端由 `api-refCascade` API-RC-044 等 17 個標記站點(refCascade 9＋externalRows 8)之案與 `api-tokenSafety`／`api-externalRows` 之 log 斷言經真後端驗證。
- **已知限制**: ①`markSrLog` 多一個哨兵 HTTP 請求(約數十 ms／次); ②哨兵順序保證假設單一後端行程單一 transport(現況成立; 若日後多行程共寫同一目錄須改以各行程哨兵); ③只看最新 3 個 log 檔(logNumKeep 上限 8760 檔, 不逐檔 stat); ④「測試端時鐘 vs 後端時鐘」之偏差本身是環境事實, 未修(也不需要修); 其他跨行程時間比較若新增須依本規則改寫。


## 測試輔助之規則: 被引用實體身分宣告之「合規客戶端」模擬與外部匯入夾具之 srcKey 標籤(2026-10-23 perm-run03; 來源: 宣告強制必帶〔R-REF-IDENTITY-01 規則 10〕與外部匯入改 srcKey 差異同步〔R-IMPORT-01〕使既有直打測試的前提改變)

### R-TEST-DECL-01 直打 `update*` 之測試一律經「附宣告」的合規客戶端; 要測「缺宣告被拒」者明示略過

軸: 測試入口 { 單元〔`proc(woItems, procOrm, …)` 之 `pc.updateXxx`〕, API〔`callRpc('updateXxx', …)`〕, e2e 置備〔`resetDb`／`resetDbTables`〕, e2e UI〔清單頁／對話框，應用程式碼本來就送宣告〕 } × 宣告需求 { 改變引用, 不改變引用 }.

- **規則**:
  1. 單元: `test/tools/declHelper.mjs:autoDecl(pc, woItems)` 把 `pc.updateUsers／updateGrups／updatePemis` 包成「合規客戶端」——未帶 `refs`／`subject` 時，依送出之整表與替身資料表目前內容以 `buildRefDecl`（無 picks 路徑，同清單頁）組宣告，**僅在宣告非空（本次存檔改變了引用）時附上**（空宣告會使伺服端取被引用表鎖，改變取鎖軌跡／持鎖互斥類測試的被測前提）；讀替身時用 `snapshot()`，不計入 `select` 次數。要測缺宣告被拒者在 opt 加 `__noDecl: true`。直接測宣告本身的檔（`unit-procCore-identity`、`unit-refIdentity`）**不包**。
  2. API: `test/tools/api-setup.mjs:callRpc` 對 `updateUsers／updateGrups／updatePemis` 自動附 `refs`（讀庫以系統管理者權杖經資料通道 `select`）；`opt.noDecl: true` 略過。已帶 `refs`／`subject` 者不覆蓋。
  3. e2e 置備: `test/tools/e2e-setup.mjs:resetDb／resetDbTables` 經 `updateWithDecl` 於 throwaway page 附宣告；e2e UI 案例不包（應用程式碼自行送）。
  4. 外部匯入夾具: `test/tools/e2eExt.mjs:syncRows(kt, rows, from)` 把夾具列的 `id`（夾具標籤）改送為 `srcKey` 並丟掉 `id`（同步端點不收 `id`），`rowOf`／`hasRow` 在 id 找不到時以 `srcKey` 找，`idOfSrc(kt, srcKey)` 取真實 id；外部列的真實 id 由伺服端產生（targets 例外: id＝srcKey）。
- **why**: 不如此，每個「直打 update」的既有測試都得逐案補宣告，案例意圖被樣板淹沒；而測的是各自的規則，不是宣告本身。宣告本身由 `unit-refIdentity`／`unit-procCore-identity`／`api-identity` 與 e2e `e2e-concurrent-edit` 專測。
- **盤點指令**: `rg -n "autoDecl\(" test`（單元包裝站點，10 檔）；`rg -n "noDecl|__noDecl" test`（刻意略過者應只在缺宣告案例）。
- **測試**: `unit-syncCore`（外部匯入核心 64 案）、`api-callerIdentity`（執行身分＋角色檢查 26 案）。
