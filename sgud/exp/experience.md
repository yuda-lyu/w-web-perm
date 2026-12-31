# 累積經驗

本檔為執行工作時特有之累積經驗,留給後續之嘗試、執行與判斷,由agent自行編列、擴充與維護.

- **2026-10-22 抽出歷史經驗**:2026-10-20 以前之各節(e2e 側欄位移、統計頁、升版、授權存檔不變等)移至 `experience_20261022.md`(標題與內容不變);查久遠經驗時再調閱.

較早之章節於 2026-12-26 抽出至下列各檔(只搬移,標題與內容不變;檔名之日期為所含最後一則之日期),需要時以項次或代號 Grep:

| 檔 | 內容 |
|---|---|
| `experience_20260916.md` | 〔2026-12-31 自 `experience_20261022.md` 續拆〕2026-07 至 2026-09-16:e2e 側欄 1px 位移;多檔合跑之後端狀態污染;統計 log 掃描核心;資料通道授權對稱與儲存鈕殘留;axios 改內建 fetch;統計頁讓位漏套與原生 select;w-aggrid-vue 焦點框;關聯彈窗 chip 化與主表欄序 |
| `experience_20261001.md` | 〔2026-12-31 自 `experience_20261022.md` 續拆〕2026-09-24 至 2026-10-01:統計圖圖例重疊;權杖外洩修正;按鈕雙擊防護;w-component-vue 2.5.24／2.5.25、w-package-tools-e2e 1.0.3／1.0.6 升版 |
| `experience_20261022.md` | 〔2026-12-31 續拆:本檔現留 2026-10-14 至 2026-10-20;較早者見上列二檔〕升版審計與修正(寫入前驗證、資料通道只開 select、三鍵 fail-fast);發布前升級輪 run05;迭代使用端傳入之物件;授權查值不得解析路徑;單一行程全跑之 e2e-users 失敗、陣列形式授權;授權存檔不變 |
| `experience_20261021.md` | 2026-10-21 至 2026-10-21:授權合併現況刻畫與改法比較;授權合併規則改為對稱交集、排序保護移除;關聯對話框容錯／身分配對／屬性鍵與文件校正 |
| `experience_20261023.md` | 2026-10-22 至 2026-10-23:引用連帶;外部列受保護與過期快照基準;外部同步缺指派欄鍵保留擴及 cpemis／crules、離線工具核心;外部列夾具之收尾;API-RC-044 偶發失敗之定因;多人同時編輯改為表級比對＋前端保留草稿;AF-037 不穩定失敗;改用共用核心 w-serv-orm 1.1.17 之基準／鎖／存檔回;正反關聯與主體身分檢查 |
| `experience_20261030.md` | 2026-10-24 至 2026-10-30:應用系統路由相容認定與系統服務用途 app;應用系統 token 之配合、應用系統路由系統管理者等級、Beare;登入識別值跨全表唯一;權限後台與資料通道只限系統管理者、同批重複 id、RA-037 偶發;系統函數身分關卡;全 repo 用詞統一為「系統管理者」之機械替換;角色名稱統一為「系統管理者」;w-serv-orm 診斷輸出;遷移到 wsemi 共用診斷模組;轉接器帶 SAFE_KEYS 與秘密清單改 wsemi getDia;直接呼叫 woItems 之錯誤原文入 srLog 前移除連線憑證 |
| `experience_20261104.md` | 2026-10-31 至 2026-11-04:console 診斷不輸出資料值;外部同步 targets 改名之審計;出貨清單斷言對齊 dspec〈自有套件之npm發布範圍〉;統計之桶輸出不含未來時間桶;openApp 開頁競爭;e2e 分組多開導入 |

## wp1901(2026-12-31; 盤查項目之修正輪: 選項讀取、SDK 回呼、空表新增、統計計數、離線工具; ADR-055)之經驗

- **網址要追到實際送出請求之處**: 只改 `src/main.js` 之連線網址時, 以 `/index.html` 開頁仍登入不成: 登入檢查由 w-ui-loginout 另以整個 `pathname` 組網址. 讀碼時看不出, 以「攔下實際送出之請求網址, 兩種開法須相同」之 e2e 才現形.
- **新增之 e2e 案先單跑一次, 不留到最後**: 本輪三個新案第一次執行皆紅, 一個是產品未修完, 兩個是測試寫法(文字於狀態改變之後才畫出; `order` 於每次存檔由 0 起重編為 1 起). 留到全套才發現者, 時間不夠重跑.
- **空表之畫面是「沒有任何列之表格」, 不是「等待資料」**: 後者只在首次同步之前出現. 規格寫畫面文字之前先以探測截圖看過.
- **`computed` 內讀過之 `data`, 於方法內寫入即觸發重算**: 空表新增第一筆時若寫 `vo.items`, `changeParams` 會以 store 重建草稿而洗掉新列. 作法是把新列以引數交給 `genOpt({ rows })`, 不寫 `vo.items`.
- **「與伺服端一致」要逐欄看, 不可一律收嚴**: 同名權限並存時, 伺服端對 `crules` 以停用為準, 對 `cgrups`、`cpemis` 則略過停用項. 前端若三者皆以停用為準, 會把實際生效之引用顯示為停用.
- **同一個小函數散在多檔時, 先以同一批輸入比對各份**: 「id 轉字串」六份對空字串之結果分三種. 合併時以帳本規則(R-ORM-04)定一種, 並為改變之輸入各寫一案.
- **補償還原只看「沒有拋錯」不夠**: 資料層以逐筆之 `ok` 回報失敗. 同一缺陷在 `cascadeWrite.mjs` 與 `syncCore.mjs` 各有一處, 只列其一之盤查報告須自行搜同型.
- **清單頁之分支可用單元測試守**: `test/tools/vueLoad.mjs` 只取 `<script>` 於 Node 執行, 數十案不到 1 秒. 畫圖類相依(載入時即需瀏覽器)須以模組掛鉤換成替身.
- **規則引用核對以程式列出, 不靠搜尋**: 以「檔名＋規則號」逐筆比對規則號之定義所在檔, 可一次列出分冊拆分後失效之引用, 改後以「不符 0」為完成條件.
- **`mutcheck` 含永不落定類變異者, 給短之 `--test-timeout`**(快速單元 5000 毫秒): 每一個懸置之案各等滿一次時限, 30 秒者一組可多花十數分鐘. 要停時於輸出夾建 `STOP` 檔, 會寫完結果才結束.
- **變異檢查之測試集先剔除單檔逾 30 秒者**: 基準與起跑前之量測各把整組跑數次, 本輪一組因含兩個慢檔而 5 分鐘未跑到第一個變異. 改以同一產品檔之快速案為主, 慢檔另行單跑.
- **只換一行寫法之元件函數, 存活多是因為該函數本來沒有單元案**: 本輪頁面組首輪存活 24 項, 其中 17 項在清單頁與所屬對話框之顯示函數. 以 `vueLoad.mjs` 補六案並於既有之空表新增案加一項斷言後, 24 項皆轉紅; 日後改元件前先看該函數有無案.

## wp1532(2026-12-28; w-serv-hapi 1.1.93 升級、檢查函數收緊與時限、盤查項目; ADR-054; 規則帳本 `rulebook_security_gate.md`)之經驗

- **升版後 api 測試整批於 `before` 掛鉤轉紅, 先看後端之啟動訊息**: w-serv-hapi 1.1.93 起路由未宣告 `gate` 即於建構時拋錯, 42 個看似不相干之紅案同一成因. 補四行後再看其餘者.
- **「唯讀」不能只看該表自己之設定鍵**: 更新函數與畫面不是一對一(所屬使用者對話框由群組頁開啟而送 `updateUsers`, 所屬群組對話框由權限頁開啟而送 `updateGrups`). 動工前先以 `$fapi.update*` 之呼叫處反查「哪些頁送得出它」, 判準才不會擋掉合法存檔. 只測「該頁唯讀則拒」看不出此錯, 要有「只開放另一頁」之設定格.
- **收取本體之前拒絕者, 請求端不一定看得到回覆**: hapi 對未收完本體之回覆加 `connection: close`, 本體仍在傳送時請求端得 `ECONNRESET`. 這是「未通過驗證者不收本體」之必然結果, w-serv-gate 之關卡亦同. 測試若斷言「連續 N 次皆得到回覆」會偶發紅; 一般大小之本體可如此斷言, 很大者只能斷言「相同回覆或連線中斷」.
- **以 onPreAuth 掛先驗之位置**: w-serv-hapi 不收路由自帶之 `options.ext.onPreAuth`; 於 `getServer()` 得到伺服器後, 在 `onPreStart` 內才 `server.ext('onPreAuth', …)`, 即排在框架之關卡之後而仍在讀取本體之前.
- **時限之測試不等預設值**: 以 `opt.checkTimeoutMs` 給短值並注入「永不落定」之函數; 預設 10000 只以建構選項斷言. 判斷是否本層逾時用 `pmTimeout` 之事件, 不看錯誤代碼(注入函數自己也可能以相同代碼 reject).
- **新增一支自起後端之 api 測試檔, 要登記四處**: `e2ePorts.mjs` 之 `OTHER_TEST_PORTS`、`unit-e2e-lifecycle` 之豁免表(LC-004)、`unit-srLogArgsGuard` 之站點數(有增 srLog 站點者)、`unit-consoleMask`(有增 console 站點者). 測試資料內之屬性名勿用 `port`(PR-011 以字面掃描, 會把期望值當成監聽埠).
- **改前版已無法啟動時之紅案證據**: 改前副本加上最小之相容修補(本次為四行 `gate`)另成一夾, 覆上現行測試後以該夾為工作目錄執行; 不補則全部同因轉紅, 證明不了各項. 等待到逾時之案多者, 只縮短該夾內之時限. 匯入新模組之單元測試在該夾無法載入, 只算弱證據, 另以行為測試(真後端)為證.
- **mocha 之 api 測試於後端啟動失敗時印完摘要而不退出**: 一律加 `--exit`, 否則測試鎖不釋放.
- **摘要印完而行程約 8 分鐘才退出, 先查計時器**: `process._debugProcess(<pid>)` 開啟該行程之除錯介面(只聽本機), 以 `process.getActiveResourcesInfo()` 看仍存活之資源, 再由計時器之閉包追到所屬測試. 本次為 `unit-procCore-refCascade` RW-512(故意造出死結)之兩個等候者, 受 w-serv-orm `lockWaitMs` 預設 600000 毫秒所留; 故意不落定之鎖測試應給短之 `lockWaitMs`.

## m667c3(2026-11-26; 排程第 667 項 w-web-perm 部分; R-FS-LEVEL-01)之經驗

- **省略第 2 參數之站點於 wsemi 1.9.80 靜默變窮舉**: 無拋錯、無警告, 全套不一定紅; 唯一攔截法是以呼叫形盤點(`git grep` 之呼叫式正規式, 含 md 與範例)加「子資料夾夾具」之測試. 本庫之核心 `listFiles` 已有 GOLD-020(子資料夾內放一檔), 實測對「省略 opt」「`levelLimit: 2`」兩變異皆紅, 故未另補測試; 反之 `test/staLogs-golden/legacy/` 為 golden 產生器, 夾具無子資料夾, 無層數鑑別力, 只能以「鏡像根重產 `expected.json` 逐位相同」證不退化(勿誤記為已驗層數).
- **舊版 wsemi 遇物件之第 2 參數視為無效層數而取 1 層**: `{ levelLimit: 1 }` 於 1.9.79 以前與 1.9.80 以後皆為第 1 層, 故遷移改寫不必與升版同時發生才安全; 唯一不安全的是「只升版不改寫」.
- **變異鏡像根之作法(一句話版, 可重寫)**: 於 `./tmp/<案名>/mut/<id>/` 只複製 `server/`、被測測試檔與其夾具(不建連結), 以 repo 之 `node_modules/mocha/bin/mocha.js` 並以鏡像根為工作目錄執行; 裸名匯入向上解析至 repo 之 `node_modules`(`./tmp` 在 repo 內); 每項變異先驗錨點恰命中 1 次、另跑不變異之對照(GREEN)才採信.
- **`quiet-run --cwd <他庫>` 之完整日誌落在呼叫端工作目錄之 `tmp/quiet-run/`**(實測: 對 w-web-api／w-web-sso 之測試日誌出現在 w-web-perm 之 `tmp/quiet-run/`, 非被測庫); 結案清理須含呼叫端該夾.

## twp3(2026-11-24; 排程第 609 項 w-web-perm 部分; ADR-052)之經驗

- **盤點「本地型別／錯誤摘要函數」不能只找函數名**: `nameOfErr` 是名稱含 Err 才好找, 另有 `(typeof ${typeof c})` 字面值(沒有函數)、`get(err, 'name')`、`err.constructor.name`、`reName.test(name)` 類寫在別的函數內者(`wrapInjected.describeUpstream`、`fetchJson.errDesc`). 做法: 以「錯誤類別名稱擷取」「`typeof` 組字串」兩個**行為樣式**各寫一條 regex, 對全部非測試可執行檔掃, 命中逐站判讀 console／非 console, 再把「現有命中之檔集合」釘成測試(DLS-013 `RETAINED`: 新增者須先判定並登錄理由); 第一版 regex 對 `['"`]…\(typeof …['"`]` 會在 `msg: (typeof err === 'string')` 這類**不是字串內**之寫法誤報(兩個引號之間夾著運算式), 改為先取出單行字串字面值再判內容.
- **授權值之鍵是資料名稱**: `getUserRules` 之 `c`(授權字串)與 `kp`(其解析結果)之外層鍵為群組／權限／規則名, 外部應用可寫入物件或陣列代替字串; 修前 `(typeof object)` 不列鍵, 改 `getDiagShape` 預設會新增揭露面——用 `{ keys: false }`(`(object)`、陣列仍有筆數), 以「以識別值為鍵之物件」植入驗證(DLS-002／003a／003e)並以預設值變異(S2／S3／S4)擊殺. 其他站點(使用者物件、請求本體、查詢參數)維持預設列鍵名(主控已定).
- **資料不可達之防禦分支(`cvKpToArr` 失敗)之測法**: `kp` 為 `JSON5.parse` 之結果, 無法使 `cvKpToArr` 拋錯, 故過去只靠靜態不變式與變異. 現以**鏡像根**: `test/_tmp/diagLocalSummary/src/` 放 `mShare.mjs` 與 `src/js/` 之逐字複本, 只把 `js/cvKpToArr.mjs` 換成必拋之替身(經 `globalThis.__dlsThrow` 切換拋何種錯), 被測之 console 呼叫仍是原碼; 鏡像在 `projRoot` 之下, 裸名匯入向上解析, 不建目錄連結; `before` 建、`after` 刪.
- **被植入之 `err.name` 之測法**: 真函數無法使 `JSON5.parse` 拋帶任意名稱之錯誤, 但 `JSON5.parse(c)` 以 `String(c)` 轉字串——授權值給物件並令其 `toString` 拋出 `Object.assign(new Error('m'), { name: 'ZZsecret9317' })`, 即可由真函數觸發(DLS-001b); 修前輸出該名稱原樣.
- **鏡像根之人為紅**: HEAD 鏡像根(`./tmp/twp3/pre/`)不含 `node_modules`, 以 `projRoot/node_modules` 取檔之既有測試(CNVF-003 之 wsemi 閉包)於鏡像根假紅(「閉包應至少含 4 檔…實得 0」), 判讀修前紅時須剔除(本輪 13 紅中另有此 1 案, 不計入).
- **變異腳本遇 CRLF 檔**: `src/plugins/mShare.mjs` 於工作樹為 CRLF(索引為 LF), 錨點含 `\n` 者報 ANCHOR-0; 錨點一律不含換行(以整行之一段為錨), `dry` 模式先驗; 還原一律寫回讀入之原字串(保留 CRLF)並以 sha256 回驗.
- **README 與 JSDoc 之範例也是「教人印」之來源**: `error` 事件範例原為 `err && err.name`(部署方會照抄), SITE-NV-005 以 `allowExprs` 放行之; 改 `getDiagBriefErr(err)` 後移除該允許項, 並於範例補匯入行.
- **以 `apiBaseUrl` 開頁之 e2e 檔只有兩檔**(`rg -c apiBaseUrl test/e2e-*.test.mjs`: `e2e-init` 12 處、`e2e-array-form` 2 處); 其餘 e2e 讀 dev server 之 `src/`. 全套於 `dist/` 原樣跑(`rest` 段之 `unit-roleName` RN-S3 掃 git 追蹤之 `dist/` 文字檔, 不宜在全套期間覆蓋), 另以新建置暫時覆蓋 `dist/` 單跑這兩檔再還原(`spec/evidence/twp3-20261124/swap-dist.mjs` 之 `backup`／`use`／`restore`／`status`).

## twp2(2026-11-23; 排程第 603 項 w-web-perm 部分; ADR-051)之經驗

- **本地摘要函數改 wsemi 共用函數之做法**: ①先以探測腳本(同一組輸入跑舊本地實作與 wsemi, 對照輸出; `getDiagShape`／`getDiagBriefErr` 於 Node 與瀏覽器之差異以 `util.types` 有無為界)列出字樣改變表, 再改; ②呼叫點以 Write 寫之遷移腳本批次改(匯入行依名稱改寫、呼叫處依詞界取代, 保留各檔原換行格式), 改完 `git diff -U0` 與 `eslint` 對照 HEAD 版之既有錯誤數(`git show HEAD:<檔>` 放 `./tmp/` 以 `--no-ignore --ext .mjs` 跑), 確認新增 0; ③守護測試不遷就: 原「單一實作＝maskLog 轉出同一函數」改為「本地不得有定義、呼叫之檔逐檔自 wsemi 匯入、匯出表只有 `maskTok`／`maskUrl`」, 另以 SITE-NV-007 釘住「已不存在之 `describeShape` 不再是允許之呼叫」(重新引入本地實作即紅).
- **wsemi 之輸出契約要釘住**: 本套件不再有摘要函數之實作, 但所倚賴之輸出(`(string)`、`(keys: …)`、`{ errType, errCode? }` 只取白名單、控制字元與格式字元換 `?`)寫成 SHAPE／ERR 測試, 於 wsemi 升版改變時即紅; 這些測試於修前碼(HEAD 鏡像)也綠(它們直接測 wsemi), 修前紅由站點不變式與接線測試承擔.
- **私有函數失去間接守護時要補直接守護**: `safeCtl` 原由 CNVF-004 經 `describeShape` 之鍵名間接守護; 改用 wsemi 後該路徑不再經 `safeCtl`, 其唯一使用者 `maskTok` 之範圍測試只有 `\u007f`／`\u0000`／`\n`／`\r` ——補 MASK-005(範圍兩端與範圍外相鄰字元, 變異 C1～C8 全擊殺)才算接手.
- **real browser 之 `msg.text()` 對物件引數之表示隨 Playwright 版本而異**(已安裝版為預覽字串 `{errType: string}`, 舊版為 `JSHandle@object`); E2E-CN-002 之 `A.match` 同時接受兩者, 判定依 `jsonValue()`. 此案之失敗為**字串**(w-conver-hapi 用戶端以字串拒絕), 故 `errType` 為 `string`; 變異 E2 之輸出可見真實之瀏覽器錯誤文字 `Network Error. Make sure your space of hard drive is large enough or blocking by browser plugins.`——即修前若印錯誤本體會出現於 console 者.
- **single-flight 鍵之測法**: 去重以「同步連呼叫、第一個 promise 尚在飛行」為前提(`staLogs` 非 async, 同步註冊), 兩次呼叫之間以 `spin()` 空轉至時鐘前進, 否則「把退回現在之毫秒值入鍵」之錯誤實作(SF2)可能因同一毫秒而恰好通過; 修前紅含 BigInt／循環物件／已撤銷 Proxy 使 `staLogs` 同步拋 `TypeError`(單案即見, 不需子行程). 採用判準之上界是**原值比較**(`timeNow <= 4102444800000`), 故 `4102444800000.5` 不被採用而 `4102444800000 - 0.5` 被採用(首版測試假設相反而紅)——小數邊界之案例以原值判斷為準.
- **被測前端之來源因 e2e 案例而異(2026-11-23 全套首跑才發現)**: `baseUrl`(dev server 8090)讀 `src/`; `apiBaseUrl`(後端 11006 serve `dist/`, server 注入語系, 如 `e2e-init` 之語系案與 E2E-006)讀**已建置之 `dist/`**. 後果: ①改 `src/` 後這類案例驗不到, 變異只改 `src/` 會存活(E3); ②`dist/` 於提交時才重建, 故前一輪全套對此類案例看的是更舊之建置——twp1 之全套綠、提交重建後 E2E-006 才紅(其斷言要求 console 印出物件, 與 D2 相衝). 做法: `vue-cli-service build --dest ./tmp/<名>/dist-new`(約 50 秒; modern＋legacy 兩份皆含)→ 腳本 `swap-dist.mjs use` 暫時覆蓋 `dist/`(js／css 加入、`index.html` 依 `toolg/genEntry.mjs` 規則〔`/mperm/`→`{sfd}/`〕寫成 `index.tmp`)→ 跑 `e2e-init` 等 → `restore` 以改動前備份還原並逐檔 sha256 回驗, 最後 `git status --short dist` 為空. 備份用 `robocopy dist <備份> /E`(`dist/` 只有 10 檔).
- **e2e 單檔跑(`e2e-consoleNoValues`)之前端為 dev server(埠 8090, webpack 首編約 15 秒), 不重建 `dist/`**; 全套多開則各實例自建. 起 e2e 前先把 `dist/` 備份(robocopy), 結束後以 `git status --short dist` 核對(本輪單檔 e2e 後 0 變動).

## twp1(2026-11-23; 排程第 301、598、570、275、206 項; ADR-050)之經驗

- **同步無窮迴圈之修前紅**: 修前會使同行程同步卡死之輸入(`timeLength` 為 `NaN`、`'abc'`、`{}`、`1e20`…), mocha 之逾時計時器無法中斷, 測試必須放子行程並以 `spawnSync(…, { timeout, killSignal: 'SIGKILL', windowsHide: true })` 終止; 子行程每層完成即印一行 JSON, 父行程以「缺行」判定卡在哪一層(`test/tools/timeLengthChild.mjs`). 變異時以環境變數 `TL_CHILD_TIMEOUT_MS` 把卡住候選之等待縮為 5 秒.
- **修前碼之鏡像根放在 repo 之 `./tmp/<名>/` 之下即可**: `git archive HEAD server | tar -x -C ./tmp/…/mirror`, 其裸名匯入(`wsemi`、`lodash-es`)向上解析到 repo 之 `node_modules`, 不必建目錄連結; 新測試檔缺修前碼之匯出時, 在鏡像之修前檔尾加空殼匯出使測試檔可載入(不改修前行為), 才得到逐案之紅而非整檔載入失敗.
- **dayjs 之 Invalid Date**: `isAfter`／`isBefore` 對 Invalid Date 恆為 false, 故 `while (!a.isAfter(b))` 為無窮迴圈; **只檢 `isValid()` 不夠**——`timeNow = ±8.64e15` 本身為有效 Date, 其後 `subtract(n, 'day')`／`add(1, 'hour')` 才溢位(獨立複審實測). 對外輸入以範圍檢測(1970～2100 或個數上限)而非有效性檢測; 迴圈長度由輸入決定者(`timeLength×24`)另須上限(3650 天 → 87601 桶約 0.3 秒; `100000` 天為數百萬桶).
- **`iseint(v, { min, max })`(wsemi 1.9.71)**: 收 `'7'`、`' 7 '`、`'+7'`、`'00012'`、`'1e1'`(→10)、`'1.0'`、`'12.000'`、`'1.5e1'`(→15)、`-0`; 不收 `'7.5'`、`'0x10'`、`'1e400'`、`''`、空白、`new Number(7)`、`7n`、Symbol、陣列、物件、已撤銷 Proxy(`parseTimeLength` 另以 try/catch 保證永不拋錯). 轉換用 `Number(v.trim())`(K4); `-0` 經 `now.subtract(-0)` 無害.
- **JSON 通道之 `undefined`／`NaN`**: RPC 參數陣列 `[undefined, 'hr']` 序列化為 `[null, 'hr']`, `null` 為無效 `timeLength`(修前被當 0 天); 要測「未給取預設」須傳空陣列 `[]`. `NaN`／`±Infinity` 亦序列化為 `null`(R-ORM-01 之 NaN 主鍵路徑因此只有程式內直呼者可達).
- **修前碼可在現行依賴下直接起**(第 598 項): `git archive daddd01^ -- server src srv.mjs settings.json 'g_*.mjs' db package.json | tar -x -C ./tmp/<名>`、改其 `settings.json` 之 `serverPort`、`node srv.mjs ./settings.json`(hidden spawn)、以 `fetch` 打 `/api/main`(`obj2u8arr` 編碼; 成功回 `{ success }`, 被拒回 `{ error: 'permission denied' }`)——一支腳本約 10 秒量出各前綴之通過／被拒; 收尾以 `taskkill /F /T /PID` 逐 PID 並回驗埠已釋放.
- **w-serv-orm `procOrm` 以字串 reject**(`failed to insert data, invalid id: data[1]`), 非 Error 物件; 斷言前先 `typeof err === 'string'`.
- **Playwright 收集 console 須展開物件引數**: `msg.text()` 對物件只回 `JSHandle@object`, 要斷言「不含使用者資料」須對 `msg.args()` 逐一 `await a.jsonValue()`(`test/e2e-consoleNoValues.test.mjs`); 事件處理器內之非同步須收進 `pending` 陣列, 斷言前 `await Promise.all(pending)`.
- **掃描器之盲點需另測**: `scanConsoleValueArgs` 只認 `console.(log|error|warn|info|debug)(`; 別名、解構、`console['log']`、`.catch(console.log)`、`console.table`、區塊註解後接呼叫皆看不到; 加 CNVF-002b 並以 CNVF-002c 自測. 掃「console」字樣時須先 `blankStrings`(語系文字內有「permission console」).
- **變異腳本之做法**(`./tmp/twp1/mutate.mjs`, 已隨結案清除; 作法留此): 每個變異之錨點須在檔內恰出現 1 次否則報錯、改前記 sha256、`finally` 還原後回驗雜湊相同、測試經 `quiet-run --lock` 依序跑並解析 `N passing／N failing`(0 案判 INDETERMINATE, 不判存活).
- **主控守門 hook 會擋**: `node -e` 寫檔(改用 Write 寫腳本再 `node`)、`printf … >> 檔`、`sleep N` 後接指令(等待改用 `run_in_background` 與任務完成通知)、`cd`.
- **獨立複審(sonnet 子代理)之實效**: 本輪複審實測找出 4 項真缺口——`timeNow` 極值(`±8.64e15`)仍無窮迴圈、前端掃描器盲點、`safeCtl` 未涵蓋 U+2028／2029／0085／202E、證據檔引用不存在; 提示詞只給任務書與路徑、不給結論, 並要求「區分已實測與讀碼推論」「掃描逾時須以 spawnSync 包起來」.

## 獨立實操確認(verify01, 2026-10-25)之做法與易誤判點; 全套與外審流程補遺(2026-10-20～11-03 各輪; 2026-11-22 自自動記憶提取)
- **獨立實操確認之做法**(實操確認者為未參與撰寫之角色, 主控要的是獨立於作者測試之證據; 全綠不等於探測抓得到問題): 不用 repo 之 `srv.mjs` 與其測試權杖, 在 `./tmp/<名>/` 自寫 `deploy.mjs`(自有權杖表)、自有 `run/` 夾(dist 副本＋自有 db/logs, 以 spawn 之 `cwd` 指定), 全程不碰 repo 之 `db/`; 另以 `git archive <舊 commit> server src` 解到 `./tmp` 跑同一套探測當**負對照**, 證明探測有鑑別力(run01 檢查點 10 FAIL、本輪前 31 FAIL、現行 0 FAIL).
- **注入 ORM 失敗**: `WServOrm` 以 `new WOrm({url, db, cl: 表名})` 建表, 部署方可換包裝版 WOrm(須 function 非箭頭、鍵為 `cl`)來注入失敗, 驗「路由不回 ORM 原文」(sol#5 類).
- **被拒畫面之語系**: `csErrNotAdmin`／`csErrLogin` 之語系是伺服端注入之網頁語系, `setLang('cht')` 無效(`mUI.getLang` 先讀 window); 驗中文須以 `language:'cht'` 另起部署. `isDev()` 看網址含 `localhost`: 用 127.0.0.1 被拒即轉址, 用 localhost 停 60 秒.
- **Authorization 之測法**: fetch 會在送出前去除標頭值首尾空白, 無法測「尾端空白」. 舊碼 `strdelleft(auth, 7)` 下 `Basic <t>`／`Token <t>`(6 字元前綴)其實**被拒**(截掉權杖首字), 真正通過的是 7 字元前綴(`Digest <t>`、雙空白、任意 7 字元)——故 R-BEARER-01 條文「修前……使 `Basic <token>` 通過」與 `server/WWebPerm.mjs` 該處註解之敘述不準(README 已正, 見 perm-verify01 報告 N1); **已於 2026-11-23 twp1(第 598 項)以修前碼起後端實測並更正兩處**(證據 `spec/evidence/twp1-20261123/measure598.log`).
- **權限樹比對**: 權限樹之 `rules` 會列全部標的, 新增外部標的後清單變長; 比對須限種子標的子集.
- **先用既有 e2e 受影響集當整合探針**(run07): UI 子代理只能做靜態／Node 驗證, 真瀏覽器問題只有 e2e 看得到; 寫完 UI 後主責立刻序列跑改動範圍 e2e(run07 由此發現 array-form 15 案前提失效, 並證明既有標準圖零像素差異), 再派新案例.
- **新增 `server/tools/*` 檔或把新子夾放進 `server/` 前, 先 Grep 掃整個 `server/` 之靜態不變式**(run08): `unit-validateRows` SITE-NS-001(寫入站點全集; 離線工具於其 tools/ 段登記, 不要求驗證)與 `unit-refCascade` RC-503(server 端不得匯入／使用 JSON5; 用 JSON5 之工具須登記例外清單); 兩者皆在新檔落地後才轉紅, 先找出這類 walk 比跑完整套再逐個失敗省. 改 `syncAndReplaceTabs` 保留邏輯時另看 `unit-syncKeep`(SITE-SK)、`unit-syncKeepEntity`(SITE-KE).
- **全套中途決定改程式碼**(pm57): 已開跑之全套立刻終止重排(凍結碼才算數); 終止後確認無殘留行程、清掉自己遺留之 `test/_tmp/settings-e2e-<pid>-*.json`.
- **時限規劃**(run06／run07): 規劃輪次先倒推「最終驗證＋報告」所需時間再決定 e2e 範圍; 子代理跑長 e2e 前先講明截止時刻(單輪 4 小時; 單檔約 8 分、array-form 約 16 分級); 時限以實測 `date` 為準(感覺會差很多); e2e 無並行負載時比有負載快約 30%(grups 7 對 10 分).

## dev server proxy 重用連線與 TIME_WAIT 輕量量測(2026-11-07 pp347〔任務 20261107181536, 排程第 347 項〕; R-E2E-PROXY-01; 姊妹套件 w-web-sso 排程第 324 項先查得; 報告 `dnow/20261107181536/agent-out/pp347-修正報告.md`; 證據 `…\pp347-evidence\`)
- **修前／修後切換不必來回改 repo 檔**: vue-cli 之 `loadFileConfig.js:11` 先取環境變數 `VUE_CLI_SERVICE_CONFIG_PATH`(絕對路徑)。「修前」以 `git show HEAD:vue.config.js` 另存副本(`tmp/pp347/vue.config.before.js`)，在跑 mocha 之行程環境設該變數(`e2e-setup.mjs` 以 `spawn('npm run serve')` 不給 `env` 即繼承，dev server 讀到副本)；「修後」不設即用現行檔。起跑前以 `require('@vue/cli-service/lib/util/loadFileConfig.js')(process.cwd())` 印 `fileConfigPath` 與 `/api` proxy 之鍵確認選到哪一份(修前 `target,pathRewrite`、修後 `target,agent,pathRewrite`)；比來回編輯 repo 檔安全(中途中斷不會留半改狀態)。
- **全機 TIME_WAIT 不能直接歸因給本套件**: 取樣期間同機另有他套件 e2e(本機埠 8091／11108／8080／11005 等)與無關服務(7680)同時產生 TIME_WAIT，修後取樣窗尾甚至被他套件的突發拉到 1,259。歸因一律看**本實例埠**(8090／11006；自動換埠時為位移後之埠，e2e log 開頭印 `[e2e-port]`)，全機數字只當背景；取窗只取 mocha 實際起訖(`runMeasure.mjs` 在 `quiet-run --lock` 內寫 `window.json`，取鎖等待期間之取樣排除)。
- **兩欄都看、兩側分開算**: 本機埠＝服務埠者為伺服端先關，遠端埠＝服務埠者為用戶端先關。修後伺服端側 −86%，但用戶端側 +47%(608 → 893)：連線改重用後，每案 fresh browser 關閉時瀏覽器關自己的 keep-alive 連線(8090 之 497 ≈ 83 案 × 約 6)，agent 閒置連線逾時由 dev server 關。只報單側或只報全機會得出相反結論。
- **以新增四元組計量**: TIME_WAIT 存活約 2 分鐘，遠大於 5 秒取樣間隔，故以「本輪新出現之四元組」計新增量，現存數只用來看峰值(同一時刻兩側合計峰值 522 → 118)；取樣窗在 mocha 結束後再延 150 秒以涵蓋尾端。抽樣器 `twSampler.mjs`／彙整 `twSummary.mjs`／執行包裝 `runMeasure.mjs`／鏈 `chain.sh` 之副本隨報告證據保存(repo 內 `tmp/pp347/` 已清)。
- **本套件 `e2e-array-form` 屬中等請求量**: 修前每案 fresh browser、每頁 2 秒輪詢(`WServBroadcastClient.mjs:26,100`)，83 案共約 3,000 個伺服端先關 TIME_WAIT，遠小於姊妹套件之 12,001 次壓力案例(其 E2E-006)，故絕對改善量小於姊妹；本套件無同型壓力案例。
- **量測挑檔的依據是推定**: 候選 4 檔 dry-run 共 245 案，`e2e-array-form` 83 案、耗時 17.06 分(`e2eShard.json`)為案例數最多且最長，`e2e-concurrent-edit` 76 案、16.87 分；兩者皆一案一頁，故以案例數與耗時推定請求量，未逐檔實測請求數。
- **操作面**: ①`mocha --dry-run` 也走 e2e 鎖(只為數案例排了 5 分半，下次改用靜態數 `it`／`CASES`)；②同套件的測試鎖一律依序，探針排在長 e2e 之後會等到 e2e 結束(本輪一次等 14 分才跑到，且第一版探針因埠號隨機而假紅，再排一次)——短探針應在長鏈開跑前或兩輪之間插入；③背景指令與 `quiet-run --timeout` 都把排鎖等待算進去，長鏈一律 detached(`nohup bash tmp/pp347/chain.sh > … &`)分段輪詢；④守門 hook 會擋 `node -e` 內含 `fs.writeFileSync`，彙整腳本一律寫成 `.mjs` 檔(`twSummary.mjs` 加 `--win` 取窗)。
- **探針需正規化隨機埠**: 比對「修前修後後端收到之請求」時，`host`／`origin`／`x-forwarded-host`／`x-forwarded-port` 帶作業系統配發之隨機埠，須先換成記號再 `deepEqual`，否則恆假紅。

## e2e 單開自動換埠導入(2026-11-05 wp309〔任務 20261105000800, 排程第 309 項〕; R-E2E-PORT-01; 報告 `dnow/20261105000800/agent-out/wp309-修正報告.md`; 證據 `…\wp309-evidence\`; 本套件為第一個導入者, 給他套件之範本)
- **「全綠」不能證明沒殺到別人**: 修前以真實占用者(自建 http 監聽占 11006)跑 `e2e-init`, 20 passing／離開碼 0, 但占用者 PID 已被 `restartBackend` 之 `killForeignOnRestart`(依埠殺任何監聽者)殺死; 逐檔 runner 之 `killPortListeners(11006)` 在第一檔開跑前就殺了它; 占 8090 則是前端「沿用」占用者, `e2e-layout` 失敗且占用者被打到 2 次. 驗收一律看「占用者 PID 存活、仍回應、被測碼打到 0 次」(`tmp/wp309/scenario.mjs` 之形狀: 自建占用者 → 跑被測指令 → 占用者狀態 → 收尾回驗埠釋放), 不看測試綠不綠.
- **修前紅要在動手改碼之前跑**: 現況碼本身就是「修前」, 先跑三組(占後端埠、占前端埠、runner)存證, 再改; 之後不必另建舊碼副本.
- **本機 `netstat` 與 `Get-NetTCPConnection` 之狀態欄不可靠**: `netstat -ano` 把監聽中之埠列成 `FIN_WAIT_1`、漏列新起之監聽; `Get-NetTCPConnection` 之 `State` 為空(`-State Listen` 查無). 判「某 PID 是否在監聽、監聽哪些埠」改看 `RemotePort -eq 0` 之列(同套件 `listenerPids` 之作法). 套件文件早已寫明, 自己重寫時仍踩到(第一版以 netstat 解析, 監聽他埠者照殺).
- **`$ErrorActionPreference="Stop"` 之腳本內對單一 cmdlet 加 `-ErrorAction SilentlyContinue`, 會把「取表失敗」變成「表為空」, 下游就變成「全部視為未監聽而照殺」**(獨立審查之 sonnet 子代理指出; 單元測試以 `listenQuery` 注入「拋錯」與「空表」兩形狀守護, 變異 M8 證實可擊殺). 凡「查不到就不殺」之安全閥, 查詢失敗與查詢為空要分開驗.
- **單元測試不得依賴基準埠空閒**: 同一 mocha 行程(全套 `rest` 段)內 api 測試之後端一直占著 11006, 依賴「11006 空閒」之測試會整批 skip, 守護形同虛設. 占用情境改為「占得到就占, 已被占即視為已占用」, 期望位移由「首個空閒位移」動態算出; 只有「沒有占用 → 基準埠」(PR-001)必須 skip, 其證據改取全套 log 之 `[e2e-port] 埠 [11006, 8090](基準埠)` 行與單檔跑.
- **`unit-e2ePortShift` 之子行程要設 `E2E_PORT_HOLD`**: 該檔驗「位移量 → 實際埠」之對應, 導入自動換埠後 e2e-setup 載入即偵測, 本機有占用者時「未設位移」案會位移而假紅; `E2E_PORT_HOLD`(視同上層已保留)讓子行程沿用環境變數之位移、不偵測.
- **基準埠搬到 `test/tools/e2ePorts.mjs`**: `run-e2e-isolated.mjs` 不能 import `e2e-setup.mjs`(載入 playwright 與啟動設施), 又須與 e2e-setup 同一份基準埠與 `avoid`; 共用小模組載入時呼叫 `reserveE2ePorts`, 兩處皆自其匯入(ES 先評估被匯入者, 故早於任何取埠). `unit-e2ePortShift` PS-005 之基準埠字面站點隨之由 3 處改 2 處(皆在 e2ePorts.mjs).
- **被 `taskkill /F` 之行程所留預約, 下次開跑自動回收**: 情境驅動以 `taskkill /T /F` 終止 runner 後, 下一個行程印 `[e2e-port] 回收本專案之殘留預約(持有者 PID … 已結束): 依身分終止其記下之 N 個行程`——只殺身分(PID＋起始時間＋映像)相符者, 屬預期.
- **`avoid` 現為保險**: 基準埠 11006／8090 以間距 100 位移, 實際埠恆以 06／90 結尾, 不會落在 85xx; 列出寫死埠是防日後改基準埠或間距, 並以 PR-011 守護清單與實際寫死埠一致. 這些 api 層固定埠與他套件(w-web-api 8561～8565)之撞埠是規格 E8, 本輪未動.
- **歷史證據腳本也在掃描範圍**: `spec/evidence/perm-run01-20261025/scripts/run-rest.mjs` 仍匯入已移除之 `killPortListeners`(子代理審查發現), 已改與 runner 同形; 日後移除 `e2eLib` 轉出前, 先 `rg` 整個 repo(含 `spec/evidence`), 不只掃 `test/`.
- **獨立審查值得做**: 子代理(sonnet, 唯讀)讀 diff 找到 2 項真問題(上述 `SilentlyContinue`、`PR-011` 於 mocha 行程內 import `e2ePorts.mjs` 會實際保留埠)與 1 項漏網站點(`run-rest.mjs`), 約 11 分鐘; 其餘提問(子行程繼承保留下 `killOwnListeners` 是否殺得到)經實測證實可行(`post3-runner` 之子行程沿用 `[11106, 8190]`).

## 伺服器日誌依 D6 整理、自寫遮罩函數退場(2026-12-15 pl207〔任務 20261215170300〕; 帳本 R-LOG-01／02／03; ADR-053; 報告 `dnow/20261215170300/agent-out/pl207-修正報告.md`)

- **改站點前先 Grep 測試內釘住 log 形狀者**: 本輪第一次全套 unit 7 紅全是舊形狀被釘住(`raw` 鍵、`secrets` 參數、`from: from`、init 之 msg 原文、`err: undefined` 鍵); 改 `raw`→`err` 前以 `raw|rawRestore|msgForLog|maskRaw|secrets` 與事件名 Grep `test/` 即可一次列出, 先改寫測試再跑全套(全域 Step 2 第 6 點)。
- **「log 不含某值」要真寫入再讀檔, 不只攔替身**: `srLogInit({ logFd: <test/_tmp 下專用夾>, logInterval: 'hr' })` 取得真 srLog, 寫完 `await srLog.clear()`(刷出並關閉, 之後不可再寫)後讀 `*.log` 逐行 `JSON.parse`; `afterEach` 對每案之 log 全文掃一次「資料值哨兵」「雙向覆寫字元」「一筆紀錄恰一行」「皆有 event 與 time」(統計只認這兩鍵), 各案再做針對性斷言。記憶體副本之 `undefined` 鍵在 JSON 會消失, 比對鍵是否存在以讀回之物件為準。
- **子行程真後端＋marker 檔故障注入**(`test/tools/srLogChild.mjs`): 要驗路由層(hapi)與連線閘之 log, 需真後端; 資料庫夾放 `test/_tmp/` 自建 LMDB、埠 8563, 以 marker 檔讓 ORM 層於下一次呼叫拋「含欄位值之錯誤」(`WOrmFault`), 不改被測碼; 此類 api 測試不寫庫內版控資料, 但 `unit-e2e-lifecycle` 之 LC-004 會把它判為違規 → 於 `ISOLATED_NO_WRITE` 具名登記理由。
- **掃描型守門與行為測試分工**: 掃描(AST, `srLogArgsScan`)擋「新增站點把未經處置之值放進 srLog 引數」, 行為測試擋「實際落檔內容」; 鏡像根變異時分列兩欄, 兩者各自轉紅才算被殺。`fun-staLogs` 之 `err` 加回與檔名未經輪替檔名檢查, 行為測試(SW-016)以注入之 `scanFiles`／`scanTableFiles` 回報失敗即可觸發(列表檔含非輪替檔名、不可能之日期與小時、副檔名大小寫變體), 兩條掃描路徑各自斷言; 注入點(`opt.scanFiles`、`opt.scanTableFiles`、`opt.srLog`)使這類只在「讀檔失敗」時才寫之站點不需真的製造讀檔失敗。
- **期望值先實跑一次再釘**: SW-015 初稿依讀碼推論 syncCore 寫入失敗之 `err` 為 `(Error…)`, 實為 `(string)`(寫入層已把資料庫錯誤收斂為固定鍵字串再拋); 結果鍵站點之摘要視「收到的值是字串或 Error」而異, 測試用 `^\((Error|string)` 之形狀而不釘單一值, 並以「訊息原文不得出現」為主斷言。
- **`maskDiagText` 不遮裸權杖**: 只遮 `Bearer …`、`token=…` 等有上下文之形; 一串無標記之 32 字元十六進位不會被遮。請求端字串落檔前仍走 `logText`(單行化限長加上述形遮蔽), 真正之權杖不可進入 srLog 引數(以 SW-013 釘住形、以掃描守門擋變數)。
- **console 權杖行與舊 `safeCtl` 之差異**: wsemi `maskDiagToken` 另把 Cf 格式字元(如零寬空白)換成 `?`, 舊 `safeCtl` 不換; 只影響 console 之權杖摘要行(行為改變清單)。
- **結果鍵不可無條件照記**: 上游偶以字串 reject 夾帶資料庫訊息或資料值, 故 `logResKey` 先以形狀(英數字起頭、以英數字或 `_ . : - [ ]` 結尾(不得為空白)、其間 `_ . : - [ ]` 與空白、至多 128 字元)判定才照記, 其餘給 `getDiagBriefErr` 摘要; 第一輪鏡像根變異(拿掉形狀檢查)存活, 因既有案之 reject 值皆為 key 形 → 補 SW-014 以信箱、姓名、等號、斜線、換行、超長之字串逐一斷言。
- **變異驗證存活之處理**: 24 項首輪存活 1(M19)、只被守門殺 1(M07, 外部同步寫入失敗之 `err`)→ 各補 SW-014、SW-015 後轉為被行為測試殺死; 工具(`mutcheck`)只變異 `src/`, 本輪自寫鏡像根驅動(複製 `server/`、`src/`、測試與其輔助, 先證未改基準全綠, 單點變異後逐一還原並比對雜湊)。
- **Write／Edit 之 `\uXXXX` 會被解碼**: 測試內雙向覆寫字元一律寫 `\u{202E}` 形(帶花括號者不被解碼), 寫入後 Grep 回驗; 否則檔內變成字元本身而照常執行, 亦無警告。
- **private-guard(本機路徑)順手改寫**: 本輪動過之檔內舊有之以磁碟機代號開頭之主控根絕對路徑, 一律改為 `<主控根>/…`(腳本逐檔回報命中數, 改完 Grep 回驗)。
