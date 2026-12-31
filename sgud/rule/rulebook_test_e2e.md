# 規則帳本:e2e 之執行

本檔由 `rulebook_test.md` 於 2026-12-26 續拆(只搬移,標題與內容不變),索引見 `rulebook.md`.內文之「本檔」「上節」「下表」等為拆分前之說法.

## e2e 分組多開(2026-11-04 wp302〔任務 20261104071854〕, 排程第 302、275 項; 主控工具 `<主控根>/tools/full-suite.mjs`, 套件 `w-package-tools-e2e` 1.0.20 之 `tools/shardE2e.mjs`, 規格見其 README §2.10、§2.11)

### R-E2E-SHARD-01 e2e 檔可在埠位移之臨時實例同時跑; 未設 `E2E_PORT_OFFSET` 時所有埠、設定與行為與導入前相同

- **規則**
  1. **基準埠只有一處定義**: `test/tools/e2ePorts.mjs` 之 `BACKEND_PORT = 11006`、`FRONTEND_PORT = 8090`(2026-11-05 wp309 自 `e2e-setup.mjs` 移入, 並於該處呼叫 `reserveE2ePorts`, 見 R-E2E-PORT-01; `e2e-setup.mjs`／`run-e2e-isolated.mjs` 皆自該檔匯入); 其餘組埠處(`apiBaseUrl`／`baseUrl`／`appUrl`、臨時設定之 `serverPort`、前端啟動埠、runner 殺埠、`vue.config.js` 之 proxy 目標)一律經 `resolveE2ePort(基準埠)`／`E2E_PORT_OFFSET`, **不做文字取代**. e2e 測試檔不寫死基準埠(經 `apiBaseUrl`／`baseUrl`).
  2. **未位移(未設、空字串、`0`)＝導入前**: `isPortShifted` 為 false 時 `genTempSettings` 之 overrides 原樣(臨時設定與 `settings.json` 逐鍵相同, 不多 `serverPort`)、`argsOf` 原樣、前端指令列同(`npm run serve -- --port 8090`)、`vue.config.js` proxy 為 `http://localhost:11006`. `npm test` 指令不改.
  3. **位移時後端改讀帶實際埠之臨時設定**: `srv.mjs` 之 `serverPort` 只能由 settings 決定(環境變數與命令列都不能覆寫), 故首次啟動與每次 `restartBackend('./settings.json', …)` 皆經 `argsOf` 改為 `genTempSettings({})`(含 `serverPort`); 測試檔經 `genTempSettings(overrides)` 產生者已含實際埠, 原樣傳. `genTempSettings` 為具名函式匯出(原為 `export { genTempSettings }`), 簽章不變.
  4. **前端以 `createServiceManager` 傳入之實際埠 `port` 啟動**(原寫死 `FRONTEND_PORT`); dev server 繼承 `E2E_PORT_OFFSET`, `vue.config.js` 之 proxy 目標為 `11006 ＋ 位移`(未設為 11006).
  5. **位移量格式錯誤即拋錯**(`abc`、`-100`、`1.5`、超過 65535), 不靜默沿用基準埠(沿用即連到他實例).
  6. **不設 `officialOnly`**: 14 個 e2e 檔之期望值與標準圖不含主機與埠字面(e2e 檔可執行碼對 `11006|8090` 零命中; 需要網址者皆由 `apiBaseUrl`／`baseUrl` 衍生, 如 `e2e-init` 之 `urlRedirect: ${apiBaseUrl}/__e2e-redirect-…`); 位移實例產出與正式實例逐位元相同之證據: `pemis` 流程 48 張兩邊各產到隔離目錄, `compareImageDirs` 48／48 位元組相同(`<evidence>/eqv-pemis-compare.json`). 日後新增 e2e 檔若畫面或期望值含主機與埠, 須列 `officialOnly`.
  7. **`killForeignOnRestart: true` 維持**(專案明文例外, CLAUDE.md): 埠已隨實例位移, 只殺本實例之後端埠, 不及正式 11006 與他實例; `killOwnSrvProcesses` 以實例自身 `SRV_PATH`(絕對路徑)比對命令列, 不殺他實例之後端. 〔2026-11-05 wp309 更新: 下殺改只動「身分已確認屬本實例」者, 見 R-E2E-PORT-01 規則 3、4; `killOwnSrvProcesses` 另不殺監聽他埠者〕
  8. **排程第 275 項: `test/` 與 `test/tools/` 下每個 `child_process` 呼叫(`spawn`／`spawnSync`／`execSync`／`execFileSync`)皆帶 `windowsHide: true`**(本機有人使用, 啟動服務與測試子行程不得彈出視窗); 補齊後 `test/` 與 `test/tools/` 共 16 檔 38 個呼叫全帶(含 `e2e-setup.mjs` 4 處、新測試檔 3 處、導入前已帶者 7 處; 本輪新補 12 檔 24 處〔19 項置換〕, 為 `seedChild`／`runChild` 與 api／unit 檔).
  9. **非 e2e 檔不在多開內**: `api-*` 與 `unit-*` 用正式後端 11006 與固定埠(8549、8561～8564 等), 由 `full-suite` 之 `rest` 段在正式目錄單一 mocha 跑, 與 e2e 段**不同時**(兩段各自取鎖, e2e 段獨佔); ~~`api-callerIdentity` 寫死 `127.0.0.1:11006` 屬 api 層, 不改~~〔2026-11-05 wp309 更正: 單開自動換埠後, 後端可能在 11106 等位移埠, 寫死之 `127.0.0.1:11006` 會把權杖送到占用該埠之別人的服務, 已改 `${apiBaseUrl}`; api 層之固定監聽埠 8549、8561～8565 則列入 `e2ePorts.mjs` 之 `OTHER_TEST_PORTS`, 見 R-E2E-PORT-01〕.
- **全套跑法(本套件)**: `node <主控根>/tools/full-suite.mjs <套件根>`(內部自取鎖: `rest` 段 `--lock`、`e2e` 段 `--lock-exclusive`, 呼叫端不要再包鎖; 可能等鎖, 以 detached 啟動並分段等待). 離開碼 0 兩段皆綠, 1 任一段紅. 分組預覽 `node node_modules/w-package-tools-e2e/tools/shardE2e.mjs --plan`(不取鎖、不建立任何東西). 耗時寫回 `e2eShard.json`: 全套 e2e 段完成後取各檔耗時 `… shardE2e.mjs --update-durations`(只改 `durations` 欄, 見該段實測). 只跑 e2e 且標準圖不得變動: 工具只跑比對, 不寫標準圖(`E2E_REGEN=1`、`--baseline` 即拋錯). 單檔、單案、標準圖產製仍用原指令(`node test/e2e-<flow>.test.mjs --baseline …`, 正式實例).
- **等價驗證(首次, 2026-11-04)**: 流程 `pemis`(兩語系 48 張)在正式實例(11006／8090)與位移 100 之臨時實例(11106／8190)各以 `--baseline` 產到隔離目錄(`E2E_BASELINE_OUT_DIR`, 不動 `test/pics`), `compareImageDirs`: A 對 B 48 檔**位元組全相同**(`bytesEqual` 48、`equivalent` 48、`onlyInB` 0); 各對現行 `test/pics/pemis` 皆為 29 檔位元組相同、48 檔在容差內(19 檔 RGBA 相異但 pixelmatch 計數 0, A 與 B 完全相同之檔集, 屬與位移無關之既有漂移, 本輪未動標準圖). 手動實例依技能 `full-run-and-instances` §5.2 建、以套件 `removeE2eInstance` 移除(拆 2 個連結, `test/pics` 與 `node_modules` 快照回驗完好).
- **盤點指令**(可重跑, 期望值為 2026-11-04 實測):
  ```
  # 1) 基準埠字面(可執行碼): 期望 test/tools 恰 2 行(2026-11-05 起皆在 e2ePorts.mjs 之兩個常數; 原為 3 行), e2e-*.test.mjs 0 行; vue.config.js 1 行(11006 ＋ 位移)
  rg -n "\b(11006|8090)\b" test/tools/*.mjs vue.config.js
  rg -n "\b(11006|8090)\b" test/e2e-*.test.mjs        # 僅註解行(e2e-init 檔頭、e2e-layout／e2e-stainfor 之 why 註解)
  # 2) child_process 呼叫皆帶 windowsHide: 由 unit-e2ePortShift PS-007 以括號配對掃描(含 test/tools), 期望掃到 38 處(16 檔)、缺 0
  # 3) 分組計畫涵蓋全部 e2e 檔各一次: node node_modules/w-package-tools-e2e/tools/shardE2e.mjs --plan
  ```
- **測試**: `test/unit-e2ePortShift.test.mjs`(PS-001～PS-009: 未位移與導入前相同〔未設／空字串／`0` 三種〕、位移 100／400 之埠與臨時設定、`vue.config.js` proxy、格式錯誤拋錯 4 種、基準埠字面站點、`windowsHide` 站點、`e2eShard.json` 與 `--plan` 涵蓋). 全套 e2e 結果見 `sgud/state/state.md` 近期進度(2026-11-04: 第一次全套 e2e 413 案綠、牆鐘 36.1 分; 第二次〔實測 durations 分組〕之 e2e 段待補跑).

## e2e 單開自動換埠與只動本實例之下殺(2026-11-05 wp309〔任務 20261105000800〕, 排程第 309 項; 規格 `<主控根>/dspec/e2e埠與多套件同跑.md` E1～E8; 套件 `w-package-tools-e2e` >= 1.0.22 README §2.12 `reserveE2ePorts`; 本套件為第一個導入者, 作法當範本)

### R-E2E-PORT-01 基準埠被占用時整組自動位移且絕不下殺占用者; 沒有占用時埠、行為與標準圖皆與導入前相同

- **規則**
  1. **基準埠與保留只有一處**: `test/tools/e2ePorts.mjs`——`BACKEND_PORT = 11006`、`FRONTEND_PORT = 8090`、`OTHER_TEST_PORTS`、並於載入時一次 `reserveE2ePorts([BACKEND_PORT, FRONTEND_PORT], { avoid: OTHER_TEST_PORTS })`; `e2e-setup.mjs` 與 `run-e2e-isolated.mjs`(及 `spec/evidence/perm-run01-20261025/scripts/run-rest.mjs`)皆自該檔匯入(ES 模組先評估被匯入者, 故早於任何 `resolveE2ePort`／`createServiceManager`; 後於其呼叫即拋錯「保留前已取過實際埠」). 不另寫第二套解析: 位移仍經 `E2E_PORT_OFFSET`, 取埠處同 R-E2E-SHARD-01 規則 1.
  2. **三種來源**(`reservation.source`): `auto`＝未設 `E2E_PORT_OFFSET` 時自動選定(位移 0、100、200…逐一預約＋實際綁定 127.0.0.1／0.0.0.0／::／::1 驗證, 第一個全空閒者; 沒有占用時即基準埠且 `E2E_PORT_OFFSET` 維持未設); `pinned`＝手動設了 `E2E_PORT_OFFSET`(含 `0`)不換埠, 只預約與告警, **`E2E_PORT_OFFSET=0` 為「沿用本機已起之服務」逃生口**(此時 `restartBackend` 遇他人占用會拋錯, 不殺); `inherited`＝上層已保留(`E2E_PORT_HOLD`: 逐檔 runner 之子行程、`full-suite` 多開各組)沿用其位移, 不偵測.
  3. **下殺只動身分已確認屬本實例者**: `createServiceManager` 明確帶入 `reservation`(`e2e-setup.mjs`), `killForeignOnRestart: true` 保留但管理器改走 `reservation.killOwnListeners`(身分取自服務就緒後之 `noteOwn` 取樣); `run-e2e-isolated.mjs` 之 `killPortListeners` 已移除(`e2eLib.mjs` 不再轉出), 改 `killOwnBackend(strict)`: 每檔前遇非本實例之監聽者拋錯中止(免下一檔沿用別人之服務), 收尾只印出. 殘留: 上次被 `taskkill /F` 之行程所留預約, 下次開跑依其記下之身分回收(只殺身分相符者).
  4. **`killOwnSrvProcesses`(reseed／seedExtra 前殺殘留後端)收嚴並匯出**(`e2e-setup.mjs`): ①命令列比對本實例 `srv.mjs` 絕對路徑之完整字串——他套件、他多開實例(複本, 路徑不同)、前綴相近之 `i1`／`i10` 目錄皆不命中; ②命令列同路徑而「正在監聽非本實例後端埠」者不殺(同專案根之另一實例); ③取不到監聽表或表為空不殺; ④監聽判定不看狀態欄——本機 `netstat` 把監聽中之埠列成 `FIN_WAIT_1` 並漏列新起之監聽, `Get-NetTCPConnection` 之 `State` 為空(`-State Listen` 查無), 改取「`RemotePort -eq 0`」之列(同套件 `listenerPids`); 不可對單一 cmdlet 加 `-ErrorAction SilentlyContinue`(取表失敗會變成「全部視為未監聽而照殺」, 獨立審查所指).
  5. **測試碼無寫死 host:埠**: `api-callerIdentity.test.mjs` 之 `http://127.0.0.1:11006/api/getPerm` 改 `${apiBaseUrl}/api/getPerm`(位移後會把權杖送到占用 11006 之別人的服務; 原規則 R-E2E-SHARD-01 之 9 註「屬 api 層, 不改」已更正). `unit-fetchJson-sdk`／`unit-sdk-tokenSafety` 之 `127.0.0.1:1`／`:99999` 為刻意不可達之失敗案例用埠, `unit-consoleMask`／`unit-wrapInjected` 為字串資料, 皆非服務位址. 根目錄 `g_provide*.mjs` 之 `localhost:11006` 為手動開發同步腳本, 不屬測試碼與種子, 本輪未動.
  6. **api-／unit- 測試寫死之監聽埠** 8549(`wwebpermInitChild`)、8561(`api-ormDiag`)、8562(`unit-ormDiag`)、8563(`api-srlog-noleak`; 2026-12-15 pl207 起, 原 `api-maskRaw`)、8564／8565(`api-consoleNoValues`)列入 `OTHER_TEST_PORTS`(`avoid`); 現行基準埠以間距 100 位移, 實際埠恆以 06／90 結尾, 不會落在 85xx, 故 `avoid` 現為保險(日後改基準埠或間距才生效); 清單與實際寫死埠之一致由 PR-011 守護. 這些埠本身與他套件之撞埠(8561～8565 與 w-web-api; 規格 E8, 測試閘 `portGroups` 只列 8563)屬另案, 本輪不改.
  7. **畫面含埠(E7)**: 本套件無. 依據: 2026-11-04 盤點 570 張標準圖 0 含埠(`rulebook_test.md` R-E2E-SHARD-01 規則 6, pemis 48 張位元組全同); 靜態: `src/` 無任何元件渲染 origin／host／port(`store.hostname` 僅定義未使用; `main.js:41` 之 url 只供用戶端連線). 動態: 本輪以位移實例實跑 `e2e-init`、`e2e-layout` 比對全綠, 並以 `E2E_BASELINE_OUT_DIR` 產圖到隔離目錄, 基準埠與位移實例 12／12＋12／12 張位元組全同(`compareImageDirs`); 其餘 10 個有標準圖之流程(`test/pics` 共 12 個流程夾)未逐一驗位元組級. 日後新增 e2e 流程之畫面或期望值若含主機與埠, 須 `reserveE2ePorts(..., { baseOnly: true })` 或比對端 `overlayRegions` 覆蓋, 並於 `e2eShard.json` 列 `officialOnly`.
  8. **`CLAUDE.md`「服務 port 要點」之明文例外**(restartBackend 得殺佔用本專案後端 port 者)自 2026-11-05 起不再使用(改只殺本實例); 該段措辭是否改寫由使用者／主控裁示, 本輪未改 `CLAUDE.md`.
- **測試**: `test/unit-e2ePortReserve.test.mjs`(PR-001～PR-012 共 13 案; 與 `unit-e2ePortShift` 之 PS-001～PS-009 共 15 案合計 28 案; 占用情境以真實 http 監聽, 期望位移由「首個空閒位移」動態算出, 不因同一 mocha 行程內 api 後端占著 11006 而 skip); `unit-e2ePortShift` 之子行程設 `E2E_PORT_HOLD` 使位移量對應測試與本機占用無關.
- **瀏覽器安裝之時限與 dist 過期告警(2026-12-31 wp1901)**: e2e 檔起服務之 `before` 時限引用套件常數 `LAUNCH_HOOK_TIMEOUT_MS`, 安裝預算引用 `INSTALL_BUDGET_MS`(皆經 `test/tools/e2eLib.mjs` 轉出), 不寫死數值; `test/tools/e2e-setup.mjs` 於起服務前以 `warnDistStale` 告警「`dist/` 早於 `src/`」. 以別份建置換入 `dist/` 作對照者用 `test/tools/swapDist.mjs`(套件 `createDistGuard`: 換入前備份、還原後逐檔核對). 測試: `unit-swapDist` SD-001～SD-004.
- **盤點指令**(可重跑, 期望值為 2026-11-05 實測):
  ```
  # 1) 依埠或依名稱下殺: 期望 test/ 可執行碼 0 處 killPortListeners(PR-008); taskkill 僅對自己 spawn 之 child.pid 與 killOwnSrvProcesses
  rg -n "killPortListeners|Stop-Process|pkill|killall" test spec/evidence --glob "*.mjs"
  # 2) 測試碼寫死之 host:埠(e2e-／api-／tools): 期望 0(PR-010)
  rg -n "(localhost|127\.0\.0\.1):[0-9]{2,5}" test/e2e-*.test.mjs test/api-*.test.mjs test/tools
  # 3) 寫死之監聽埠: 期望恰 8549、8561～8565(PR-011)
  rg -n "\b(PORT|PORT_INIT|port|serverPort)\b\s*[:=]\s*[0-9]{4,5}\b" test
  ```

## openApp 開頁不預先造訪無 token 頁(2026-11-04 wp70〔任務 20261104193657〕; 來源: 主控 11-04 全連動多開全套第 0 組之 1 紅 `AF-038-delete-grup-counts [cht]`: `page.evaluate: Execution context was destroyed`, 堆疊 `openApp` ← `withPageLang`; log `<主控根>/tmp/testall/20261104-cascade5/w-web-perm-parts.e2e-out/group0.log`)

### R-TEST-OPENAPP-NOPREVISIT-01 e2e 開頁一律由「帶 token 之網址」進入; 不得先開無 token 之頁面, 再對它 `evaluate` 或做其他須該頁保持穩定之動作

- **根因(實測, 非推論)**: 無 token 之頁面不是靜態頁。`w-ui-loginout:login` 先 `delay(timeWaitAnimation=2000 ms)` 再判定無令牌(非 `isDev()`〔href 不含 `localhost`〕時直接拒), 走 `src/App.vue:loginError` → `window.location.href = urlRedirect`(**非 localhost 即時轉址**)。e2e 前端為 dev server(`npm run serve`), `public/index.html` 之 `{urlRedirect}` 佔位未被代換, 轉址目標成為相對路徑 `/%7BurlRedirect%7D`(同源, dev server 之 history fallback 回同一個 SPA), 頁面於 `login...` 後約 2.0 s 發出 `Page.frameRequestedNavigation`(reason `scriptInitiated`)並重載(實測 3 次: `login...` 後 2.00～2.02 s 發出、約 10 ms 後提交, 之後新頁面又開始 `login...`; 另以 14 s 長時間觀察: 5 次導覽、reason 皆 `scriptInitiated`、url 皆 `/%7BurlRedirect%7D`、間隔 2.65～2.72 s, 即**持續重複自我重載**)。舊 `openApp` 於 `goto(baseUrl)` 解決(DCL, 約在 `login...` 後 17～21 ms)後立即 `evaluate` 清 localStorage, 故 evaluate 須在約 2 s 內被處理, 否則與導覽提交相撞。**必要條件＝測試行程在 goto 解決後停滯 ≥ 約 2 s**(門檻即 `timeWaitAnimation`): 阻塞 node 事件迴圈 ≤1800 ms 時 9／9 綠、≥2300 ms 時 6／6 出現與事故逐字相同之錯誤; 自然 CPU 飽和(24 個空轉行程, openApp 拉長到 12～31 s)20／20 未重現, 事故當時停滯之來源(機器另有兩個 agent 裝套件與建置)未能證明, 只證明了「停滯 ≥2 s 即必然發生」。dev server 之 liveReload 非成因(5 次觀察, 無 token 與有 token 各至少 2 次: websocket 僅握手訊息〔`hot`／`liveReload`／`hash` 等〕, 導覽事件只有 `scriptInitiated` 一種, 無 `reload`)。
- **規則**
  1. `openApp` 之第一次(也是唯一一次)`goto` 即 `appUrl`(`/?token=sys`); 不先 `goto(baseUrl)`、不對無 token 頁 `evaluate`; 不以 `.catch(() => {})`、加長等待或重試處理導覽競爭(消除競爭本身)。
  2. **全新 `browser.newContext` 之 localStorage／cookie 本就是空的**, 清除無事可做(實測: 同一 browser 之 context A 寫入後, 另開 context B 同源讀取 `lsLen 0`、`storageState` 空)。`opts` 若日後帶 `storageState`(現無呼叫端), 須改於文件載入前以 `context.addInitScript` 處理, 不得回到先開頁後 evaluate。
  3. 只刪 `evaluate` 不夠: 保留「先 goto 無 token 頁」時, **第二次 `goto` 會被該頁之自發導覽打斷**(`page.goto: Navigation to "…/?token=sys" is interrupted by another navigation to "…/%7BurlRedirect%7D"`, 變異實測 6／6), 故預先造訪整段須移除。
  4. 帶 token 之頁面(登入成功)無任何自發導覽; 其後之等待用 `waitForFunction`(跨導覽安全), 不在 `goto` 與等待之間夾 `evaluate`。
  5. 成本: 不再有第一次造訪暖過之 HTTP 快取, 但實測耗時差異在雜訊內(未負載 `openApp` 均值: 舊版 5.5 s〔n=6〕、修正版 6.6 s〔n=3〕、只留 evaluate 之變異 5.6 s〔n=3〕; 24 個空轉行程負載: 舊版 19.2 s〔n=20〕、修正版 20.2 s〔n=10〕, 區間 12～32 s 重疊); 不影響標準圖(截圖在 `csLogin`＋`webInfor`＋`syncState` 就緒之後)。
- **站點全集與判準**(可重跑盤點見下; 2026-11-04 實測):

  | 站點 | 形態 | 判定 |
  |---|---|---|
  | `test/tools/e2e-setup.mjs:openApp`(各 e2e 檔 21 處呼叫, 另 `e2eExt.mjs` 1 處、`e2e-setup.mjs` 內 3 處) | 修前: 無 token 預先造訪＋evaluate | **已套**(本規則) |
  | `e2e-init.test.mjs` 87、113 | `page.route('**/api/**', 懸置)` 後帶 `?token=sys` | 不適用: 登入永不判定, 不會轉址; 其後先 `waitForFunction` 再 `evaluate` |
  | `e2e-init.test.mjs` 168、388 | 帶 `?token=sys` 真登入 | 已符合(本來就帶 token, 先 `waitForFunction`) |
  | `e2e-init.test.mjs` 349(E2E-006) | `localhost`(開發環境 60 s 延遲轉址) 下觀察被拒畫面 | **刻意不套**: 被測行為即拒絕登入畫面; 轉址在 60 s, 有 `Date.now()-t0 < 55000` 守門與先等回應再等狀態, 餘裕約 55 s(非 2 s 級) |
  | `e2e-init.test.mjs` 447(E2E-007) | 非系統管理者令牌: 停在 `csErrNotAdmin`、不轉址 | **刻意不套**: 「不轉址」是被測行為, `waitForTimeout(3000)` 後 `evaluate` 若遇轉址即為回歸(紅得有意義) |
  | `e2e-init.test.mjs` 526(E2E-008) | 部署方否決: 預期即時轉址 | 不適用: 以 `waitForURL` 等轉址, 無 `evaluate` |
  | `test/tools/probeOpenAppRace.mjs` 之 `openAppLegacy` | 舊版逐字副本 | **刻意保留**(負對照, 見驗證) |

- **盤點指令**(可重跑):
  ```
  # 1) 站點全集: 期望 e2e-setup.mjs 1 處(帶 appUrl)、e2e-init.test.mjs 7 處(皆帶 ?token=; 見上表)、probeOpenAppRace.mjs 5 處(舊版副本 2＋接縫 1＋fresh 段 2)
  rg -n "\.goto\(" test --glob "*.mjs"
  # 2) 清 localStorage 之 evaluate: 期望只剩 probeOpenAppRace.mjs 舊版副本 1 行(可執行碼), 其餘 0
  rg -n "localStorage\.clear" test --glob "*.mjs"
  # 3) 無 token 之 baseUrl 開頁: 期望只剩 probeOpenAppRace.mjs 舊版副本 1 行(其餘 0)
  rg -n "goto\(baseUrl" test --glob "*.mjs"
  ```
- **驗證指令**: `node <主控根>/tools/quiet-run.mjs --lock --name probe-openapp -- node test/tools/probeOpenAppRace.mjs`(自起後端與前端、約 2 分; 非測試案例, 不在 `npm test`)。三段: ①`real`(`e2e-setup.openApp`)於 stall 0／3000／6000 ms 各 2 次須全綠; ②`legacy`(舊版逐字副本; 負對照)stall 0 須綠、≥3000 須 `Execution context was destroyed`——**探針自檢**, 若 legacy 不再轉紅代表前提已變, 須重新查證, 不得當作通過; ③`fresh`: 新 context 同源儲存為空(含對照組)。離開碼 0＝三段皆符合。
- **變異測試**(2026-11-04, 阻塞 0／2300／3000 ms 各 3 次, 對修正處逐段加回舊寫法): 舊版全貌(預先造訪＋evaluate)阻塞 ≥2300 為 6／6 紅(`Execution context was destroyed`); 只加回預先造訪(不含 evaluate)6／6 紅(`goto … interrupted by another navigation`); 只加回 evaluate(不含預先造訪; 在空白頁執行, 無事可做)9／9 綠。證據: 任務資料夾 `agent-out/wp70-evidence/e5-mutant-*.json`。**對真正修正處之變異**: 暫時在 `e2e-setup.mjs:openApp` 加回舊的兩行(`goto(baseUrl)`＋`evaluate`), 隨附探針 `probeOpenAppRace.mjs` 之 `real` 於 stall 3000／6000 共 4／4 紅(`Execution context was destroyed`)、`RESULT FAIL (4)`、離開碼 1; 還原後檔案雜湊與變異前逐位元相同(`sha256 e054bff2…c90e`)、探針 `RESULT PASS`。
- **同形盤點(姊妹套件, 唯讀)**: w-web-task `openApp` 已於他處以同一成因修正(`fresh context 無殘留 token, 直接帶 ?token=sys`; 另保留 `waitForFunction` 遇 `Execution context was destroyed` 重試一次之防禦寫法); w-web-sso 有 26 處同形(`goto(baseUrl)`＋`localStorage.clear()`, 15 檔), 但其無 token 頁為登入表單, `src` 內僅 `mUI.mjs:368 goUrl` 一處寫 `location.href`(登入成功後), 無計時導覽, 非同一觸發; w-web-api 無同形(`goto` 皆帶 `?token=sys`)。見報告〈同形盤點〉。

## e2e 基礎設施核對: 固定埠、起行程不彈視窗、重啟只殺本實例(2026-11-23 twp1, 排程第 275 項; 規格 `<主控根>/dspec/e2e埠與多套件同跑.md` E1～E5; 全域 §8.3)

派工原文之三點逐一讀碼核實, 結果: **三點皆已由先前各輪完成(wp302、wp309), 本輪不重做; 只補一處隱性缺口(`windowsHide` 之展開次序)**.

| 派工所述 | 現況(讀碼, `test/tools/e2e-setup.mjs`) | 完成於 | 守護測試 |
|---|---|---|---|
| 固定埠 | 基準埠 11006／8090 單一定義於 `test/tools/e2ePorts.mjs`, 載入時一次 `reserveE2ePorts([11006, 8090], { avoid: [8549, 8561～8565] })`; `apiBaseUrl`／`baseUrl`／臨時設定之 `serverPort`／前端啟動埠皆經 `resolveE2ePort`; 被占用即整組位移, 不殺占用者 | wp302(位移)、wp309(自動換埠) | `unit-e2ePortReserve`(PR-001～PR-012)、`unit-e2ePortShift`(PS-001～PS-006、PS-008～PS-009) |
| `spawn` 未設 `windowsHide`(含 `child_process` 全家之每一處) | `test/` 與 `test/tools/` 共 18 檔 45 個 `child_process` 呼叫全帶 `windowsHide: true`(2026-11-23 以 PS-007 之演算法重算; wp302 時為 16 檔 38 處, 其後新增測試與本輪新增之 `unit-staLogs-timeLength` 1 處; 本輪獨立複審另以全 repo 掃描 267 檔得同數, 無 `require`、動態 import 或別名之漏網;`server/`、`src/`、`toolg/`、根目錄 `g_*.mjs`、`srv.mjs` 無 `child_process` 使用; `rg -l "child_process" --glob '*.mjs'` 排除 `node_modules`、`dist`、`docs`、`spec/evidence` 後只有 `test/`); 後端與 dev server 皆經 `spawnSrv`(唯一起行程出口) | wp302 | `unit-e2ePortShift` PS-007 |
| 重啟時殺該埠之任何監聽者 | 已無依埠下殺: `restartBackend` 經套件服務管理器, 只殺自 spawn 之行程樹(PID)與 `reservation.killOwnListeners`(身分已確認屬本實例: PID 與起始時間相符或沿存活父子鏈走到); `killOwnSrvProcesses`(reseed／seedExtra 前殺本 repo 之殘留後端)比對本 repo `srv.mjs` 之**絕對路徑**命令列並要求「未監聽或監聽本實例後端埠」, 同路徑而監聽他埠者不殺, 查不到監聽表不殺, 一律以 `taskkill /F /T /PID <pid>` 逐 PID; `run-e2e-isolated.mjs` 每檔前只殺本實例後端埠之已確認監聽者, 遇他人占用拋錯中止; `rg -n "killPortListeners" test` 只剩註解與 PR-008 之守護斷言 | wp309 | `unit-e2ePortReserve` PR-007～PR-009、PR-008 |
| (本輪補) `spawnSrv` 之 `{ …, windowsHide: true, ...opts }` 展開次序使呼叫端傳入之 `windowsHide: false` 可覆寫 | 改為 `{ …, ...opts, windowsHide: true }`(呼叫端現無人傳 `windowsHide`, 行為不變; 為使「每一處不彈視窗」不因日後呼叫端選項而失效) | twp1 | `unit-e2ePortShift` PS-007b(修前紅: 展開次序; 變異: 還原次序即紅) |

- 盤點指令(可重跑): `rg -n "windowsHide" test --glob "*.mjs"`(每個 `child_process` 呼叫一處; PS-007 以括號配對逐呼叫檢查, 不靠此行數)、`rg -n "spawnSrv\(" test/tools/e2e-setup.mjs`(1 定義＋3 呼叫端)、`rg -n "taskkill" test --glob "*.mjs"`(皆為 `/F /T /PID <pid>` 形式, 無 `/IM` 或依名稱／依埠者).
- 限制: 本輪未於「基準埠被占用」情境對 14 個 e2e 檔逐檔實跑(wp309 已以代表 2 檔＋全套多開實證; 本輪未改任何埠邏輯, 全套 e2e 以多開位移實例實跑通過見 `sgud/state/state.md`).

## dev server proxy 重用連線(2026-11-07 pp347〔任務 20261107181536〕, 排程第 347 項; 姊妹套件 w-web-sso 於排程第 324 項先查得同型現象〔其 R-E2E-PROXY-01／ADR-105〕, 本套件為下游導入)

### R-E2E-PROXY-01 dev server 之 `/api` proxy 以 keep-alive agent 重用至後端之連線; 不再每個請求於兩段各留一個 TIME_WAIT

起因: 姊妹套件 w-web-sso 查得 dev server 之 `/api` proxy 未給 agent 時, 每個請求於「瀏覽器→dev server」「dev server→後端」兩段各新開一條連線、各留一個 TIME_WAIT(分拆 e2e 時全機峰值 1.8 萬, 同機他測試可能偶發 `connect EADDRINUSE`). 本套件 `vue.config.js` 為同型寫法(修前 `/api` 無 `agent`). 現況與數字見 `sgud/state/state.md`〈第 347 項〉.

- **規則**
  1. **`/api` proxy 以模組層單一 keep-alive agent 重用至後端之連線**: `vue.config.js` 頂部 `const proxyAgent = new http.Agent({ keepAlive: true })`, `devServer.proxy['/api']` 加 `agent: proxyAgent`; `target`(`11006 ＋ E2E_PORT_OFFSET`, R-E2E-SHARD-01 規則 4)、`pathRewrite` 與其他設定照舊. 理由(實測於已安裝版本 http-proxy 1.18.1、http-proxy-middleware 2.0.10、@vue/cli-service 5.0.9、webpack-dev-server 4.15.2): http-proxy 未給 agent 時 `outgoing.agent = options.agent || false`(`node_modules/http-proxy/lib/http-proxy/common.js:62`)並強制送 `Connection: close`(:69-73), 後端回應之 `connection: close` 又被原樣轉回瀏覽器(`passes/web-outgoing.js:42` `setConnection`), 使每個 `/api` 請求兩段各新開一條連線, 皆由伺服端先關而留 TIME_WAIT. vue-cli 之 `prepareProxy` 以 `Object.assign({}, defaultConfig, config, entry)` 合併(`@vue/cli-service/lib/util/prepareProxy.js:133`), 故 `agent` 原樣傳到 http-proxy.
  2. **加 agent 不改請求與回應之內容**: `prepareProxy.js:96` 之 Origin 改寫條件 `!proxyReq.agent` 在 Node 下本就恆不成立(`agent:false` 時 Node 另建 Agent 指給 `proxyReq.agent`), 故 Origin 照舊原樣轉給後端. 修前(HEAD 原檔副本)與修後以同一建構路徑逐一比對: 後端收到之方法、路徑、查詢字串(含百分比編碼中文)、內文(含 POST JSON)、除 `connection` 外之全部標頭(含 `Origin`、`Authorization`、`X-Forwarded-*`), 與瀏覽器端收到之狀態碼(200／500／未代理之 404)、標頭(除 `connection`／`keep-alive`／`date`)、內文, 皆逐一相同(探針 `tmp/pp347/probeHeaders.mjs`, 輸出隨報告證據保存).
  3. **日後 `devServer.proxy` 加其他路徑時同帶 `agent: proxyAgent`**; 只影響開發與 e2e(`vue-cli-service serve` 之 dev server), 正式使用不經此 proxy.
  4. **判讀 TIME_WAIT 方向**: 伺服端先關之 TIME_WAIT 其**本機埠**為服務埠(遠端為臨時埠); 只看「遠端埠」會漏掉主體. 判讀時本機埠／遠端埠兩欄都看(姊妹套件原始紀錄: 遠端欄 8280×1,772、本機欄 8280×6,552). 量測法見 `sgud/exp/experience.md`〈TIME_WAIT 量測〉.
  5. **已知限制**: ①每案例 fresh browser, 瀏覽器關閉時之少量連線屬正常; ②agent 之閒置連線依後端 `Keep-Alive: timeout=5` 提示於約 4 秒後由用戶端關閉, 案例間隔較長時仍會新開; ③後端被 `restartBackend` 終止時, 池中連線隨對端關閉而移除, 理論上存在「剛好送在將被關閉之連線上」之毫秒級窗口(本輪修後 e2e 實測 `e2e-array-form` 83 案全綠、全套亦綠, 見 state); ④本輪只量測 `e2e-array-form` 一支(輕量版), 分拆多開下之全機總量未測.
- **站點全集與判準**(2026-11-07 實測):

  | 站點 | 形態 | 判定 |
  |---|---|---|
  | `vue.config.js` `devServer.proxy['/api']` | 修前無 `agent` | **已套**(本規則) |
  | repo 內其他 proxy／`http-proxy` 使用(`node_modules`、`tmp/`、文件除外) | 無 | 不適用; 僅 `test/unit-devProxyKeepAlive.test.mjs` 為守護測試 |

- **測試**: `test/unit-devProxyKeepAlive.test.mjs`(PX-001～PX-003 共 3 案; 走與 dev server 相同之建構路徑 `prepareProxy` → `createProxyMiddleware`, 後端與 proxy 皆 `listen(0)`, 不受 e2e 埠保留與位移影響): PX-001 N=20 個請求後端只建立 1 條連線; PX-002 回應不帶 `Connection: close` 且 keep-alive 用戶端 N 個請求只用 1 條連線; PX-003 路徑／方法／狀態碼／內文不變. **修前(HEAD 原檔)PX-001 紅(20 ≠ 1)、PX-002 紅(20／20 回應帶 `Connection: close`)、PX-003 綠; 修後 3／3 綠.**
- **量測(輕量版, 單開 `e2e-array-form`, 83 案; 每 5 秒 `netstat -ano` 抽樣, 以本輪新出現之 TIME_WAIT 四元組計新增量)**: 修前(以 HEAD 原檔副本經環境變數 `VUE_CLI_SERVICE_CONFIG_PATH` 指定)與修後(現行 `vue.config.js`)各跑一次, 皆 83 passing／0 failing(mocha 窗 16.3／15.9 分). 同機另有他套件 e2e 同時在跑(本機埠 8091／11108 等), 全機數字含背景, 歸因看**本實例埠 8090／11006**(兩欄都看): ①同一時刻兩側合計峰值 **522 → 118**; ②伺服端先關側(本機埠為服務埠)峰值 446 → 64, 期間新增 3,029(8090: 1,833, 11006: 1,196) → 421(8090: 129, 11006: 292); ③用戶端先關側(遠端埠為服務埠)峰值 80 → 73, 期間新增 608 → 893(8090: 55 → 497, 11006: 553 → 396); ④兩側合計新增 3,637 → 1,314; ⑤全機峰值(mocha 窗內, 含他套件背景)634 → 264. 用戶端側新增不降反升之**推定**成因(未逐連線證實): 連線改為重用後, 每案 fresh browser 關閉時由瀏覽器關閉其 keep-alive 連線(8090 之 497 ≈ 83 案 × 約 6 條)、agent 閒置連線逾時由 dev server 關閉(限制②), 其數量隨連線數而非請求數增減——改善主體在伺服端先關側(−86%)與同時存在峰值(−77%). 原始樣本與彙整見 `<主控根>/dnow/20261107181536/agent-out/pp347-evidence/`; 本套件 `e2e-array-form` 每案請求量遠小於姊妹套件之 12,001 次壓力案例, 絕對值亦較小
- **盤點指令**(可重跑):
  ```
  # 1) proxy 設定站點: 期望 vue.config.js 僅 '/api' 一處 proxy 且帶 agent: proxyAgent
  rg -n "proxy|agent" vue.config.js
  # 2) 其他 proxy 使用(不含 node_modules 與文件): 期望只剩 test/unit-devProxyKeepAlive.test.mjs
  rg -n "http-proxy|createProxyMiddleware|proxyTable" --glob "!node_modules/**" --glob "!tmp/**" --glob "!sgud/**" --glob "!spec/**" --glob "!package-lock.json"
  # 3) 守護測試(修前 PX-001／002 紅, 修後綠)
  node <主控根>/tools/quiet-run.mjs --lock --name devProxy -- npx mocha test/unit-devProxyKeepAlive.test.mjs --timeout 60000
  ```
