# 累積經驗(較早之章節)

本檔由 `experience.md` 於 2026-12-26 抽出(只搬移,標題與內容不變),索引見該檔.內文之「本檔」「上節」等為抽出前之說法.

## 授權合併現況刻畫與改法比較(2026-10-21 run01, 第 101 項; 不改產品程式, 報告 `dnow/20261021095534/agent-out/run01-刻畫與比較報告.md`)
- **合併對每個管理對象獨立, 先用它縮空間**: 「第一個 AND 項」由項目順序決定、與鍵無關, 其餘運算逐鍵——故單一管理對象(狀態 y／n／未列 × 模式)的窮舉涵蓋任意個管理對象; 以真函數驗證投影性質(CH-PROJ-001)後, 3 管理對象只窮舉到 3 項、更深結構用 1 管理對象窮舉. 順序相依的精確判據: 某對象上「無 OR ∧ 無 n ∧ ≥1 個 AND 為 y ∧ ≥1 個 AND 未列」.
- **候選語意不重寫解碼流程, 取真函數回傳的 `grups` 樹重新合併**: `getUserRules` 回傳的 `grups[].data._pemis[].data._rules` 已是解碼＋濾除後的樹; 候選只換 `mergeRules` 並依同一方式展開, 候選 S0(複製的 mergeRules)必須在每一格等於真函數(保真檢查), 比較才在同一棵樹上. 注意 `getUserRules` 會就地寫入傳入的表列(`_pemis`／`_rules`), 每格要用全新物件.
- **「既有測試受影響」用模組載入掛鉤量**: `node --import register.mjs` 以 `module.register` 的 resolve 掛鉤把 `*/plugins/mShare.mjs` 導向 `tmp/` 內的變異複本(`src/` 零改動); 經 `NODE_OPTIONS=--import=…` 連後端子行程(api 測試所起)一併套用. 複本相對匯入要改絕對 URL, 讀原檔先把 CRLF 轉 LF 再做字串錨點取代(`mShare.mjs` 為 CRLF).
- **候選對現行的單調關係**: S1 ≤ S3 ≤ S0 ≤ S2(逐順序、逐管理對象); S1(未列＝n)恆等於「現行套在補齊未列為 n 之資料」(編輯器重存即如此), 例外是無權限的 AND 群組(沒有 crules 可補).
- **編輯器重存會把『未列』寫成顯式 n**(真瀏覽器實測 1→22): 與現行「有 OR + 稀疏 AND: 未列＝不約束」衝突, 重存可靜默撤權; run02 R3 只證明『未變更存檔』授權不變, 稠密化不在其內. 外審才抓到(sol R10)——「存檔不變」類論證要問『存檔會改寫哪些欄位』.
- **審查者以顯示用複本代替存檔路徑會誤報**(minimax F7): `VeGrupBlngUsers.revRows` 是顯示重算, 實際存檔在 `doSave` 的 `kpGrupNew`(只含 isActive=y); 真瀏覽器探測(E1／E2: 5 項→1 項)可裁決. 凡審查者與我對編輯器寫出形狀的判斷不同, 直接跑真瀏覽器探測.
- **探測 e2e 元件的最小手法**: 借 `e2e-array-form` 的 `withPage`／`openBelongDialog`／`toggleDialogEnable`／`clickDialogSave`／`saveAndWaitModal`＋`dismissResultModal`(結果 modal 不關會擋住下一個 `gotoXxx`), 以 `callRpc('<表>.select')` 讀庫; 對話框列勾選為 `.ag-selection-checkbox input`, 勾選後工具列多一顆刪除鈕(以前後 `div[role=button] svg path` 差集定位).
- **事故**: 在一次 Bash 指令內用 `cd` 後, 工具工作目錄跟著改(後續相對路徑全錯, 變異腳本以 `path.resolve('.')` 取根而讀到錯誤目錄); 腳本一律寫死絕對根, 不用 `cd`.

## 授權合併規則改為對稱交集、排序保護移除(2026-10-21 run04, ADR-033; 使用者最終裁示 `R-AUTH-MERGE-00`; 報告 `dnow/20261021095534/agent-out/run04-修正報告.md`)

- **規則一改，先問「它對每種輸入形狀要求什麼」才寫碼**: 裁示只講「未給＝n、先 OR 後 AND」, 但第 4 條(交換律含陣列元素序)連帶逼出兩個裁示沒寫的形狀——同一 `crules` 陣列重複列同名規則(舊: 後者覆蓋, 順序相依)與無規則的 AND 項(舊: 排前全 n、排後無影響)。這類「衍生決定」要在 ADR 與回報明列請使用者確認, 不要默默選。
- **刻畫測試轉規格時, 保留舊規則為 `mergeLegacy` 而不是刪掉**: 部署前稽核(`authMergeReport --audit`)需要「新規則 vs 舊規則」之差異; 同時以**獨立的集合式參考實作 `mergeSpec`**(不共用 `objOR`／`objAND` 程式碼)做保真比對, 才不會「用被測物驗被測物」。窮舉掃描的檢查項改為 fidelity=0、retract=0(新 ⊆ 舊)、新規則 dependent=0, 舊規則的順序相依 combo 數與差異量固定於 GOLD。
- **「只會收回」要用窮舉證, 不是用推論宣稱**: 9 組共 223,384 格＋隨機 3,000 組逐格逐管理對象驗 新 ⊆ 舊。注意「基底為空時加一個 AND 項會授權」(AND-only 以該項為基底)是規則第 3 條之必然, 新舊相同, 測「啟用 AND 只會收回」時基底須非空(SP-REAL-005)。
- **移除保護機制時加反向守護**: 刪 `keepKeyOrder`／`getKeyOrderLost`／`getKpWriteLost` 後, `unit-cvKpToObj` SITE-AD-003 改為「原始碼出現這些名稱即紅、三檔不得復活、`authLossyBlocked` 文字不得再提順序」, 避免日後有人照舊文件加回。
- **自己寫的新測試也要先紅再綠, 且逐條核對預期值的來源**: SP-MIN-001 第一版把舊規則「有 OR 時結果取決於哪一項是 OR、與儲存順序無關」寫成與順序有關(預期值抄反), 另 `fmtResult` 對 targets 子集漏傳第二參數——兩個都是測試自身的錯, 不是產品缺陷; 以對 HEAD 碼的副本(`tmp/run04/redcheck/`)實跑得 35 敗, 對新碼 55 過, 才算有靈敏度。
- **變異驗證在副本上做, 且要處理換行**: repo 檔為 CRLF, 多行字串比對在副本上先統一成 LF 再替換(第一輪 4 個變異因此「未套用」而差點被當成「被抓到」——腳本須驗每處替換恰命中 1 次); 10 種變異(`tmp/run04/mutate-merge.mjs`)全數被抓。
- **api／e2e 共用固定 port 與 `./db`, 平行子代理只能做單元層**: 本輪三個設計/實作子代理與主責平行, 約定 BC 子代理獨佔 11006／8090／`./db` 的視窗(跑 api 測試), 主責此期間只跑 unit; e2e 與全套待 BC 結束後序列執行。
- **帳本／經驗檔被 `.gitignore`(`CLAUDE*.md`), 其變更不在 `git diff`**: 給外審的副本須含整份並於簡報點名, 否則審查者無法證明前後。
- **改鍵／改名後, 舊字面要全庫掃, 含帳本、ADR、流程 spec 與測試檔頭**: 把兩入口的 `kmx` 鍵統一為 `tabWriteKey` 後, 只寫了新條目(R-WRITE-LOCK-01), 帳本 148／185 行、ADR-012／025／031、五份流程 spec 之 019／041a 步驟、`api-doubleclick` 檔頭與 `WWebPerm` 註解仍留舊鍵字面共 12 處, 被增量外審(mmd-N1)逐處指出。掃法: `rg -n "kmx\('(updateTabItems|syncAndReplaceTabs):"`。
- **「共用同一把鎖」要守的是實例, 不只鍵字面**: 兩處鍵字面相同而 `pmKeyMutex()` 實例不同時互斥失效, 原 SITE-KC-007 只比字面(外審變異 M3 全綠); 補「server 內 `pmKeyMutex()` 恰一處、`procCore(` 收同一個 `kmx`」。
- **e2e「UI 寫入 → 換頁 → 開對話框」須等前端 store 同步**: 對話框以開啟當下的 store 列出各列, 資料通道推播晚於成功訊息; AF-013b 於全套中失敗(實得 undefined = 新群組未列出), 單跑 4／4 過、加 CPU 負載後約 3／10 敗(修前後端副本亦有 1／6), 加 `waitUntilExist` 等 `window.$vo.$store.state.grups` 含新列後 8／8 過。不要以放寬斷言或加固定 sleep 處理。負載重現用 `tmp/run04/burn.mjs`(寫死 workers 數), 但「負載」與耗時不成正比(失敗亦出現在 21 秒的快跑), 以多次重跑計次為準。
- **在 Bash 工具內用 `cd` 會改掉後續呼叫的 cwd**(本輪一次 `cd tmp/quiet-run` 後環境標頭之主目錄跟著變): 要在他處跑指令用 `--cwd`／`git -C`／絕對路徑; 已誤切時以絕對路徑續行, 不用 `cd` 切回(本輪另一次 `cd /c/opensrc` 被工具重設)。

## 關聯對話框容錯／身分配對／屬性鍵與文件校正(2026-10-21 run03; F-22／F-24／F-25; 報告 `dnow/20261021095534/agent-out/run03-修正報告.md`)
- **反向關聯對話框有「兩處」索引配對, 只修存檔不夠**: `doSave` 以 `get(users, kr)` 取快照列(F-24 點名), 但 `revRows`(切換 enable／mode 時重算標籤列)也以 `rows[ku]` ↔ `users[ku]` 配對, 且**存檔寫出的內容(`kpGrupNew`)正是由 `revRows` 寫進列的 `grups` 算出**——store 於開框後重排, 只改 `doSave` 仍會把別人的標籤寫進正確的列. 兩處皆須以 id 配對(`pairRowsToSnapshot`); 靜態不變式 SITE-RP-001 掃 `get(users|grups, kr…)` 與 `get(rows, `${ku}…`)` 兩型.
- **e2e 斷言「其他列沒被改寫」須用授權等價, 不能用字串逐字**: 關聯對話框存檔時凡解碼後內容與欲寫出者不同(陣列形式含停用項、缺 mode 項)即改寫為最小的物件形式並丟停用項(授權不變)——第一版 AF-014 以 `assert.equal(u.cgrups, b.cgrups)` 在修後也紅(`[{"name":"arr-g",…},{M1 停用},{M2 缺 mode}]` → `{"arr-g":{…}}`). 改為 `effectiveSet`(有效啟用元素之「名稱:mode」排序集合). base seed 之授權字串是 JSON5(多行、鍵不加引號), 測試端解析用 `json5` 不用 `JSON.parse`.
- **修前紅要先在 HEAD 驗, 且驗斷言本身對「修後綠」可滿足**: AF-014 第一次 HEAD 紅是紅在「過嚴之逐字斷言」而非錯綁本身; 放寬斷言後另以「把兩個元件暫時換回 `git show HEAD:…` 版再跑 AF-013／014, 須全紅, 還原後 sha1 相同」(`tmp/run03/mutate-e2e.mjs`)確認新斷言仍抓得到錯綁.
- **工具陷阱(本輪踩到, 三個)**: ①Git Bash 的 `grep -c $'\r' 檔` 因 MSYS 文字模式吃掉 CR 而對 CRLF 檔回 0 或總行數, 不可用來判行尾——用位元組掃描(`tmp/run03/eol.mjs`); 本 repo 行尾混用(`src/plugins/mShare.mjs` 為 CRLF, 其餘多為 LF), 變異腳本之植入字串須依檔案實際行尾轉換, 否則「植入點命中 0 次」. ②`spawnSync(cmd, args, { shell: true })` 不替引數加引號, `--grep "A|B"` 之 `|` 被 cmd 當管線 → mocha 只跑 `--grep A` 且管線後半「找不到命令」回 255, 變異被判「已殺」是**假陽性**; 含 `|` 之 grep 引數要自行加雙引號, 且以 `exit` 與 `failing` 數雙重確認被殺原因. ③`quiet-run` 之實際路徑是 `tools/quiet-run.mjs`(非 `tools`).
- **背景跑 e2e 時不得改 `src/`**: 前端為 dev server(webpack 熱更新), 改檔會使進行中之 e2e 讀到半新半舊之碼; 兩個 e2e 行程也不可並行(同一 `./db`). 以「先跑完修前紅 → 再改碼」排序, 文件工作(不動 `src/`、`server/`)可與 e2e 並行.
- **多文件校正以檔案分工, 以 w-dispatch-ai detached 並行**: ADR 檔一人、`spec/流程_*.md` 分兩組(授權相關 7 檔／清單與導覽 7 檔), 主責同時寫碼; 校正員完成後主責才以「exact-string 替換並斷言恰命中一次」之 node 腳本(`tmp/run03/edit-spec-run03.mjs`, 先備份)把 F-22／24／25 之 spec 文字寫入同三份 spec, 避免編輯衝突. 簡報須明列「待裁示項之語意文字不得更動」之清單(F-01～F-08、F-14、F-23 各對應之 ADR／spec 句).
- **CLAUDE*.md 在 `.gitignore` 內**: `git diff` 看不到帳本／經驗檔之變更; 給外審之副本含整份檔案, 簡報須點名「帳本三條新規則在檔內、不在 diff」.
- **F-24 的範圍外觀察(未修, 已入 ADR-032／spec 已知落差)**: 反向關聯對話框存檔以對話框之列整表寫回(`updateUsers`／`updateGrups` 為整表 diff), 開框期間他人新增之使用者／群組不在列內而被刪除, 他人之 `order` 重排被覆蓋——只修「寫到對的列」, 不修「不覆蓋他人同時之增刪」(ADR-031『最後寫入者勝』同源; 根治須改為以快照為底套用變更, 屬產品決定).
- **「以列索引配對」的同類全掃要連「等價寫法」一起掃(外審補出 3 類)**: 主責只掃了 `get(users, kr…)`／`rows[ku]`; 外審(sol)另找出 ①清單頁開直接編輯器對話框後 `.then` 以**開框時捕獲之 `kr`**回填(非同步等待後才用, store 更新會重建 `opt.rows`)——以真瀏覽器變異(換回 HEAD 版)確證 AF-014e 修前紅, 且真的寫到錯位的使用者; ②批次勾選以 `name` 把顯示列對回 `opt.rows`(使用者 name 允許重複); ③靜態不變式只認字面寫法, `users[kr]`／`pairs[kr] || users[kr]`／`let kr = k`／拒存守門停用皆可規避. 對策: 掃的是「**跨非同步等待還持有的索引／以非唯一鍵定位**」這一類, 不是某個函數名; 把壓縮索引之還原(`krs`／`matched`)收進純函數以便單元測試, 靜態不變式只當輔助, 行為由 e2e 變異(HEAD 版、`kr = k`、守門停用)證明.
- **外審之測試弱點要用自己的變異回驗**: sol／minimax 各自在副本用獨立程式變異本輪新增之單元測試(多數被抓到), 指出之漏判(靜態層)我以 `tmp/run03/mutate.mjs`(單元層)與 `mutate-e2e2.mjs`(e2e 層)重現並補測試後, 再確認全部被抓到才採納「已補」之結論; 兜底 `catch` 無自然觸發路徑, 只能靜態不變式＋一次性變異實驗(拿掉 `mergeRules` 之略過 → 回應變 `cannotGetUserRules`)證明.
- **帳本之「盤點指令」要拿修前之檔案實跑**: R-REL-PAIR-01 第一版指令把索引變數硬寫成 `ku`, 漏盤 VePemiBlngGrups 之 `kg`(minimax R3); 以 `git show HEAD:檔 | rg 指令` 實測兩個元件各 4 處才算站點全集.
- **關聯對話框存檔不是逐字保留(外審 minimax R6)**: 凡解碼後內容與欲寫出者不同即改寫為最小物件形式, 「歸屬未變 ⇒ 字串逐字不動」只對「解碼失敗列」與「本即最小之物件形式列」成立; 文件與測試標題不得寫「逐字不變」, 一律寫「有效歸屬（含順序）不變」.
- **改定位鍵(name → id)前先確認資料來源真的帶該鍵——第二輪外審抓到主責自己引入之功能迴歸**: 採納第一輪外審(sol R2)把 VeGrupBlngUsers 三個批次勾選函數改以 `r.id` 定位, 但 `rowsEff` 取自 `getDisplayData()`; w-aggrid-vue 之 `getDisplayData` 只回「顯示中之欄位」(此對話框為 name／enable／grupsNames, **不含 id**), `kpRow[undefined]` 使三顆按鈕完全失效。單元/靜態不變式(SITE-RP-006 只比對字面)與當時全部 e2e 皆綠——**該按鈕原本沒有任何測試**。對策: ①以 `getApi().forEachNodeAfterFilterAndSort` 取完整列(`getDisplayRows`); ②補真瀏覽器 AF-015(點三顆按鈕、含兩位同名使用者; 修前〔name〕與第一版〔id 但無 id 來源〕皆紅); ③靜態不變式加「資料來源」錨定。教訓: 修完要把「被我改到的功能」本身點一遍, 不能只信既有測試綠; 凡以靜態字面守護者, 同時要有一條會真的點它的行為測試。
- **`forEach` 與 `for…of` 對稀疏陣列不同**: 把走訪改成 `rows.forEach((r, kr) => …)` 以取得索引時, 空洞被跳過, `pairs` 與 `rows` 不再等長、空洞不列入 missing(fail-closed 守門變鬆); 以索引迴圈並補 PR-ID-015。
- **外審的「誤報」要拿原始碼證**: minimax2 R8 稱 `effectiveList` 漏算純量形式 `{"G":"y"}`; 實際 cgrups／cpemis 缺 mode 者伺服端 `mergeRules` 本就不納入(ADR-030), 故不算有效項, 與 `activeNamesOf`(isActive 為 y)口徑不同屬刻意——已在 helper 註明, 不改行為。
- **「已有的檢查」不等於「決定要的行為」——先實測現況再寫測試(F-02／F-14, run04 BC)**: 任務書以為後台缺名稱唯一檢查, 實測後台 `ckKey` 早已拒同名(缺口只在外部同步); 真正的新發現是歷史重複存在時, 以 name 為鍵之 `ltdtDiffByKey`(內部 `Map(name → 列)`)把同名兩列併成一列, 改名「先出現之一列」時新名稱走 add、id 已存在被 insert 略過, 改名靜默遺失仍回成功(NU-011 修前紅; 改名後出現之一列則正常, 所以只測一個方向會漏)。凡「某鍵允許重複之資料」+「以該鍵為對應鍵之 diff」皆有此形狀; 修法是庫內有重複才改以 id 對應, 一般情形行為逐位元不變。
- **api 測試之 after 須先自行 delAll 本檔之 from, 再 restartBackend(reseed)**: mocha 進程持有 lmdb 映射(getWoItems)時 reseed 的刪 ./db 必然失敗而退化為 upsert, 不會移除測試列(e2e-setup wipeDbVerified 之 strict:false 註解); 只靠 reseed 收尾會把測試列留給同進程後續檔(api-mapKey 因此在 after 內逐一 delAll)。
- **切換 mappingBy 之 api 測試不必 reseed 即可保留資料**: restartBackend 預設不 reseed(DB 保留), 可先以預設 mappingBy=id 同步入「對應鍵重複」之歷史資料(此時合法), 再切 email 驗登入多筆拒絕——這正是真實部署之成因, 比單元替身更直接。
- **新增錯誤鍵須同時動既有測試之預期**: 把群組／權限之名稱重複由 saveRowFieldDuplicate 改為 nameDuplicate 影響 api-updateTabs 兩案、unit-procCore-updateTabItems UNIT-UTI-006、unit-procCore-writeValidate WV-ERR-003; 先 grep 舊鍵之全部引用(測試與 spec)再改, 並於 ADR 載明為刻意行為變更, 不是放寬測試。
- **前端與伺服端各有一半時, 只改一邊不算完成**: 「歷史重複不得使所有存檔失敗」之伺服端已容忍, 前端 errItemsByName 仍擋存(src/components 為併行修改範圍未動), 已於 ADR-034 與兩份清單 spec 之〈已知落差〉列為缺陷(待修)交主責, 不當作已解決。
