# 狀態:較早之歷輪紀錄

本檔由 `sgud/state/state.md` 抽出(只搬移、未改寫),依原順序;現況以 `state.md` 與規則帳本為準,各段內「待辦」「未提交」等字樣為該輪當時之狀態.

## 近期進度(2026-12-15 pl207〔任務 20261215170300〕: 伺服器日誌(srLog)內容依跨套件規格 D6 整理、自寫遮罩函數退場改用 wsemi 共用函數; 修正輪＝單輪,未發布,待主控複審與全套)

> 報告 `pl207-修正報告.md`(主控任務 20261215170300 之 agent-out); 帳本 R-LOG-01／R-LOG-02／R-LOG-03(`rulebook_security_diag.md`)、ADR-053(`spec/設計要點與取捨.md`; 取代 ADR-023／040／045／046／047／051 中與 log 內容有關之敘述, 各舊則已加註); 回饋 `sgud/feedback/feedback.md` 第 18～20 列.

- **現況(完成)**:
  - **自寫遮罩退場**: 刪除 `server/maskLog.mjs`、`server/maskRaw.mjs` 與其測試(`unit-maskLog`、`unit-maskRaw`、`api-maskRaw`、`tools/maskRawChild`); 日誌內容之單一處理點為 `server/srLog.mjs`(`logText`、`logResKey`、`logMsgKey` 與選項 `LOG_TEXT_OPT`、`LOG_ERR_OPT`, 皆由 ≥2 個 wsemi 函數加本套件固定選項組成, 非轉手包裝); 其餘站點直接引用 wsemi `maskDiagToken`／`maskDiagText`／`maskDiagCtrl`／`maskDiagHttpUrl`／`getDiagBriefErr`／`getDiagShape`; 自 procCore／syncCore／writeWithCascade／createRouteResult 移除 `secrets` 參數. 退場 Grep(src、server、test、toolg、根目錄腳本)程式碼 0 處(測試內之註解與守門之字面值為歷史說明或反向斷言).
  - **日誌內容(D6)**: 114 個 srLog 站點逐站判定(表在報告): `raw`／`rawRestore` 改 `err`／`errRestore`(`getDiagBriefErr` 摘要, 資料庫錯誤給 `codes`、`nested`); procCore 重複列之 `value` 移除(只寫欄位名 `key` 與列號 `row`); 請求端字串(`from`、IP、`origin`、`referer`、`keyTable`、資料通道之 `userId`／`tableName`／`methodName`)經 `logText`(單行化、256 字元; 陣列與物件只給形狀); 結果鍵經形狀檢查(`RE_RES_KEY`)才照記; init 與連線閘之 msg 改摘要或固定鍵; `fun-staLogs` 不再帶 `err`; cascadeWrite 之 `holder`(固定表名)原文, 引用端列主鍵(`maskId`/`holderIds` 為補償還原之拒絕值契約 RW-722/723/728/729, 與 log 無關)不寫.
  - **統計**: 只依 `event` 與 `time`(R-STA-01), 事件名一個未改; `unit-srLogStats` 驗新舊 log 混存之計數相同.
  - **守門與測試**: `test/tools/srLogArgsScan.mjs`(與 w-web-sso 逐字相同)＋`unit-srLogArgsGuard`(站點數釘住、盲點自測、植入違規轉紅); 真寫入: `unit-srLogWrite`(SW-001～015)、`api-srlog-noleak`(子行程真後端＋marker 檔故障注入, 埠 8563; LC-004 豁免已登記於 `unit-e2e-lifecycle` 之 `ISOLATED_NO_WRITE`)、`unit-consoleMask`(console 權杖行接線).
  - **README**: 新節〈伺服器日誌(srLog): 寫入內容、保留與殘餘風險〉與 Upgrade Notes 第一則.
- **驗證**: 見報告(變異驗證以鏡像根＋單點變異 24 項, 全被行為測試或守門殺死; 非 e2e 全套結果與外審見報告). `mutcheck` 只變異 `src/`, 本輪改動在 `server/` 與 `test/`, 故不適用(回饋第 19 列).
- **未做／已知限制**: ①e2e 本輪不跑(主控於發布後跟跑); ②殘餘風險(寫入 README): 結果鍵之形狀檢查通過者照記(英數字與 `_ . : - [ ]` 組成之上游字串, 若夾帶資料值而形狀恰符則會入檔)、`/api/getPermUserInfor` 之查詢參數 `userId`(`mappingBy` 為 id 時為外部使用者 id, 為 email／name 時為內部 id)為請求端字串, 單行化限長後原文落檔、保留期由專案方負責; ③`db/wperm/*/data.mdb`、`lock.mdb` 為測試與服務啟動所改寫之受版控檔, 不還原.
- **待辦**: 主控複審並隨全庫連動發布; 發布後 e2e 跟跑.

## 近期進度(2026-11-26 m667c3〔任務 20261126180310, 排程第 667 項 w-web-perm 部分〕: wsemi 1.9.80 列舉函數第 2 參數改 `opt`, 統計日誌掃描明給 `{ levelLimit: 1 }`; 修正輪＝單輪,未發布,待主控複審)

> 報告 `m667c3-修正報告.md`(主控任務 20261126180310 之 agent-out); 帳本 R-FS-LEVEL-01(`rulebook_mechanism.md`)、e2e 對照表新增一列(`rulebook_testscope_expand.md`); 回饋 `sgud/feedback/feedback.md` 第 16～17 列.

- **現況(完成)**:
  - **依賴**: `wsemi ^1.9.80`(實裝 1.9.80); 另升自有套件至最新: `w-data-collector ^1.0.83`、`w-syslog ^1.0.71`、`w-package-tools ^1.1.32`. 未改 `version`(1.1.71)、`script.txt`、`dist/`、`docs/`、`test/pics`.
  - **R-FS-LEVEL-01**: 本庫呼叫列舉函數 3 處(皆 `fsTreeFolder`, 原省略第 2 參數＝第 1 層): `server/staLogs/staLogsCore.mjs:125`(src)、`test/staLogs-golden/legacy/staEvent.mjs:45` 與 `staEventTable.mjs:31`(test, golden 產生器)改 `{ levelLimit: 1 }`, 語意不變; 重盤(含 md、範例、JSDoc)0 處舊形; 本庫無 `g*.mjs`／README 之用法.
  - **測試**: 無新增測試——src 站點之層數語意已由 `unit-staEvent-golden` GOLD-020 守護; 變異(鏡像根)「省略 opt」「`levelLimit: 2`」皆使該案轉紅(不變異之對照 12 passing／0 failing). legacy 站點以鏡像根重產 `expected.json`, sha256 與版控內相同.
- **全套(凍結碼, 主控 `tools/full-suite.mjs <套件根>`, 2026-11-26 20:17 起, 牆鐘約 48 分; 日誌 主控 `tmp/suites/w-web-perm-20261126-201745.*`)**: **GREEN**——`rest` 段 5113 passing／0 failing／2 pending(RA-036e 既有略過＋PR-001〔全套 rest 段內 api 後端占著 11006 而 skip, 同 wp309〕)16 分; `e2e` 段 415 passing／0 failing／0 pending 31.2 分; 合計 5528 passing(與前一輪相同); **`test/pics` 變動 0、`./testPending/` 無新增(1028 不變)、`dist/`／`docs/` 無變動、`[baseline-headroom]` 0**, 即既有標準圖 0 張改變. 本輪只跑一次(派工只跑一次於凍結碼; 全域 §9.3「連跑 5 次、另一配置再跑」未做).
- **未做／已知限制**: ①`legacy/` 之夾具無子資料夾, 其層數語意無測試鑑別力(只證重產等價); ②`package.json` 因 npm 改寫而於檔尾多一換行(原無), 其餘僅四個自有套件之版本號.
- **待辦**: 主控複審並隨全庫連動發布.

## 近期進度(2026-11-24 twp3〔任務 20261124014253, 排程第 609 項 w-web-perm 部分〕: `src/plugins/mShare.mjs` 之本地 `nameOfErr` 與 `(typeof …)` 字面值改用 wsemi `getDiagBriefErr`／`getDiagShape`, 本地型別／錯誤摘要函數盤點; 修正輪＝單輪,未發布,待主控複審)

> 報告 `dnow/20261124014253/agent-out/twp3-修正報告.md`(證據 `…\twp3-evidence\` 與本庫 `spec/evidence/twp3-20261124/`); 帳本 R-CONSOLE-NOVAL-03(`rulebook_security_diag.md`)、e2e 對照表新增一列(`rulebook_testscope_expand.md`); ADR-052; 回饋 `sgud/feedback/feedback.md` 第 13～15 列.

- **現況(完成)**:
  - **609**: `nameOfErr` 刪除; `cvStrToArr` 兩行 console 改 `getDiagShape(c|kp, { keys: false })`／`getDiagBriefErr(err)`(輸出 `cvStrToArr: JSON5.parse failed (string) { errType: 'SyntaxError' }`; 修前 `… (typeof string) SyntaxError`); 授權值之鍵為群組／權限／規則名稱(資料), 故型別標示用 `{ keys: false }`(物件 `(object)`、陣列 `(array, length=N)`); 被植入識別字之 `err.name` 不再印出(修前原樣印出, 實測). JSDoc 與 README 之 `error` 事件範例改 `getDiagBriefErr(err)`(含匯入行). **本套件 console 用途之本地型別／錯誤摘要函數已無**; 非 console 用途保留(以 DLS-013 釘住「錯誤類別名稱擷取」之檔集合): `server/wrapInjected.mjs` `describeUpstream`(srLog 之 `upstreamName`)、`src/fetchJson.mjs` `errDesc`(SDK reject 之 `message` 契約); 另 `maskTok`／`maskUrl` 之 `(${typeof x})`(M 契約)、`safeCtl`(私有)、`server/WWebPerm.mjs` 六站原生 `typeof` 單字輸出依主控已定不改. 全表見 ADR-052 與報告 1.2.
  - 掃描器 `test/tools/srcScan.mjs` 預設允許呼叫移除 `nameOfErr`; SITE-NV-005 移除 `err && err.name`.
- **新增／改寫測試**: 新 `test/unit-diagLocalSummary.test.mjs`(11 案: DLS-001／001b／002／003a～e 以真函數 `getUserRules` 收集 console 輸出——識別值植入授權字串、其鍵、錯誤文字、被植入之 `err.name` 與白名單外代碼; 防禦分支 DLS-003 以鏡像根〔`test/_tmp/diagLocalSummary/`, `mShare.mjs` 與 `src/js/` 逐字複本, 只把 `cvKpToArr` 換成必拋之替身〕強制進入; DLS-010／011／013 靜態); `unit-consoleNoValues` SITE-NV-005／007、`api-consoleNoValues` CNV-007(整行字樣)、`test/tools/srcScan.mjs`.
- **驗證**: 修前紅(HEAD 鏡像根＋新測試: unit 13 紅＋api CNV-007 紅; 鏡像另有 1 個人為紅〔CNVF-003 於無 `node_modules` 之鏡像根〕不計); 修後綠; **變異 20 項全擊殺, 全部還原且 sha256 回驗相同**; eslint 新增 0(既有 20 筆不動); 新建置(`vue-cli-service build --dest` 至暫存夾, 暫時覆蓋 `dist/` 後以備份還原並雜湊回驗)跑 `e2e-init` 20 案全綠, 標準圖 0 張改變; 新建置 bundle 含新碼(`{keys:!1}`)而 HEAD 之 `dist/` 仍為舊碼(`"(typeof "` 字面值), `dist/`、`docs/` 於發布時重建.
  - **全套(凍結碼, `node tools/full-suite.mjs <套件根>`, 2026-11-24 02:04 起, 牆鐘約 48 分; 日誌 `tmp/suites/w-web-perm-20261124-020448.*`)**: **GREEN**——`rest` 段 5113 passing／0 failing／2 pending(RA-036e 既有略過＋PR-001〔全套 rest 段內 api 後端占著 11006 而 skip, 同 wp309〕)14.8 分; `e2e` 段 5 組 415 passing／0 failing／0 pending(組 0: 119 案 31.8 分、組 1: 92 案、組 2: 90 案、組 3: 62 案、組 4: 52 案, 共 32.2 分); 合計 5528 passing; **`test/pics` 變動 0、`./testPending/` 無新增(1028 不變)、`dist/`／`docs/` 無變動、`[baseline-headroom]` 0**, 即既有標準圖 0 張改變.
- **未做／已知限制／待裁示**: ①授權值之型別標示用 `{ keys: false }` 為本輪自行決定(可否決; 改預設則三處去第二引數); ②`wrapInjected.describeUpstream`／`fetchJson.errDesc` 之名稱形狀 `^[A-Za-z]{1,40}$` 仍比 `getDiagBriefErr` 寬(持久日誌欄位／SDK reject 契約), 是否與 w-web-sso、w-web-api 同輪收斂為白名單詞彙(契約變更)待主控裁示(回饋第 14 列); ③鏡像根之人為紅(回饋第 15 列); ④`dist/`、`docs/` 為建置產物, 發布時重建(本輪未建; 以 `apiBaseUrl` 開頁之 e2e 案例〔僅 `e2e-init`〕讀 `dist/`, 見 `rulebook_testscope.md`); ⑤全域測試規範 §9.3「全套連跑 5 次、另一配置再跑」未做(派工只跑一次於凍結碼).
- **待辦**: ⓪主控複審並隨全庫連動發布(README 小節標題為 Unreleased, 版號由主控定); ①裁示上列①②; ②(承 twp2 待辦③)`staTable`(`opt.timeNow`)未做範圍檢測仍待.
