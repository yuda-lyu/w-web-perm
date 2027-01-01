# 規則帳本:統計資訊之輸出上界與入口檢測

本檔由 `rulebook_mechanism.md` 於 2026-12-26 續拆(只搬移,標題與內容不變),索引見 `rulebook.md`.內文之「本檔」「上節」「下表」等為拆分前之說法.

## 統計資訊之輸出上界(2026-11-03, Gitea #57, ADR-048; 主控任務 20261103123942 pm57; 同型 w-web-api #58〔R-STA-FUTURE-01〕、w-web-sso #56)

軸: 紀錄時間相對「現在所屬桶」(早於窗起點 / 窗內較早 / 現在所屬桶 ≤ 現在 / 現在所屬桶 > 現在 / 下一桶第 1 毫秒 / 同日較晚小時 / 隔日 / +3 天〜+300 天 / 荒謬值〔年份 ≥ 10000、Date 上限、超出上限〕) × 粒度(hr、day) × 路徑(core 直呼、worker 版、快取開／關、`timeNow` 後移／退回) × 紀錄所在檔(ISO 同時段檔、ISO 未來檔、非 ISO 檔).

- **R-STA-FUTURE-01 `staEvent` 之桶輸出以「現在所屬桶」(`genPlan` 之 `kpTime` 最末桶)為上界, 晚於它之資料桶不輸出; 上界為桶非時刻; 只在輸出層(`buildOutput`)過濾, 掃描與檔級快取不動**: 紀錄 `time` 取寫入當下之真實時鐘, 統計之「現在」可由 `opt.timeNow` 或假時鐘釘住(時鐘回撥亦然), 兩者不一致時輸出若含未來桶, 圖表多出未來刻度並主導 Y 軸, 前端「最近 N 小時」(取陣列末端)位移. 規則:
  1. `buildOutput(merged, kpTime, labelEnd)`: 窗內桶補零, 資料桶標籤晚於 `labelEnd` 者 `continue`; `labelEnd` 由 `genPlan` 回傳(`plan.labelEnd = now.startOf(unit).format(fmt)`, 窗非空時即 `kpTime` 最末桶), `run` 傳入; 第三參數未給時取 `kpTime` 最末桶. **上界不得只取 `kpTime` 末項**: `timeLength` 為負時窗起點在未來、`kpTime` 為空(`genPlan` 會產生空 `kpTime`), 只取末項則上界失效、未來桶仍輸出(FB-4-empty-window; 變異 M16). 判定函數 `isLaterLabel(label, labelEnd)` ＝ `label.length > labelEnd.length || label > labelEnd`(標籤定寬, 字典序即時間序; 年份 ≥ 10000 之標籤較長但字典序反小於 `2026-…`, 故先比長度; `'Invalid Date'` 字典序大於數字開頭); `kpTime` 為空且未給 `labelEnd`(僅直接呼叫)才以 `null` 顯式表達「不設上界」.
  2. 現在所屬桶內晚於現在之紀錄照計(FB-2); 同一筆紀錄於 hr 與 day 之歸屬可不同(以各自之桶判定, FB-1).
  3. **不得**把過濾放進掃描(`scanFile`)或快取前(`kpCache` 之彙總與 `timeNow` 無關): `timeNow` 後移至紀錄之後時該桶須出現(FB-3; 變異 M11 抓此錯誤層級).
  4. **不得為「對齊改造前實作」而恢復聯集**: 原註解「對齊原 merge({}, kpTime, gsLog)」是重構時連同缺陷保留之舊行為, 非規格(ADR-048 查證).
  5. `getStaEventTable`(`scanTableFiles` 以 `dh < 0` 略過未來時間)不受影響; 其「未來 30 分鐘 dh 取整為 0 仍計入」為改造前原語意(golden GOLD-002 守護), 與本規則無涉.
- **站點盤點(2026-11-03; 指令: `rg -n "buildOutput|kpTime|genPlan|labeler|createBucketLabeler|timeNow" server src test --glob '!test/staLogs-golden/legacy/**'`)**:

| 站點 | 輸出或使用未來桶? | 處置 |
|---|---|---|
| `staLogsCore.mjs:buildOutput` | 是(唯一輸出點) | **已修**(`isLaterLabel` 上界) |
| `staLogsCore.mjs:genPlan`(`kpTime`、`tEnd = now.startOf(unit)`) | 否(止於現在所屬桶, 為上界來源) | **增回傳 `labelEnd = tEnd.format(fmt)`**(窗為空時 `kpTime` 為空, 上界不得取自 `kpTime`); 變異 M12、M14、M15 被抓 |
| `staLogsCore.mjs:run`(呼叫 `buildOutput`) | 否 | **傳入 `plan.labelEnd`**(變異 M16: 不傳則窗為空時上界失效) |
| `staLogsCore.mjs:scanFile`／`scanFiles`／`run`／`mergeAgg`／檔級快取 | 掃描只有下界, 彙總含未來桶 | **刻意不動**(過濾只在輸出層; FB-3; M11) |
| `staLogsCore.callWorker.mjs`／`staLogsCore.shellWorker.mjs`／`staEvent.mjs`／`staEvent.callWorker.mjs` | 只回彙總或薄殼, 輸出仍經 `buildOutput` | 不動; FB-1-worker 驗 worker 路徑 |
| `staLogsCore.mjs:scanTableFiles`／`staTable`／`staEventTable*` | 已略過未來時間(`dh < 0`) | 不動(語意不同, 見規則 5) |
| `filterVpfsByWindow.mjs` | 檔名層只剔窗前檔(下界); 未來檔名照開 | 不動(由輸出層過濾; FB-1 含未來檔名與同時段檔內之未來紀錄) |
| `procStaInfor.mjs`(`getStaEvent`) | 非 mock 不傳 `timeNow`, 用真實現在; mock 為固定資料集(48 桶 2025-01-01 起), 不經 `staLogsCore` | 不動 |
| `src/components/LayoutContentStaInfor.vue`(事件圖、`allEvents`、`resampledData`、統計表) | 消費端, 不產生桶 | 不動(契約單一擁有者在後端) |
| 測試資產: `test/staLogs-golden/expected.json`、`unit-staEvent-golden` GOLD-001 | 凍入 `future-30m`(hr 13 時桶)、`future-1d`(hr、day 各 1 列) | **已改**: 產生器 `gen-expected.mjs` 之 `dropFuture` 剔除 hr 2 列、day 1 列(逐筆同 HEAD, 見 ADR-048); GOLD-001 增未來桶與最末列斷言 |
| `test/staLogs-golden/legacy/staEvent.mjs`(改造前實作) | 無上界 | 不動(非 production; 檔頭規定不改其語意) |
| e2e(`e2e-stainfor`、`e2e-layout`、`e2e-init` E2E-003)與 `test/pics/**` | 皆 `staEventMock` 固定資料集, 不經 `staLogsCore` | 標準圖 0 張重產 |

- **守護**: `test/unit-staLogs-futureBucket.test.mjs`(53 案: FB-1 16、FB-2 4、FB-3 3、FB-4 6〔最末列 2、`genPlan.labelEnd` 2、窗為空 2〕、FB-5 24〔3 seed × hr／day × `timeLength` -1／0／1／7〕; 環境變數 `STALOGS_CORE_MODULE` 可指向另一份副本供「修前紅」與變異重跑)、`test/unit-staEvent-golden.test.mjs` GOLD-001. 狀態: 已落實(2026-11-03). 重跑變異／差異比對: 見 ADR-048 與 `sgud/exp/experience.md` 同日條.

## 統計之 timeLength 入口檢測(2026-11-23 twp1, 排程第 301 項, R-STA-TIMELENGTH-01, ADR-050; 規格 `dspec/輸入參數之檢測機制.md`; 比照 w-web-api `staLogsCore.mjs` 之 `errTimeLengthInvalid`)

軸: timeLength 之值(有效: 0、1、7、30、3650、數字字串 `'7'`／`' 7 '`／`'1e1'`／`'+7'`; 無效: `NaN`、`±Infinity`、負數、小數、3651、`100000`、`1e20`、`'abc'`、`''`、空白、`'0x10'`、`'Infinity'`、`'7.5'`、`null`、布林、物件、陣列、`7n`、Symbol、包裝物件、函數、已撤銷之 Proxy、`Date`) × 入口層(`genPlan`、`staLogs`、`staEvent`、`staEvent.callWorker`、`procStaInfor.getStaEvent`〔kpFunExt 之下層〕、mock 模式) × `opt.timeNow`(`NaN`、`±Infinity`、`1e300`、`-1e300`、字串).

- **R-STA-TIMELENGTH-01 `timeLength` 為必須參數, 於入口檢測(N2 非負整數 0～3650, 數字字串收下並以轉換值為準 K4), 無效 reject 固定鍵 `errTimeLengthInvalid`(不回顯值 K9)**: 修前之 `NaN`、`±Infinity`、`'abc'`、`{}`、`1e20`、`-1e9` 使 `genPlan` 之 `while (!tCurr.isAfter(tEnd))` 為同步無窮迴圈(dayjs 對之回 Invalid Date, `isAfter` 恆為 false; 佔死主執行緒, 整個後端停止回應), `100000` 等過大之有效值建出數百萬筆 `kpTime` 而長時間阻塞; w-web-sso 之同名核心同形(2026-11-23 唯讀核對, 未改). 規則:
  1. 單一擁有者 `staLogsCore.mjs:parseTimeLength(v)`(wsemi `iseint(v, { min: 0, max: MAX_TIME_LENGTH_DAY })` 判定, `MAX_TIME_LENGTH_DAY = 3650` 同 w-web-api): 有效回轉換後 number, 無效回 `null`, 永不拋錯(讀取即拋之值亦回 `null`).
  2. `genPlan` 第一個動作即 `parseTimeLength`, 先於 `now.subtract` 與 `kpTime` 迴圈; 無效同步 `throw new Error('errTimeLengthInvalid')`; `staLogs()`(回傳 Promise)轉為 `Promise.reject('errTimeLengthInvalid')`(字串鍵, 不同步 throw); single-flight 之鍵全用轉換後之值: `[fdLog, plan.timeLength, plan.timeInterval, plan.timeNowPinned ? plan.timeNow : null]`(`7` 與 `'7'` 同一 promise; **2026-11-23 twp2, 排程第 603 項, ADR-051**: `opt.timeNow` 不再以原值入鍵——`genPlan` 回傳 `timeNowPinned`〔= 第 4 點之採用判準〕與採用後之毫秒時刻 `timeNow`, 被採用者以該毫秒時刻入鍵〔小數毫秒與整毫秒同一 promise, 不同時刻不併〕, 被視為未給者〔範圍外、非數字、非原始值〕與未給同為 `null`〔同一 promise〕; 修前原值 JSON 序列化使 `1e300`、`-1`、2100 年之後、`±8.64e15`、數字字串、布林、物件、`Date` 與未給不同鍵, 且 `BigInt`、循環物件、已撤銷之 Proxy 使 `staLogs` 同步拋 `TypeError`). 守護 TL-004d(24 案)與 TL-006b.
  3. `procStaInfor.getStaEvent`(kpFunExt `getStaEvent` 唯一轉交處)第一個動作即 `parseTimeLength`, 先於快取鍵、mock 與掃描; 無效 reject `errTimeLengthInvalid`(不轉成 `cannotGetStaEvent`, 該鍵保留給掃描失敗); 快取鍵與轉交下游皆用轉換後之 `nDay`.
  4. `opt.timeNow`(測試掛鉤, 資料通道不可達)須為 `typeof number` 且 `TIME_NOW_MIN(0 = 1970-01-01)` ≤ 值 ≤ `TIME_NOW_MAX(4102444800000 = 2100-01-01)`; 範圍外(`NaN`、`±Infinity`、Date 之極值 ±8.64e15、負 epoch)視為未給改用現在(規格 K3), 否則同樣使 `kpTime` 迴圈無窮. **不可只檢 `dayjs(timeNow).isValid()`**: `timeNow` 為 `8.64e15`／`-8.64e15` 時本身為有效 Date, 其後 `subtract(nDay)`／逐桶 `add(1, unit)` 才溢位成 Invalid Date(2026-11-23 獨立複審實測; 首版只檢 isValid 即漏此二值).
  5. 語系鍵 `errTimeLengthInvalid` 於 `server/procLang.mjs`(eng `Invalid time length`／cht `時間長度無效`; 同 w-web-api).
  6. **與 R-STA-FUTURE-01 之關係**: 原 `timeLength` 為負時窗為空(`kpTime` 為空)而上界仍有效(FB-4-empty-window、FB-5 之 -1)——負值改於入口被拒, 該二測試改為「負值被拒」(FB-4-negative-rejected)與 `timeLength ∈ {0, 1, 7}`; `buildOutput` 之「`kpTime` 為空時上界取 `labelEnd`」仍由 FB-1-buildOutput 直測守護(`genPlan` 仍自 `tEnd` 取 `labelEnd`, 不依賴 `kpTime` 非空).
- **站點全集(2026-11-23; 指令: `rg -n "timeLength" server --glob '*.mjs'`, 另以 TL-006a 釘住檔案全集)**: `WWebPerm.mjs`(kpFunExt `getStaEvent`: 只轉交 `psi.getStaEvent`, 遠端唯一入口)→ `procStaInfor.mjs`(檢測)→ `staLogs/staEvent.callWorker.mjs`／`staLogsCore.callWorker.mjs`／`staEvent.mjs`(轉交)→ `staLogs/staLogsCore.mjs`(`genPlan` 檢測; 核心); `staEventTable` 無 `timeLength`. 全數已覆蓋.
- **測試**: `unit-staLogs-timeLength`(TL-001 判準全表; TL-002 無效 33 種 × 6 層〔子行程加逾時, 修前同步無窮迴圈之候選被逾時終止〕; TL-003 有效 11 種 × 層; TL-004 single-flight 同鍵; TL-004d single-flight 之 `timeNow` 部分〔被採用者同毫秒併、不同時刻與未給不併、兩端邊界、被視為未給者 21 種與未給同一 promise 且不同步拋錯、結果層〕; TL-005 `timeNow` 範圍外 13 種〔含 Date 極值〕退回現在＋範圍內 2 種〔epoch 0、2100-01-01〕照常採用; TL-006 站點不變式 a～d)＋`test/tools/timeLengthChild.mjs`; `api-staEventTimeLength`(真後端, 遠端 RPC); 既有 `unit-staLogs-futureBucket`(FB-4／FB-5 依本節第 6 點更改)、`unit-staEvent`、`unit-staEvent-golden`.
- **不得**: 以 `Number()`／`parseInt`／`+v` 轉換 `timeLength` 後再判斷(`Number('')`、`Number(null)`、`Number([7])` 皆非有效輸入之轉換結果); 於 `kpTime` 迴圈內才檢查; 放寬上限而不處理 `kpTime` 長度(timeLength×24 筆之陣列)。

## 事件統計表之時窗(2027-01-01, R-STA-WINDOW-01)

- **各欄為往前推剛好 N 小時**: 「最近1小時／4小時／8小時／1日」計入經過時間未滿 1／4／8／24 小時之紀錄, 恰滿者不計. 實作 `staLogsCore.mjs:scanTableFiles` 以捨去小數後之時數判 `< N`; 寫成 `<= N` 會多算一小時(每 10 分鐘 1 筆時, 最近 1 小時得 12 而非 6).
- 欄為包含關係, 各欄獨立累計; 晚於現在 1 小時以上者不計(未滿 1 小時者取整為 0 而計入, 沿用原行為).
- 開檔範圍仍取 25 小時: 檔名只到小時, 跨整點寫入之列可能落在前一小時之檔.
- **測試**: `unit-staEvent` UNIT-003、UNIT-007(逐欄兩側邊界); `unit-staEvent-golden` GOLD-002(與獨立實作比對). `test/staLogs-golden/expected.json` 由 `gen-expected.mjs` 以改造前實作並把時鐘撥快 1 小時產出統計表部分, 不手改.
