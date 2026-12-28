# 規則帳本:改動範圍 → e2e 檔對照(中間輪選測)

本檔為 `sgud/rule/rulebook.md` 之分冊(2026-10-22 主控依使用者指示自原 312KB 之帳本依類型分拆;節之標題與內容不變).索引與其他分冊見 `rulebook.md`.

本檔於 2026-12-26 續拆為 `rulebook_testscope.md`(本檔)、`rulebook_testscope_map.md`(只搬移,標題與內容不變);各條所在之檔見 `rulebook.md` 之索引,或以條號 Grep 本資料夾.

## R-TEST-SCOPE-01 改動範圍 → e2e 檔對照表(2026-10-22 run06; 來源: 主控第 12 條「中間輪只跑受影響之測試」)

本節之 〈表二 改動範圍 → 必跑 e2e 檔〉 已分冊,所在之檔見 `rulebook.md` 之索引.

軸: 改動範圍(清單頁／編輯對話框／前端純函數／伺服端寫入核心／共用設施) × e2e 檔(14 檔: 原 11＋run07 `e2e-external-rows`、`e2e-ref-cascade`＋perm-run01 `e2e-concurrent-edit`, 2026-10-23 以 `ls test/e2e-*.test.mjs` 核對; 下文表二／表三之「全 11 檔」讀作「全部 e2e 檔」, 新增三檔之涵蓋見各自列) × 影響方式(導覽進入／開對話框／寫入 RPC／授權樹斷言／標準圖). e2e 檔本身不 import `src/`、`server/`(`rg "\.\./(src|server)/" test/e2e-*.test.mjs` 無命中, 證據 A-0), 涵蓋面全由「真瀏覽器操作之頁面、後端入口、資料表」決定, 故本表依**執行路徑**建立, 不依 import 圖. 本表只選 e2e; 伺服端邏輯之判定性驗證在 unit／api 層(見「規格 → 測試檔對照」), e2e 僅作 UI 端到端與回歸.

### 用法

- 取本輪改動檔清單(`git diff --name-only`), 逐檔查**表二**(必跑檔), 多列取聯集; 不在表二者以「盤點指令」找其 importer／呼叫端再依元件列判定; 落入**表三**(共用基礎)即擴大.
- 中間輪只跑聯集, 單檔指令 `npx mocha test/e2e-<flow>.test.mjs --reporter list --timeout 300000`(見「分層與執行指令」); 表二「可縮減為」欄為**判斷**(以改動性質縮小範圍), 加 `--grep '<樣式>' --fail-zero`(mocha 11.8.0 支援, 對不到案例即失敗, 不假綠); 拿不準時取「完整影響集」. 逐檔之間宜殺 11006 後端使每檔得全新種子(同 `run-e2e-isolated.mjs`; 套件 `runIsolatedE2e` 支援 `targets:[{file,grep}]`, 見 `node_modules/w-package-tools-e2e/src/runIsolatedE2e.mjs:12,24,25`, 本表未實跑).
- 收尾輪(外審採納並凍結碼之後)仍跑全套: 全套 e2e 約 80 分(表一合計, 來源 run05 `final6` 逐案毫秒加總), 加 unit／api 約 7 分, 實測 `npm test` 86m44s; 本表不取代全套, 只用於中間輪.
- 新增／改名／拆分 e2e 檔或案例後須同步維護本表(「盤點指令」之期望輸出會失配, 即為維護訊號). 工作樹持續變動時(如 run06 進行中), `src/`、`server/` 之 importer 與行號會漂移, 引用本表前先重跑「盤點指令」3; 「必跑」只表示需重跑, **不表示該檔會綠**(已知會紅者見「已知限制」).

### 表一 e2e 檔 → 涵蓋面(耗時: run05 `20261022-003548-final6.log` 各檔逐案毫秒加總, 含 eng／cht; 括號為 run05 單檔 wall, 含啟動, 僅 exit=0 者列出)

| e2e 檔(案數) | 頁面／元件 | 後端入口 | 資料表 | 標準圖 flow(張數) | 約略耗時 |
|---|---|---|---|---|---|
| `e2e-array-form`(69) | 使用者／群組／權限三清單頁＋五個編輯對話框＋刪除確認框(CheckYesNo, AF-026／027)＋名稱擋存(AF-031／033)＋清單警告 tooltip; 語意斷言, 多為單語(預設語系) | `syncAndReplaceTabs`(每案前置夾具, :320-322; 部分案另以 `syncRows`)、`updateUsers`／`updateGrups`(清單頁存檔、對話框自行存檔, AF-014 以 `callRpc` 模擬他端改寫)、`getPermUserInfor`(28 案斷言授權樹)、資料通道 `select`、`restartBackend`(`seedExtra`／`reseed`／`mappingBy:'name'`) | users／grups／pemis(targets 唯讀作標的來源) | 無(:8) | 12.5 分 |
| `e2e-grups`(20) | 群組清單頁(LayoutContentGrups); E2E-008 開 `VeGrupBlngUsers`、E2E-009 開 `VeCpemis`(僅驗對話框出現) | `updateGrups`(E2E-003～007、010)、`getPermUserInfor`(E2E-005 刪群組後之授權樹) | grups(讀 users／pemis 驗樹) | `grups`(48) | 7.3 分(wall 7m51s) |
| `e2e-pemis`(20) | 權限清單頁(LayoutContentPemis); E2E-008 開 `VeCrules`、E2E-009 開 `VePemiBlngGrups`(僅驗出現) | `updatePemis`、`getPermUserInfor`(E2E-005 刪權限後之授權樹) | pemis(讀 grups／targets 驗樹) | `pemis`(48) | 7.2 分(wall 7m43s) |
| `e2e-targets`(22) | 標的清單頁(LayoutContentTargets; 無對話框); E2E-011 路徑含 HTML 標記被拒 | `updateTargets`(含寫入前驗證 `htmlMarkupNotAllowed`)、資料通道 `targets.select`(E2E-011)、`getPermUserInfor`(E2E-005 刪標的後之孤兒不變式) | targets(讀 pemis／grups 驗樹) | `targets`(60) | 8.4 分 |
| `e2e-users`(24) | 使用者清單頁(LayoutContentUsers); E2E-011 開 `VeCgrups`(僅出現)、E2E-012 `for:grups` 模式走完 VeCgrups 勾選→回填→清單頁存檔 | `updateUsers`; `restartBackend`(`modeEditUsers:'for:grups'`, E2E-012 前後換／還原設定) | users(對話框列出 grups) | `users`(64) | 9.2 分(wall 9m48s) |
| `e2e-rela-user-grup`(20) | 入口 A: 使用者頁→`VeCgrups`(E2E-001～003、007 唯讀); 入口 B: 群組頁→`VeGrupBlngUsers`(E2E-004～006、008 唯讀、009 chips 收合、010 同名使用者); RelationChips／RelationChip／ModeSelectChip | 入口 A 為 resolve 型(不打 API); 入口 B 對話框自行 `updateUsers`(E2E-005／010); `getPermUserInfor`(E2E-005); E2E-010 以 `$fapi.updateUsers` 造夾具 | users／grups | `rela-user-grup`(104) | 9.8 分(wall 10m26s) |
| `e2e-rela-grup-pemi`(14) | 入口 A: 群組頁→`VeCpemis`(E2E-001、002、005 唯讀); 入口 B: 權限頁→`VePemiBlngGrups`(E2E-003、004、006 唯讀、007 chips 收合); ModeSelectChip／RelationChips | E2E-002 經群組頁工具列 `updateGrups`; E2E-004 對話框自行 `updateGrups`; `getPermUserInfor`(E2E-002) | grups／pemis | `rela-grup-pemi`(92) | 8.5 分 |
| `e2e-rela-pemi-rule`(12) | 權限頁→`VeCrules`(E2E-001～006, 單一編輯器, resolve 型) | E2E-004 經權限頁工具列 `updatePemis`; `getPermUserInfor`(E2E-004) | pemis／targets(列來源) | `rela-pemi-rule`(36) | 4.5 分(wall 5m00s) |
| `e2e-stainfor`(16) | 統計資訊頁(LayoutContentStaInfor＋`legendFit`)、頂列語系下拉、導覽收合(E2E-007)、窄視窗圖例 | `getStaEvent`／`getStaEventTable`(`procStaInfor`; `staEventMock`); `restartBackend`(E2E-008 `staEventMock:'many'`) | 無(以 log 為源) | `stainfor`(48) | 7.9 分 |
| `e2e-layout`(6) | 導覽隱藏／顯示(`Layout`／`LayoutContent` 之 WDrawer)、視窗縮放自動收合、五頁標題讓位(逐頁進入五頁; E2E-003 含統計圖圖例檢查) | `restartBackend`(每案 `staEventMock:true`)、統計頁 `getStaEvent`; 無寫入 | 無 | `layout`(12) | 3.4 分 |
| `e2e-init`(12; 其中 E2E-006 於 final6 失敗, 耗時另以 run05 單跑補) | 連線狀態畫面(`LayoutState`: 連線中／已登入／拒絕登入／無法連線)、登入後頂列(`Layout` 之 `app-topbar`)、server 注入語系; E2E-006 對應鍵命中多筆→拒絕登入 | WWebPerm 啟動(`{language}` 注入 `dist/index.tmp`)、`getUserByToken`(登入)、`syncAndReplaceTabs`(users, E2E-006 前置)、`updateUsers`(系統管理者 RPC, E2E-006 清理)、`users.select`; `restartBackend`(`language`／`mappingBy`／`staEventMock`／`reseed`) | users(僅 E2E-006) | `init`(10; E2E-006 無圖) | 1.2 分(10 案 0.8＋E2E-006 兩語系約 0.4) |
| `e2e-external-rows`(26; run07 新增 15 案, run11 改寫 E2E-012 並新增 E2E-016～026; run11 已實跑) | 使用者／群組清單頁之外部列呈現(橫幅 `data-fmid="<表>-banner-ext"`、鎖頭、逐列唯讀、isAdmin／isActive 核選方塊 disabled、from 欄唯讀)、刪除濾除警告框、複製重置 from、名稱撞外部來源提示; E2E-008 開 `VeCpemis`(外部群組改指派並存檔)、E2E-011～013 開 `VeGrupBlngUsers`(過期快照拒存 `saveStale`、開框後新增列存檔仍在、重開框以新基準可存)、E2E-010 同步警示橫幅(`data-fmid="grups-banner-warn"`); **run11(原則 7)**: E2E-016～019 四清單頁有未存編輯時他人／外部同步改了表 → 草稿保留＋過期橫幅(`<表>-banner-stale`)＋存檔被拒＋「重新載入」(016)、E2E-020／021 兩反向對話框之過期提示、E2E-022 外部同步內容未變不擋、E2E-023 無草稿照舊重建、E2E-024 語系切換後表頭仍更新(其他反應式依賴觸發之重算不得失效); E2E-012 改寫為開框後新增列存檔被拒、重開可存 | `syncAndReplaceTabs`(每案夾具, 經 `syncRows`; E2E-010 重送同名異 id 批次)、`updateUsers`／`updateGrups`(清單頁存檔、對話框自行存檔、`editTableRows` 之系統管理者寫入 RPC)、資料通道 `select`、`getPermUserInfor`(E2E-008)、`restartBackend`(E2E-014 `lockExternalRows:'n'`) | users／grups(外部列夾具; 收尾 `restoreTables`＋`purgeExternalRows`; pemis 僅隨整表快照還原) | `external-rows`(13 張/語系, 共 26; run07 產 22 張、run11 新增 E2E-016／020 共 4 張) | 未實跑(15 案×2 語系, 其中 6 案有圖) |
| `e2e-concurrent-edit`(24; perm-run01 新增, 皆語意案例、無標準圖; perm-run02 增 E2E-025～037〔13 案, 反向對話框伺服端強制、正向伺服端強制、正向前端自檢、正常路徑、設計事實、同名跨列選取衝突〕, 全檔現為 37 案 74 個 it; 耗時以實跑為準〔perm-run02 新增 25 個 it 約 5 分鐘〕) | 四清單頁（存檔後立即再存 E2E-001～004、編輯器開啟中視為草稿 E2E-009～013、重排 E2E-017～018、前端基準同構 E2E-021～024）、群組頁→`VeGrupBlngUsers` 與權限頁→`VePemiBlngGrups`（存檔後重開 E2E-005～006、開而未編輯時重建 E2E-007～008、主體被同名重建 E2E-014～016）、使用者頁外部列 order 平移（E2E-019）、舊格式基準（E2E-020）；提示 `data-fmid="<表>-banner-stale"`／`grup-blng-users-banner-stale`／`pemi-blng-grups-banner-stale` | `updateUsers／updateGrups／updatePemis／updateTargets`（含 `returnRows`）、資料通道 `<表>.select`、`/syncAndReplaceTabs`（E2E-019 夾具） | users／grups／pemis／targets | 無（stages 皆空） | 約 25 分（48 案） |
| `e2e-ref-cascade`(8; run07 新增, 未實跑) | 群組頁刪除確認框(被引用／無引用)、群組頁改名預覽確認框、權限頁改名撞懸空名被拒訊息框、標的頁刪除之儲存前確認框(按否)、群組頁新增撞懸空名確認框(`confirmAddRefs*`)與無懸空引用之直接儲存、`cascadeRename:false` 下改名後使用者頁懸空警告圖示 | `updateGrups`／`updatePemis`／`updateTargets`(清單頁存檔)、`syncAndReplaceTabs`(外部引用端夾具)、`updateUsers`／`updateGrups`(`editTableRows` 之系統管理者寫入 RPC 夾具)、`getPermUserInfor`、資料通道 `select`、`restartBackend`(E2E-008 `cascadeRename:false`) | users／grups／pemis(targets 只經 E2E-005 之按否路徑, 零寫入) | `ref-cascade`(10 張/語系, 共 20; 未產製) | 未實跑(8 案×2 語系, 其中 5 案有圖) |

涵蓋矩陣(●＝該檔以之為主要受測對象; ◐＝僅作入口／驗「對話框出現」／冒煙, 不斷言其內部行為; -＝不涉及):

| e2e 檔 | Targets 頁 | Pemis 頁 | Grups 頁 | Users 頁 | VeCgrups | VeCpemis | VeCrules | VeGrupBlngUsers | VePemiBlngGrups | StaInfor 頁 | 導覽／頂列 | 連線狀態畫面 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `e2e-array-form` | - | ● | ● | ● | ● | ● | ● | ● | ● | - | - | - |
| `e2e-grups` | - | - | ● | - | - | ◐ | - | ◐ | - | - | - | - |
| `e2e-pemis` | - | ● | - | - | - | - | ◐ | - | ◐ | - | - | - |
| `e2e-targets` | ● | - | - | - | - | - | - | - | - | - | - | - |
| `e2e-users` | - | - | - | ● | ● | - | - | - | - | - | - | - |
| `e2e-rela-user-grup` | - | - | ◐ | ◐ | ● | - | - | ● | - | - | - | - |
| `e2e-rela-grup-pemi` | - | ◐ | ◐ | - | - | ● | - | - | ● | - | - | - |
| `e2e-rela-pemi-rule` | - | ◐ | - | - | - | - | ● | - | - | - | - | - |
| `e2e-stainfor` | - | - | - | - | - | - | - | - | - | ● | ◐ | - |
| `e2e-layout` | ◐ | ◐ | ◐ | ◐ | - | - | - | - | - | ◐ | ● | - |
| `e2e-init` | - | - | - | - | - | - | - | - | - | - | ◐ | ● |
| `e2e-external-rows`(run07 新增, run11 增) | ◐ | ◐ | ● | ● | - | ◐ | - | ● | ● | - | - | - |
| `e2e-concurrent-edit`(perm-run01 新增) | ● | ● | ● | ● | - | - | - | ● | ● | - | - | - |
| `e2e-ref-cascade`(run07 新增) | ◐ | ◐ | ● | ◐ | - | - | - | - | - | - | - | - |

### 表三 擴大條件(改到共用基礎即擴大; 「全 11 檔」＝全部 e2e 約 80 分, 等同收尾輪之 e2e 部分)

| 改動 | 擴大為 | 理由(證據見證據檔 spec/evidence/R-TEST-SCOPE-01-證據.md 之附錄 A) |
|---|---|---|
| `test/tools/e2e-setup.mjs` | 全 11 檔. 若只動單一 helper, 以該 helper 名盤點使用檔即可縮小(例: `getResolvedActiveTargets` 僅 7 檔, `saveBelongAndWaitModal` 僅 3 檔; **`openApp` 為 13 檔**〔11 檔直接呼叫＋`e2e-ref-cascade`／`e2e-concurrent-edit` 經 `e2eExt.mjs:enterPage`; `e2e-init` 不經它〕, 2026-11-04 wp70 改開頁流程時以 `e2e-array-form`×3＋位移 100×1＋`e2e-layout`＋`e2e-stainfor` 驗, 全套由主控跑) | 11 檔皆 import(A-14); helper 級盤點: `rg -l "\b<helper>\b" test/e2e-*.test.mjs` |
| `test/tools/e2eLib.mjs`、devDependency `w-package-tools-e2e`／`playwright` 版本 | 全 11 檔, 且 Chromium 換版必然使全部標準圖像素變動(見規則帳本 ADR-020 與 C1 列) | 11 檔皆經 e2e-setup／e2eLib 啟動瀏覽器與比對(A-14) |
| `test/tools/api-setup.mjs` | `e2e-init`＋`e2e-array-form`＋`e2e-ref-cascade`＋`e2e-external-rows`＋`e2e-targets`(另含全部 `api-*`, 非本表範圍) | **2026-10-22 run10 實測 5 檔 import**(`rg -l "api-setup\.mjs" test/e2e-*.test.mjs`; 原記「僅 init:36、array-form:29」已落後); 改動只涉 `readSrLogSince`／`markSrLog` 者(僅 api 檔使用)這 5 檔不受影響, 改其他匯出(`callRpc`／`restoreTables`／`cleanExternalFixtures`／`purgeExternalRows` 等)才須跑 |
| `test/tools/baseSeed.mjs`／`seedChild.mjs`／`g_initialTestData.mjs`／`src/schema/**`／`g_*.mjs`(種子與表結構) | 全 11 檔(且種子列數／欄值之變動使全部標準圖與 `BASE_SEED_COUNT` 失配) | `baseSeed.mjs:8` import `src/schema/index.mjs`, `assertPristineSeed` 於每個資料檔 `captureBaseSeedOnce`(e2e-setup.mjs:773)守門; 種子於每檔後端啟動時重建(e2e-setup.mjs:148-151)(A-15) |
| `test/tools/seedExtraRows.mjs` | 僅 `e2e-array-form` 之 `AF-03[0-4]-`(`restartBackend({seedExtra})`) | e2e-array-form.test.mjs:1913(A-16) |
| 版面共用: `src/components/Layout.vue`、`LayoutContent.vue`、`App.vue`、`Common/CheckYes.vue`／`CheckYesNo.vue`／`LoadingWinBar.vue` | 全 11 檔(外觀改動); 僅邏輯(不改像素)時先跑 **S1＋S3**(CRUD 煙霧 8.3 分＋版面煙霧 4.7 分, 共約 13 分), 收尾輪再全套 | 導覽由 `Layout`／`LayoutContent` 提供, 每個頁面案皆經 `clickNavItem`(e2e-setup.mjs:478); `app-topbar`(Layout.vue:9)為 init／stainfor 截圖目標; `CheckYes` 為全部存檔案之結果 modal(`saveAndWaitModal`)(A-11) |
| 樣式(全域 CSS、`public/`、`vue.config.js`、`babel.config.js`)、`w-component-vue`／ag-grid 版本 | 全 11 檔(10 個有標準圖的 flow＋array-form 之 DOM 結構斷言) | pics 目錄 10 個 flow(A-12) |
| `vue.config.js` 之 `devServer.proxy`(dev server 轉送 `/api`; 2026-11-07 pp347, R-E2E-PROXY-01) | 全部 e2e 檔(每個頁面之 `/api` 請求皆經 proxy); 非瀏覽器: `unit-devProxyKeepAlive`(判定性在此)＋`unit-e2ePortShift` PS-003(proxy 目標＝11006＋位移)全跑; 中間輪 e2e 可縮減為案例數最多且最長之 `e2e-array-form`(83 案, 約 16 分; 本輪量測用)＋`e2e-init` | 只影響連線層(重用 dev server→後端之連線、回應不再帶 `Connection: close`), 請求與回應內容不變, 標準圖 0 張改變; 全部 e2e 經 `openApp` 載入頁面, 皆走 proxy |
| server 啟動／資料通道／設定: `srv.mjs`、`g_getSettings.mjs`、`g_mOrm.mjs`、`settings.json`、`server/dataChannel.mjs`、`server/srLog.mjs` | 全 11 檔 | 所有 e2e 經 `startServersOnce` 起後端、`openApp` 等 `csLogin`＋`webInfor`＋`syncState`(e2e-setup.mjs:255-269); 前端 store 經資料通道同步(`captureBaseSeed` 讀 `$store.state`, e2e-setup.mjs:757-764); `settings.json:14-17` 之 `modeEdit*` 預設 'y' 決定各清單頁預設編輯模式 |
| `src/store/**`、`src/plugins/mUI.mjs`、`src/plugins/submitGuard.mjs`、`src/main.js` | 全 11 檔(外觀或登入流程); 僅 `submitGuard`／`lockSave` 類雙擊防護邏輯: S2(15.7 分)已含存檔路徑 | 登入、語系、`showCheckYes`／`updateLoading`、`promiseUnlock` 皆經此(init:44 mUI fallback; 各檔 `$ui.setLang`／`$ui.updateUserToken`) |
| 前端 console 站點改印摘要: `src/App.vue`、`src/main.js`、`src/plugins/mUI.mjs`、`src/js/cellEditing.mjs`、`src/js/getCascadePreview.mjs`、11 個 `src/components/*.vue` 之 `console.*` 引數, 與新增之 `src/js/describeShape.mjs`(2026-11-23 twp1 排程第 206 項; R-CONSOLE-NOVAL-01 前端站點) | 只改 console 引數與匯入(不改畫面、邏輯、樣式), 但屬「`App.vue`／`main.js`／`mUI.mjs` 登入與版面共用」→ 表三擴大為全部 e2e 檔(每個頁面載入皆經 `App.vue`／`main.js`, 且新模組須經 webpack 編譯) | 非瀏覽器: `unit-consoleNoValuesFront`(判定性: 前端 console 站點不變式＋單一實作＋閉包不含 Node 內建)＋`unit-consoleNoValues`＋`unit-consoleMask`(伺服端遮罩函數之 wsemi 接線; 原 `unit-maskLog`); e2e: 中間輪 `e2e-consoleNoValues`(真瀏覽器收集 console, 判定性)＋`e2e-init`＋`e2e-layout`＋`e2e-stainfor`; 收尾以全套多開確認既有標準圖 0 張改變 | 規則: 前端 console 只印固定字面值／typeof／`describeShape`／`describeErr`; 新增 console 站點須通過 CNVF-001 並登錄 CNVF-002 之 SITES; `dist/`、`docs/` 於發布時重建(本輪未建) |
| `server/staLogs/staLogsCore.mjs`(`parseTimeLength`／`genPlan`／`staLogs`)、`server/procStaInfor.mjs`(`getStaEvent` 入口檢測)、`server/procLang.mjs`(`errTimeLengthInvalid`)(2026-11-23 twp1 排程第 301 項; R-STA-TIMELENGTH-01) | 只擋無效 `timeLength`(前端固定送 7), 有效輸入之輸出不變; e2e 統計頁皆 `staEventMock`(不經 `staLogsCore`) | 非瀏覽器: `unit-staLogs-timeLength`(判定性; 子行程逾時保護)＋`unit-staLogs-futureBucket`＋`unit-staEvent`＋`unit-staEvent-golden`＋`api-staEventTimeLength`(真後端遠端入口); e2e: 不需(`e2e-stainfor` 為 mock, 僅 `procLang.mjs` 加鍵, 不影響標準圖); 全套由收尾輪 | `procLang.mjs` 只新增鍵、不改既有文字, 標準圖不變; 詳見規則帳本 `rulebook_mechanism.md` 〈統計之 timeLength 入口檢測〉 |
| 前端 console 摘要函數改 wsemi: 15 個 `src/` 檔之匯入與呼叫(`describeShape`→`getDiagShape`、`describeErr`→`getDiagBriefErr`)、刪除 `src/js/describeShape.mjs`、`server/maskLog.mjs`〔2026-12-15 已刪〕／`server/WWebPerm.mjs`／`srv.mjs` 同改(2026-11-23 twp2 排程第 603 項; R-CONSOLE-NOVAL-02) | 只改 console 引數與匯入(不改畫面、邏輯、樣式), 但屬「`App.vue`／`main.js`／`mUI.mjs` 登入與版面共用」且 wsemi 之 `getDiagShape`／`getDiagBriefErr` 新經 webpack 編譯 → 表三擴大為全部 e2e 檔 | 非瀏覽器: `unit-consoleNoValuesFront`(CNVF-003 接線與單一實作、CNVF-004)＋`unit-consoleNoValues`＋`unit-consoleMask`＋`api-consoleNoValues`＋`unit-adminOnlySite` 全跑; e2e: 中間輪 `e2e-consoleNoValues`(E2E-CN-001 成功路徑走 `getDiagShape`、E2E-CN-002 失敗路徑走 `getDiagBriefErr`, 真瀏覽器判定性); 收尾以全套多開確認既有標準圖 0 張改變 | 規則: 前端 console 只印固定字面值／typeof／`getDiagShape`／`getDiagBriefErr`; `dist/`、`docs/` 於發布時重建(本輪未建). **以 `apiBaseUrl` 開頁之案例(`e2e-init` 之語系案與 E2E-006)讀已建置之 `dist/`, 不反映 `src/` 之改動**: 改前端 `src/` 後, 驗證此類案例須自行 `vue-cli-service build --dest <暫存夾>`、暫時覆蓋 `dist/` 後跑、用畢以備份還原並逐檔雜湊回驗(2026-11-23 twp2: 新建置跑 `e2e-init` 20 案全綠, 標準圖 0 張改變; 腳本 `spec/evidence/twp2-20261123/swap-dist.mjs`) |
| 前後端共用碼 `src/plugins/mShare.mjs` 之 console 摘要: 刪本地 `nameOfErr`、改 wsemi `getDiagBriefErr`／`getDiagShape`(2026-11-24 twp3 排程第 609 項; R-CONSOLE-NOVAL-03), 連帶 `test/tools/srcScan.mjs` 預設允許呼叫、README／JSDoc 之 `error` 範例 | 只改 console 引數與匯入(不改畫面、邏輯、樣式); 前端不呼叫 `getUserRules`(只由伺服端 `/api/getPerm` 執行), 但 `src/main.js` 靜態匯入該檔而經 webpack 編譯 → 表三擴大為全部 e2e 檔 | 非瀏覽器: `unit-diagLocalSummary`(判定性: 真函數 console 輸出＋盤點限定)＋`unit-consoleNoValues`＋`unit-consoleNoValuesFront`＋`api-consoleNoValues`(CNV-007 真後端)＋`unit-getUserRules`＋`unit-cvKpToObj`＋`unit-sdk-tokenSafety` 全跑; e2e: 中間輪 `e2e-consoleNoValues`＋`e2e-init`; 收尾以全套多開確認既有標準圖 0 張改變; 以 `apiBaseUrl` 開頁之案例(`e2e-init`、`e2e-array-form`)另以新建置暫時覆蓋 `dist/` 驗(腳本 `spec/evidence/twp3-20261124/swap-dist.mjs`, 用畢以備份還原並雜湊回驗) | 標準圖 0 張改變; `dist/`、`docs/` 於發布時重建(本輪未建) |
| `server/staLogs/staLogsCore.mjs` 之 `genPlan`／`staLogs` single-flight 鍵(`timeNowPinned`; 2026-11-23 twp2 排程第 603 項; R-STA-TIMELENGTH-01) | 只改 in-flight 去重之鍵(輸入同義者共用), 有效輸入之輸出不變; e2e 統計頁皆 `staEventMock`(不經 `staLogsCore`) | 非瀏覽器: `unit-staLogs-timeLength`(TL-004d 判定性＋TL-006b)＋`unit-staLogs-futureBucket`＋`unit-staEvent`＋`unit-staEvent-golden`＋`api-staEventTimeLength`; e2e 不需 | 標準圖不變 |
| `server/staLogs/staLogsCore.mjs` 之 `listFiles`(`fsTreeFolder(fdLog, { levelLimit: 1 })`)與 `test/staLogs-golden/legacy/` 之 `staEvent.mjs`、`staEventTable.mjs`(2026-11-26 m667c3 排程第 667 項; R-FS-LEVEL-01) | 只明給列舉之層數(原省略＝第 1 層, 新版 wsemi 省略即窮舉), 行為不變; e2e 統計頁皆 `staEventMock`(不經 `staLogsCore`) | 非瀏覽器: `unit-staEvent-golden`(GOLD-020 判定性: 子資料夾內之檔不得計入; 變異「省略 opt」「`levelLimit: 2`」皆紅)＋`unit-staEvent`＋`unit-staLogs-futureBucket`＋`unit-staLogs-timeLength`＋`api-staEventTimeLength`; e2e 不需 | 標準圖不變; `legacy/` 為 golden 產生器, 以鏡像根重產 `expected.json` 逐位相同為證 |
| `test/tools/e2e-setup.mjs` 之 `spawnSrv`(`windowsHide` 置於 `...opts` 之後; 2026-11-23 twp1 排程第 275 項) | 只改起行程選項之展開次序(呼叫端現無人傳 `windowsHide`), 行為不變 | `unit-e2ePortShift`(PS-007b 判定性)＋`unit-e2ePortReserve`; e2e 隨全套 | 排程第 275 項之其餘三點(固定埠、`windowsHide` 全家、重啟只殺本實例)已由 wp302／wp309 完成, 本輪核對無缺口 |
| `server/WWebPerm.mjs` 之 `WServOrm(` 建構與參數檢查之 console(w-serv-orm 診斷輸出導入 srLog, R-ORM-DIAG-01／02; 2026-10-28 perm-run01; 2026-10-29 mig-perm 改 wsemi `genDiagFunLog`, `server/ormDiag.mjs` 已刪) | 非瀏覽器: `unit-ormDiag`＋`unit-ormDiagSafeKeys`(2026-10-30 b-perm 起, `safeKeys` 接線與 w-serv-orm 深層匯入全表)＋`unit-wwebperm-init`＋`api-ormDiag`(判定性在此); e2e: 僅需 `e2e-init`＋`e2e-stainfor`(後端啟動與登入冒煙, 行為不變); 不影響畫面, 標準圖不變 | 只改後端 ORM 建構選項與日誌去向; 資料表讀寫語意、API 回傳皆不變(診斷輸出由 console 改入 srLog); 全套仍由收尾輪跑 |
| `server/srLog.mjs` 與全部 `srLog.*` 站點之內容(`WWebPerm.mjs`／`procCore.mjs`／`syncCore.mjs`／`cascadeWrite.mjs`／`dataChannel.mjs`／`routeResult.mjs`／`staLogs/staLogsCore.mjs`; 刪 `server/maskLog.mjs`、`server/maskRaw.mjs`; R-LOG-01／02／03, 2026-12-15 pl207, ADR-053; 取代 2026-10-30 mig-perm2 之 `maskRaw` 列) | 非瀏覽器: `unit-srLogWrite`＋`api-srlog-noleak`(判定性在此)＋`unit-srLogStats`＋`unit-srLogArgsGuard`＋`unit-consoleMask`＋`unit-routeResult`＋`unit-syncCore`＋`unit-procCore-*`(refCascade／identity／updateTabItems／baseline／external／idless／loginId／nameUniq／usersKey／writeValidate／identityPick)＋`unit-relDialogs-baseline`＋`unit-getNameErrs`＋`unit-keyCheck`＋`unit-appToken`＋`unit-wwebperm-init`＋`unit-ormDiag`＋`unit-syncKeep*`＋`unit-dataChannel`; e2e: 僅需 `e2e-init`＋`e2e-stainfor`(後端啟動與登入冒煙; 後端改動只在 srLog 內容與 console 權杖行之格式字元, 畫面不變, 標準圖不變) | 只改伺服端寫入 srLog 之內容; 資料表讀寫語意、API 回傳、語系鍵皆不變; 移除 `procCore`／`syncCore`／`writeWithCascade`／`createRouteResult` 之 `secrets` 參數, 波及直接建構它們之測試, 以 Grep `procCore\(|syncCore\(|writeWithCascade\(|createRouteResult\(` 於 test/ 盤點; 後台統計只讀 `event` 與 `time`(R-LOG-02); 全套仍由收尾輪跑 |
| `server/lockSave.mjs`／`server/validateRows.mjs` | S2(15.7 分)＋`e2e-targets --grep 'E2E-011-'`(寫入前驗證 `htmlMarkupNotAllowed` 唯一 e2e 載體) | 兩者皆在 `updateTabItems` 路徑(procCore.mjs:96-100、:253); targets E2E-011:339-369 |
| `package.json` 依賴(`wsemi`、`w-serv-orm`、`w-serv-hapi`、`w-ui-loginout`、`w-component-vue` …) | 先 `git diff package.json` 找變動套件: `w-package-tools-e2e`／`playwright`→全 11 檔; `w-component-vue`／ag-grid→全 11 檔; `wsemi`／`w-serv-*`／`w-orm-*`→ S2＋`e2e-init`＋`e2e-stainfor`(伺服端行為, 判定性在 unit／api); 其餘→ S1 | 判斷(未實證各套件之波及面); 拿不準取全 11 檔 |
| 單一 e2e 檔自身之案例／夾具改動 | 該檔(＋依賴其夾具之檔, 如 `e2e-array-form` 夾具不被他檔共用) | 各檔自含 `before`／`after` 還原(R-E2E-ISO-01) |

常用縮減集(耗時為 run05 逐案毫秒加總, 不含每檔 `before`／`after` 之啟動與還原, 每檔另加約 0.5～1 分, 首檔另加前端 webpack 首編約 2 分):

- **S1 CRUD 煙霧**: `e2e-grups`／`e2e-pemis`／`e2e-targets`／`e2e-users` 各 `--grep 'E2E-00[135]-'`(列表、新增、刪除; 24 案, 約 8.3 分).
- **S2 寫入核心代表**: S1＋`e2e-rela-user-grup` `'E2E-005-'`＋`e2e-rela-grup-pemi` `'E2E-00[24]-'`＋`e2e-rela-pemi-rule` `'E2E-004-'`＋`e2e-array-form` `'AF-(014[a-e]|02[67])-'`(41 案, 約 15.7 分; 四表各一條寫入入口、三個授權樹刪除案、AF-014 過期快照、AF-026／027 刪除確認; 其中三清單 E2E-005 與 AF-026／027 於現工作樹預期紅燈, 須先改寫, 見「已知限制」).
- **S3 版面煙霧**: `e2e-layout`(6 案)＋`e2e-init`(10 案)＋`e2e-grups --grep 'E2E-001-'`(18 案, 約 4.7 分).

### 盤點指令(可重跑; 期望輸出為 2026-10-22 實測, 失配即本表須維護)

```bash
# 1) 某頁被哪些 e2e 檔操作(導覽進入次數). 期望: gotoGrups = grups 10／rela-user-grup 6／rela-grup-pemi 3／array-form 21; gotoPemis = pemis 10／rela-pemi-rule 6／rela-grup-pemi 4／array-form 15;
#    gotoUsers = users 12／rela-user-grup 4／array-form 16; gotoTargets = targets 11(其餘檔 0); 四頁合計每檔: array-form 52／users 12／targets 11／grups 10／pemis 10／rela-user-grup 10／rela-grup-pemi 7／rela-pemi-rule 6
rg -c "await gotoGrups\(" test/e2e-*.test.mjs
rg -c "await gotoPemis\(" test/e2e-*.test.mjs
rg -c "await gotoUsers\(" test/e2e-*.test.mjs
rg -c "await gotoTargets\(" test/e2e-*.test.mjs
# 2) 某對話框被哪些 e2e 檔開啟(以標題語系鍵偵測; 值為命中行數). 期望: userEditCgrups = users 5／rela-user-grup 11／array-form 26;
#    grupEditCpemis = rela-grup-pemi 7／grups 3／array-form 10; pemiEditCrules = rela-pemi-rule 11／array-form 10／pemis 3;
#    grupBlngEditUsers = grups 3／array-form 13／rela-user-grup 9(含 colId: 'belongUsers'); pemiBlngEditGrups = array-form 8／rela-grup-pemi 8／pemis 3(含 colId: 'belongGrups')
rg -c "userEditCgrups" test/e2e-*.test.mjs
rg -c "grupEditCpemis" test/e2e-*.test.mjs
rg -c "pemiEditCrules" test/e2e-*.test.mjs
rg -c "grupBlngEditUsers|colId: 'belongUsers'" test/e2e-*.test.mjs
rg -c "pemiBlngEditGrups|colId: 'belongGrups'" test/e2e-*.test.mjs
# 3) 某純函數／元件被哪些 src／server 檔 import(工作樹持續變動, 每輪須重盤). 2026-10-22 期望: getCascadePreview ← LayoutContentGrups.vue:281／LayoutContentPemis.vue:282／LayoutContentTargets.vue:254;
#    getDelRefCount ← LayoutContentGrups.vue:280／LayoutContentPemis.vue:281; refCascade ← server/procCore.mjs:16／server/WWebPerm.mjs:40／src/js/{getCascadePreview,getDelRefCount,refAudit}.mjs; 其餘見證據檔 spec/evidence/R-TEST-SCOPE-01-證據.md 之附錄 A-6
rg -n "from '.*(getDelRefCount|getAuthWarn|editorRefRows|cvKpToObj|getKpLossy|refCascade|getCascadePreview)\.mjs'" src server
# 4) e2e 檔數與 e2e 不直接 import src／server(期望: 11 檔; 無命中)
ls test/e2e-*.test.mjs
rg -n "\.\./(src|server)/" test/e2e-*.test.mjs
# 5) 授權樹斷言載體(期望 7 檔: grups 1／pemis 1／targets 1／rela-grup-pemi 1／rela-user-grup 1／rela-pemi-rule 1／array-form 48, 含 helper 定義行)
rg -c "getResolvedActiveTargets\(|resolvedTargetsOf\(" test/e2e-*.test.mjs
```

**run07 增補**(2026-10-22; 新增 `e2e-external-rows`、`e2e-ref-cascade` 兩檔之盤點指令與期望值。新增兩檔後, 上列指令 1／2／4／5 之輸出會多出此二檔之列、指令 4 之檔數由 11 變 13——為預期之失配, 不是漂移; 上列各指令對既有檔之期望值不變。新檔以 `enterPage`／`gotoTargets`(`test/tools/e2eExt.mjs`)進頁, 故指令 1 只計其直接 `await gotoGrups(`／`await gotoTargets(`, 進頁總數用下列 1'):

```bash
# 1') 新檔進頁(enterPage 包 gotoUsers／gotoGrups／gotoPemis; 以 enter(page, '<表>', n) 呼叫). 期望(行數): external-rows 16(enter users 7＋enter grups 4＋直接 await gotoGrups( 5); ref-cascade 9(enter users 1＋grups 6＋pemis 1＋直接 await gotoTargets( 1)
rg -c "enter\(page, 'users'|enter\(page, 'grups'|enter\(page, 'pemis'|await gotoGrups\(|await gotoTargets\(" test/e2e-external-rows.test.mjs test/e2e-ref-cascade.test.mjs
# 2') 新檔開對話框. 期望: external-rows grupBlngEditUsers|colId: 'belongUsers' = 5、grupEditCpemis = 2; ref-cascade 皆 0(上列指令 2 之 grupBlngEditUsers／grupEditCpemis 輸出各多此二檔之列)
rg -c "grupBlngEditUsers|colId: 'belongUsers'" test/e2e-external-rows.test.mjs test/e2e-ref-cascade.test.mjs
rg -c "grupEditCpemis" test/e2e-external-rows.test.mjs test/e2e-ref-cascade.test.mjs
# 4') e2e 檔數與不直接 import src／server(期望: 14 檔〔run07 當時 13, perm-run01 增 e2e-concurrent-edit 為 14, 2026-10-23 核對〕; 無命中——新檔經 test/tools/e2eExt.mjs 引用共用層, 不 import src／server; 無命中亦於 2026-10-23 以 Grep 核對)
ls test/e2e-*.test.mjs
rg -n "\.\./(src|server)/" test/e2e-*.test.mjs test/tools/e2eExt.mjs
# 5') 授權樹斷言載體(期望 2 檔: external-rows 2／ref-cascade 16, 指令 5 之輸出多此二檔之列)
rg -c "getResolvedActiveTargets\(|resolvedTargetsOf\(" test/e2e-external-rows.test.mjs test/e2e-ref-cascade.test.mjs
# 6) 外部列／基準相關純函數之 importer(2026-10-22 期望 26 行: server/WWebPerm.mjs:44(syncKeep)／server/procCore.mjs:17-18(externalRows、rowDigest)／src/js/externalUi.mjs:1／src/js/getNameErrs.mjs:4／src/js/fromAudit.mjs:1／src/js/rowDigest.mjs:10／
#    LayoutContentGrups.vue 295-298／LayoutContentPemis.vue 296-299／LayoutContentTargets.vue 268-271／LayoutContentUsers.vue 300-302／VePemiBlngGrups.vue 212-213／VeGrupBlngUsers.vue 213-214; 工作樹持續變動時行號會漂移, 以命中檔與 import 名稱為準)
rg -n "from '.*(externalRows|externalUi|rowDigest|getAddImpact|relDialogSend|syncKeep)\.mjs'" src server
# 7) 新檔案例與標準圖鍵(期望: 案例數 external-rows 15／ref-cascade 8; 有圖案例 6／5; 純語意案例(stages 為空) 9／3; 每語系圖鍵 11／10, 共 22／20 張, 皆未產製)
rg -c "^        name: 'E2E-" test/e2e-external-rows.test.mjs test/e2e-ref-cascade.test.mjs
rg -c "^        stages: \[\]," test/e2e-external-rows.test.mjs test/e2e-ref-cascade.test.mjs
rg -c "^        stages: \['" test/e2e-external-rows.test.mjs test/e2e-ref-cascade.test.mjs
```

新增兩檔不使用 `resetDb(browser, '<表>', …)`(以 `readTables`／`restoreTables` 對稱收尾, 同 `e2e-array-form`), 故 `unit-e2e-lifecycle` LC-001 之「用 resetDb 之 e2e 檔為 7 個」盤點不變、免改該測試; 新檔夾具之外部列一律經真 `/syncAndReplaceTabs` 建立、後台列以 `editTableRows` 先建, 收尾經 `restoreTables`(內含 `purgeExternalRows` 直刪外部列, 後台不得刪外部列)並回驗三表筆數與無外部列殘留.

(同等之 Grep 工具呼叫: `pattern` 同上, `glob: "e2e-*.test.mjs"`, `output_mode: "count"`.)

### 已知限制

- **人工推定**: 表為依實際程式(import、導覽呼叫、RPC、`settings`)人工歸納, 非自動依賴分析; e2e 以 UI 路徑為主, 漏列風險在「元件間隱性共用」(如 CSS、全域 store)——此類歸表三擴大. 新增／改名 e2e 檔或案例、新增元件被頁面 import 時須同步維護, 並重跑「盤點指令」.
- **耗時為估算**: 取自 run05 全套單一 mocha 行程(負載與逐檔隔離 runner 不同); `final6` 中 `e2e-init` E2E-006 兩案與 `e2e-array-form` 一個 `after all` hook 失敗(`final6.summary.txt`: 1257 passing／3 failing), 故 init 耗時以 `t4-init` 單跑(2×11.8 s)補入; 子集耗時未含每檔 `before`／`after`.
- **改名級聯無既有 e2e 載體**: 現有 e2e 對既有群組／權限之 `name`、既有標的之 `id` 就地改名的案例為 0(`typeIntoCell(page, N, 'name'|'id', …)` 除 `e2e-targets` E2E-011 對既有列 id 改為含標記之值〔被拒〕外, 皆為新增列; array-form 之 `typeIntoCell` 亦同, A-17). 故改名級聯(適用表 m; 後端與前端預覽確認框已於 2026-10-22 工作樹落地)目前無任何 e2e 案例走到改名路徑, 表二「procCore／refCascade／getCascadePreview」列只能涵蓋寫入與刪除路徑之回歸; 改名級聯本身須**新增 e2e 案例**(先寫 spec 再寫測試, 標準圖須取得授權)後再補入本表.
- **2026-10-22 工作樹已使既有 e2e 預期紅燈之案(依程式閱讀推定, 未實跑; 工作樹正被 run06 其他子任務修改, 以重跑為準)**: ① `e2e-array-form` AF-026／AF-027 以舊語系鍵斷言確認框: `expWarn(page, 'confirmDelAndRefsGrup'／'confirmDelAndRefsPemi', { n: 1 })`(e2e-array-form.test.mjs:1746、:1782), 而 procLang 現為 `confirmDelRefs[And][Dup]Grup／Pemi`(procLang.mjs:231-271), 舊鍵已移除(`unit-getNameErrs.test.mjs:730、:742` 明文斷言其不存在; `src`／`server` 無任何舊鍵引用, 僅此二案仍引用); 且 :1765-1766、:1800-1801 斷言「引用字串不變、授權為空」凍結「刪除不清理、AND 引用查無即全 n」之舊語意(新語意: 引用被連帶清理、AND 限制解除、授權可能變多), 須先依 spec(流程_後台群組清單／權限清單 E2E-014)改寫. ② 凡被引用之刪除皆彈確認框(LayoutContentGrups.vue:1057-1067、LayoutContentPemis.vue:1058-1068; getDelRefCount.mjs:76-122, 非僅 AND 引用): `e2e-grups` E2E-005(刪 M1←peter)、`e2e-pemis` E2E-005(刪 P1←M1)點 trash 後被 `confirmDelRefs…` 框擋住, 列未刪、工具列無儲存鈕, 後續 `saveAndWaitModal`(e2e-setup.mjs:365-372)與語意斷言失敗. ③ 標的頁儲存前確認(LayoutContentTargets.vue:879-894, `confirmSaveDelRefsTarget`): `e2e-targets` E2E-005(刪被 P1 引用之標的)與 E2E-011(改既有標的 id＝刪舊增新, 舊 id 被 P1 引用)儲存時先彈確認框, `saveAndWaitModal` 以 `systemMessage` 標題偵測 modal, 恐把確認框當結果 modal, 其後 `targetSaveTargetsSuccess`／`targetSaveTargetsFail` 斷言失敗(推定). ④ 有引用端被連帶更新時結果訊息改為 `…SuccessCascade`(procLang.mjs:299-309; 以原成功訊息為前綴, `assertModalMsg`〔e2e-setup.mjs:374-378〕之 `includes` 仍可過), 但 E2E-005-3 結果 modal 標準圖之文字變動(須授權重產). ⑤ 三案授權樹斷言(grups:202、pemis:202、targets:203)於級聯後語意仍成立(M1 引用自 peter 移除→空; P1 引用自 M1 移除→剩 P2; 標的引用自 P1 移除→樹不變), 改寫流程(點確認)後即為級聯成功之端到端回歸. 其餘案例(新增／複製／空值／名稱重複／token 失效、users 頁、三個 rela、stainfor、layout、init)不經被引用之刪除或改名, 預期不受影響; **表二／表三「必跑」意在找出需重跑之檔, 不等於這些檔會綠**.
- **`--grep` 與 hooks**: 子集僅執行被選案例, 但各 `describe` 之 `before`(啟動後端、擷取 base seed)與 `after`(還原)仍會執行; array-form 為兩個頂層 `describe`(:309 AF-000～016; :1267 AF-017～029), 後者內含兩個巢狀 `describe`(歷史同名 :1886、`mappingBy` :2091, 各有 `before`／`after` 並重啟後端), 選取不同段之 hook 副作用不同(`--grep` 選到之段才執行其 hook, 本表未實跑驗證), 請以 `--fail-zero` 與案數對照.
- **隔離**: 同一 mocha 行程連跑多個 e2e 檔時沿用同一後端與 `./db`(各檔以 `restoreDbOnce` 檔尾還原, R-E2E-ISO-01); 「對話框類案例列序與 solo 自產標準圖不符」之歷史問題見 `run-e2e-isolated.mjs:4-7`. 中間輪建議逐檔各一個 mocha 行程且檔間殺 11006, 或以 `runIsolatedE2e({ targets })`; 本表未實跑此兩種方式。
- **perm-run03 補充(2026-10-24; 宣告強制必帶＋外部匯入 srcKey 差異同步＋執行身分完整驗證＋寫入函數角色檢查)**: ① 改 `server/syncCore.mjs`／`provideTabs.mjs`／`syncKeep.mjs`(同步端點)→ e2e 必跑 `e2e-external-rows`、`e2e-concurrent-edit`、`e2e-ref-cascade`、`e2e-array-form`(夾具經 `syncRows`／`seedArrayForm`)＋`e2e-init --grep E2E-006`; api 必跑 `api-syncAndReplaceTabs`／`api-externalRows`／`api-cleanExternal`／`api-mapKey`; unit 必跑 `unit-syncCore`／`unit-syncKeep*`／`unit-srLogWrite`. ② 改 `src/js/refIdentity.mjs`／`procCore.checkRefIdentity`(宣告必帶)→ unit `unit-refIdentity`／`unit-procCore-identity`／`unit-procCore-identityPick`／`unit-refIdentityWiring`; api `api-identity`; e2e `e2e-concurrent-edit`(含 E2E-038)＋四清單頁／三 rela 檔(存檔路徑經 `updateWithDecl`／`recordPicks`; 標準圖不變為驗收條件). ③ 改 `LayoutContent{Users,Grups,Pemis,Targets}.vue` 複製列重置 `srcKey` → `e2e-users`／`e2e-grups`／`e2e-pemis`／`e2e-targets` 之複製案例＋`e2e-external-rows` E2E-006. ④ 改 `WWebPerm.getUserIdByToken`／`requireAdmin`／`verifyConn` → api `api-callerIdentity`／`api-verifyConn-auth`／`api-tokenSafety`／`api-getPerm*`; 全部 api 檔受影響(寫入函數須系統管理者, `callRpc` 預設 `TOKEN_ADMIN`). 本節為 perm-run03 實跑範圍之記錄, 非自動依賴分析.
- **範圍**: 本表只涵蓋 `test/e2e-*.test.mjs` 14 檔(2026-10-23 核對; 原寫 11 檔, run07 增 2、perm-run01 增 1); `api-*`／`unit-*` 之對應(尤其伺服端寫入核心之判定性驗證 `unit-procCore-*`／`unit-keyCheck`／`api-updateTabs`／`api-syncAndReplaceTabs`)不在此列, 中間輪另行依規則帳本「規格 → 測試檔對照」選取.

### 縮減集之 --grep 指令(原附錄 C) 縮減集之 `--grep` 指令(皆需 `--fail-zero`; `|` 與括號須整段加引號, 經 quiet-run 時注意其參數引號; 未實跑)

```bash
npx mocha test/e2e-grups.test.mjs --grep "E2E-00[135]-" --fail-zero --reporter list --timeout 300000
npx mocha test/e2e-array-form.test.mjs --grep "AF-(014[a-e]|02[67])-" --fail-zero --reporter list --timeout 300000
# 刪除路徑(getDelRefCount; 10 案 3.0 分): grups／pemis／targets 各 --grep "E2E-005-"; array-form --grep "AF-02[67]-"
# 對話框開啟冒煙(grups E2E-008／009、pemis E2E-008／009、users E2E-011; 10 案 3.1 分): --grep "E2E-00[89]-"(grups、pemis)、--grep "E2E-011-"(users)
# 多檔依序(各檔間先殺 11006 後端以得全新種子; 或用 runIsolatedE2e 之 targets)
node -e "import('./test/tools/e2eLib.mjs').then(async (m)=>{ const r = await m.runIsolatedE2e({ projRoot: process.cwd(), testDir: './test', targets:[{file:'e2e-grups.test.mjs',grep:'E2E-00[135]-'},{file:'e2e-array-form.test.mjs',grep:'AF-(014[a-e]|02[67])-'}] }); process.exit(r.failed===0?0:1) })"
```

(最後一個 `node -e` 為示意, 執行即會實跑所列目標, 該指令本身未實跑: 已確認者僅 `e2eLib.mjs` 匯出 `runIsolatedE2e` 為 function〔2026-10-22 以 `typeof` 確認; 2026-11-05 wp309: `killPortListeners` 已自 `e2eLib.mjs` 移除, 見 R-E2E-PORT-01〕, 傳參簽章取自套件 JSDoc `runIsolatedE2e.mjs:24-25`; 每檔前殺本實例後端之 `beforeEachFile` 須自行補, 一律以 `reservation.killOwnListeners`(取自 `test/tools/e2ePorts.mjs`, 不依埠殺人)仿 `test/tools/run-e2e-isolated.mjs` 之 `killOwnBackend`.)
