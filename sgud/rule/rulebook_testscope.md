# 規則帳本:改動範圍 → e2e 檔對照(中間輪選測)

本檔為 `sgud/rule/rulebook.md` 之分冊(2026-10-22 主控依使用者指示自原 312KB 之帳本依類型分拆;節之標題與內容不變).索引與其他分冊見 `rulebook.md`.

本檔於 2026-12-26 續拆為 `rulebook_testscope.md`(本檔)、`rulebook_testscope_map.md`(只搬移,標題與內容不變);各條所在之檔見 `rulebook.md` 之索引,或以條號 Grep 本資料夾.

本檔於 2026-12-30 續拆為 `rulebook_testscope.md`(本檔)、`rulebook_testscope_expand.md`(只搬移,標題與內容不變);各條所在之檔見 `rulebook.md` 之索引,或以條號 Grep 本資料夾.

## R-TEST-SCOPE-01 改動範圍 → e2e 檔對照表(2026-10-22 run06; 來源: 主控第 12 條「中間輪只跑受影響之測試」)

本節之 〈表三 擴大條件〉、〈縮減集之 --grep 指令〉 已分冊,所在之檔見 `rulebook.md` 之索引.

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
