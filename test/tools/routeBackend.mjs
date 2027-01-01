//起停 test/tools/routeChild.mjs 之獨立後端, 並提供打 API、讀 srLog、以 IPC 指定注入函數回傳之函數(供 api-accessRoute、api-editModeSave、api-appIdentity、api-adminRecheck、api-injectReturn 使用).
//資料庫、log 與目前目錄皆在 test/_tmp/<name>/ 之下, 不寫專案之 ./logs、開發資料庫與 dist/
import fs from 'fs'
import path from 'path'
import { spawn } from 'child_process'
import { fileURLToPath } from 'url'
import obj2u8arr from 'wsemi/src/obj2u8arr.mjs'
import u8arr2obj from 'wsemi/src/u8arr2obj.mjs'
import execProcessKillPid from 'wsemi/src/execProcessKillPid.mjs'

const projRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

let sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))


//rmDir: 刪除暫存夾(上一輪之子行程剛結束時 Windows 上可能暫時占用, 以 fs.rmSync 之重試處理)
let rmDir = (fd) => fs.rmSync(fd, { recursive: true, force: true, maxRetries: 20, retryDelay: 150 })


//tokenOf: 使 getUserByToken 反查得指定物件之權杖(見 routeChild.mjs)
let tokenOf = (user) => `ext-${Buffer.from(JSON.stringify(user), 'utf8').toString('base64url')}`


/**
 * 起一個獨立後端
 *
 * @param {String} name 輸入暫存夾名稱(test/_tmp/<name>/)
 * @param {Integer} port 輸入監聽埠(須登記於 test/tools/e2ePorts.mjs 之 OTHER_TEST_PORTS)
 * @param {Object} [opt={}] 輸入 WWebPerm 之建構選項(serverPort 與 logFd 由子行程帶入)
 * @param {Function} [prepare] 輸入起動前之準備函數, 傳入子行程之目前目錄路徑(供預先放入 dist/ 之檔案)
 * @returns {Promise} 回傳 Promise, resolve 為 { base, fdCwd, ipc, rpc, readLog, waitLog, output, stop }; output() 為子行程至今之 stdout 與 stderr
 */
async function startRouteBackend(name, port, opt = {}, prepare = () => {}) {
    let fdTmp = path.join(projRoot, 'test', '_tmp', name)
    let fdDb = path.join(fdTmp, 'db')
    let fdLog = path.join(fdTmp, 'logs')
    let fdCwd = path.join(fdTmp, 'cwd')
    let base = `http://127.0.0.1:${port}`
    rmDir(fdTmp)
    for (let fd of [fdDb, fdLog, fdCwd]) {
        fs.mkdirSync(fd, { recursive: true })
    }
    prepare(fdCwd)

    //child
    let params = JSON.stringify({ dir: fdDb, logFd: fdLog, port, opt })
    let child = spawn(process.execPath, [path.join(projRoot, 'test', 'tools', 'routeChild.mjs'), params], { cwd: fdCwd, stdio: ['ignore', 'pipe', 'pipe', 'ipc'], windowsHide: true })
    let out = ''
    let exited = false
    let wakes = new Set()
    let wake = () => {
        for (let f of [...wakes]) {
            f()
        }
    }
    for (let st of [child.stdout, child.stderr]) {
        st.on('data', (d) => {
            out += String(d)
            wake()
        })
    }
    child.on('exit', () => {
        exited = true
        wake()
    })

    //stop
    let stop = async () => {
        if (!exited) {
            let pm = new Promise((resolve) => child.once('exit', resolve))
            await execProcessKillPid(child.pid).catch(() => {})
            await pm
        }
        rmDir(fdTmp)
        let fdParent = path.join(projRoot, 'test', '_tmp')
        if (fs.existsSync(fdParent) && fs.readdirSync(fdParent).length === 0) {
            fs.rmdirSync(fdParent)
        }
    }

    //等 READY(子行程於開始監聽後輸出)
    await new Promise((resolve, reject) => {
        let timer = null
        let chk = () => {
            let isReady = /^READY$/m.test(out)
            if (isReady || exited) {
                clearTimeout(timer)
                wakes.delete(chk)
                if (isReady) {
                    resolve()
                }
                else {
                    reject(new Error(`子行程未輸出 READY 即結束; 輸出尾段: ${out.slice(-800)}`))
                }
            }
        }
        timer = setTimeout(() => {
            wakes.delete(chk)
            reject(new Error(`45 秒內子行程未輸出 READY; 輸出尾段: ${out.slice(-800)}`))
        }, 45000)
        wakes.add(chk)
        chk()
    }).catch(async (err) => {
        await stop()
        throw err
    })

    //ipc: 送一個指令並等其回覆
    let nId = 0
    let ipc = (cmd, more = {}) => new Promise((resolve) => {
        let id = ++nId
        let onMsg = (m) => {
            if (m.id === id) {
                child.off('message', onMsg)
                resolve(m.r)
            }
        }
        child.on('message', onMsg)
        child.send({ id, cmd, ...more })
    })

    //rpc: 直打資料通道 POST /api/main(w-converhp 協定); 回 { state:'success', output } 或 { state:'error', msg }(傳輸層拒絕者 msg 為 'permission denied')
    let rpc = async (func, args, token, sysToken = token) => {
        let headers = { 'Content-Type': 'application/octet-stream' }
        if (token !== null) {
            headers.Authorization = `Bearer ${token}`
        }
        let r = await fetch(`${base}/api/main`, {
            method: 'POST',
            headers,
            body: Buffer.from(obj2u8arr({ func, input: { __sysInputArgs__: args, __sysToken__: sysToken === null ? '' : sysToken } })),
        })
        let o = u8arr2obj(new Uint8Array(await r.arrayBuffer()))
        if (o !== null && typeof o === 'object' && 'error' in o) {
            return { state: 'error', msg: String(o.error) }
        }
        let m = o.success.output
        if (m !== null && typeof m === 'object' && !Array.isArray(m) && 'state' in m) {
            return m.state === 'success' ? { state: 'success', output: m.msg } : { state: 'error', msg: m.msg }
        }
        return { state: 'success', output: m }
    }

    //readLog: 讀 logFd 下全部 JSON 行
    let readLog = () => {
        let rs = []
        for (let fn of fs.readdirSync(fdLog).sort()) {
            let fp = path.join(fdLog, fn)
            if (!fs.statSync(fp).isFile()) {
                continue
            }
            for (let ln of fs.readFileSync(fp, 'utf8').split(/\r?\n/)) {
                try {
                    rs.push(JSON.parse(ln))
                }
                catch (err) {} //最後一行可能尚未寫完
            }
        }
        return rs
    }

    //waitLog: srLog 非同步落檔, 輪詢至略過前 n0 行後有符合 pred 之行(逾時即拋錯); 回 { line, lines }(lines 為第 n0 行起之全部)
    let waitLog = async (pred, n0 = 0, ms = 20000) => {
        let tEnd = Date.now() + ms
        let lines = []
        while (Date.now() < tEnd) {
            lines = readLog().slice(n0)
            let line = lines.find(pred)
            if (line) {
                return { line, lines }
            }
            await sleep(100)
        }
        throw new Error(`${ms} ms 內 srLog 未見預期之行; 實得 ${JSON.stringify(lines.map((o) => [o.event, o.msg])).slice(0, 600)}`)
    }

    return { base, fdCwd, ipc, rpc, readLog, waitLog, output: () => out, stop }
}


export { startRouteBackend, tokenOf }
