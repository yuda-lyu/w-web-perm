import { parentPort } from 'worker_threads'

//測試用 worker: 收到訊息後既不回覆亦不結束(模擬 worker 停滯), 供 unit-staInforGuard 驗證 callWorker 之逾時路徑
parentPort.on('message', () => {})
