import ModbusRTUConstructor from 'modbus-serial'
import { createPrefixedLogger, noopLogger } from './logger.js'
import type { ModbusLogger } from './logger.js'
import type {
  CoilWriteRequest,
  CoilsWriteRequest,
  ModbusSessionConfig,
  ModbusSessionSnapshot,
  ModbusSessionState,
  RegisterReadRequest,
  RegisterWriteRequest,
  RegistersWriteRequest,
  RetryPolicy,
} from './types.js'

const DEFAULT_TIMEOUT = 2000
const DEFAULT_UNIT_ID = 1
const DEFAULT_RETRIES = 0
const DEFAULT_RETRY_DELAY_MS = 200

interface BooleanReadResponse {
  data: boolean[]
}

interface NumberReadResponse {
  data: number[]
}

interface ModbusClient {
  connectRTUBuffered(
    path: string,
    options: {
      baudRate?: number
      dataBits?: number
      stopBits?: number
      parity?: 'none' | 'even' | 'odd' | 'mark' | 'space'
    },
  ): Promise<void>
  connectTCP(host: string, options: { port: number }): Promise<void>
  setTimeout(duration: number): void
  setID(id: number): void
  readHoldingRegisters(address: number, quantity: number): Promise<NumberReadResponse>
  readInputRegisters(address: number, quantity: number): Promise<NumberReadResponse>
  readCoils(address: number, quantity: number): Promise<BooleanReadResponse>
  readDiscreteInputs(address: number, quantity: number): Promise<BooleanReadResponse>
  writeRegister(address: number, value: number): Promise<unknown>
  writeRegisters(address: number, values: number[]): Promise<unknown>
  writeCoil(address: number, value: boolean): Promise<unknown>
  writeCoils(address: number, values: boolean[]): Promise<unknown>
  close(callback?: () => void): void
  on(event: 'error', listener: (error: unknown) => unknown): unknown
  on(event: 'close', listener: () => unknown): unknown
}

function delay(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms))
}

export class ModbusSession {
  private readonly sessionId: string
  private readonly client: ModbusClient
  private readonly logger: ModbusLogger
  private config: ModbusSessionConfig
  private state: ModbusSessionState = 'idle'
  private lastConnectedAt: number | null = null
  private lastError: string | null = null
  private operationQueue: Promise<unknown> = Promise.resolve()
  private connectPromise: Promise<ModbusSessionSnapshot> | null = null
  private closePromise: Promise<void> | null = null

  constructor(sessionId: string, config: ModbusSessionConfig, logger: ModbusLogger = noopLogger) {
    this.sessionId = sessionId
    this.config = config
    this.client = new (ModbusRTUConstructor as unknown as { new (): ModbusClient })()
    this.logger = createPrefixedLogger(logger, `modbus-session:${sessionId}`)
    this.bindClientEvents()
  }

  updateConfig(config: ModbusSessionConfig) {
    this.config = config
  }

  getSnapshot(): ModbusSessionSnapshot {
    return {
      sessionId: this.sessionId,
      type: this.config.type,
      state: this.state,
      connected: this.state === 'connected',
      lastConnectedAt: this.lastConnectedAt,
      lastError: this.lastError,
      config: this.config,
    }
  }

  async connect() {
    if (this.state === 'connected') {
      return this.getSnapshot()
    }

    if (this.connectPromise) {
      return this.connectPromise
    }

    this.connectPromise = this.performConnect()
    return this.connectPromise
  }

  async close() {
    if (this.closePromise) {
      return this.closePromise
    }

    this.closePromise = this.enqueue(async () => {
      if (this.state !== 'connected' && this.state !== 'error' && this.state !== 'connecting') {
        return
      }

      await this.performClose()
    }).finally(() => {
      this.closePromise = null
    })

    return this.closePromise
  }

  async readHoldingRegisters(request: RegisterReadRequest) {
    return this.enqueue(() =>
      this.withRetries(request, async () => {
        await this.ensureConnected()
        this.setUnitId(request.unitId)
        const response = await this.client.readHoldingRegisters(request.address, request.quantity)
        return response.data
      }),
    )
  }

  async readInputRegisters(request: RegisterReadRequest) {
    return this.enqueue(() =>
      this.withRetries(request, async () => {
        await this.ensureConnected()
        this.setUnitId(request.unitId)
        const response = await this.client.readInputRegisters(request.address, request.quantity)
        return response.data
      }),
    )
  }

  async readCoils(request: RegisterReadRequest) {
    return this.enqueue(() =>
      this.withRetries(request, async () => {
        await this.ensureConnected()
        this.setUnitId(request.unitId)
        const response = await this.client.readCoils(request.address, request.quantity)
        return response.data.map((item: boolean) => (item ? 1 : 0))
      }),
    )
  }

  async readDiscreteInputs(request: RegisterReadRequest) {
    return this.enqueue(() =>
      this.withRetries(request, async () => {
        await this.ensureConnected()
        this.setUnitId(request.unitId)
        const response = await this.client.readDiscreteInputs(request.address, request.quantity)
        return response.data.map((item: boolean) => (item ? 1 : 0))
      }),
    )
  }

  async writeRegister(request: RegisterWriteRequest) {
    return this.enqueue(() =>
      this.withRetries(request, async () => {
        await this.ensureConnected()
        this.setUnitId(request.unitId)
        await this.client.writeRegister(request.address, request.value)
        return true
      }),
    )
  }

  async writeRegisters(request: RegistersWriteRequest) {
    return this.enqueue(() =>
      this.withRetries(request, async () => {
        await this.ensureConnected()
        this.setUnitId(request.unitId)
        await this.client.writeRegisters(request.address, request.values)
        return true
      }),
    )
  }

  async writeCoil(request: CoilWriteRequest) {
    return this.enqueue(() =>
      this.withRetries(request, async () => {
        await this.ensureConnected()
        this.setUnitId(request.unitId)
        await this.client.writeCoil(request.address, request.value)
        return true
      }),
    )
  }

  async writeCoils(request: CoilsWriteRequest) {
    return this.enqueue(() =>
      this.withRetries(request, async () => {
        await this.ensureConnected()
        this.setUnitId(request.unitId)
        await this.client.writeCoils(request.address, request.values)
        return true
      }),
    )
  }

  private async performConnect() {
    try {
      if (this.state === 'connected') {
        return this.getSnapshot()
      }

      this.state = 'connecting'
      try {
        if (this.config.type === 'serial') {
          await this.client.connectRTUBuffered(this.config.path, {
            baudRate: this.config.baudRate ?? 9600,
            dataBits: this.config.dataBits ?? 8,
            stopBits: this.config.stopBits ?? 1,
            parity: this.config.parity ?? 'none',
          })
        } else {
          await this.client.connectTCP(this.config.host, {
            port: this.config.port ?? 502,
          })
        }

        this.client.setTimeout(this.config.timeout ?? DEFAULT_TIMEOUT)
        this.client.setID(this.config.unitId ?? DEFAULT_UNIT_ID)

        this.state = 'connected'
        this.lastConnectedAt = Date.now()
        this.lastError = null
        this.logger.info('connected')
        return this.getSnapshot()
      } catch (error) {
        this.markError(error)
        throw error
      }
    } finally {
      this.connectPromise = null
    }
  }

  private async performClose() {
    this.state = 'closing'
    await new Promise<void>((resolve) => {
      try {
        this.client.close(() => resolve())
      } catch {
        resolve()
      }
    })
    this.state = 'idle'
    this.logger.info('closed')
  }

  private async ensureConnected() {
    if (this.state !== 'connected') {
      await this.connect()
    }
  }

  private setUnitId(unitId?: number) {
    this.client.setID(unitId ?? this.config.unitId ?? DEFAULT_UNIT_ID)
  }

  private bindClientEvents() {
    this.client.on('error', (error: unknown) => {
      this.markError(error)
    })

    this.client.on('close', () => {
      if (this.state !== 'idle') {
        this.state = 'idle'
      }
    })
  }

  private markError(error: unknown) {
    this.state = 'error'
    this.lastError = error instanceof Error ? error.message : String(error)
    this.logger.error('error', error)
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.operationQueue.then(task, task)
    this.operationQueue = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  private async withRetries<T>(policy: RetryPolicy, task: () => Promise<T>): Promise<T> {
    const retries = Math.max(0, policy.retries ?? this.config.retries ?? DEFAULT_RETRIES)
    const retryDelayMs = Math.max(0, policy.retryDelayMs ?? this.config.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS)

    let attempt = 0
    while (true) {
      try {
        return await task()
      } catch (error) {
        if (attempt >= retries) {
          throw error
        }

        attempt += 1
        this.logger.warn(`retry attempt=${attempt} retries=${retries}`, error)
        await this.resetAfterFailure()
        if (retryDelayMs > 0) {
          await delay(retryDelayMs)
        }
      }
    }
  }

  private async resetAfterFailure() {
    try {
      await this.performClose()
    } catch {
      this.state = 'idle'
    }
  }
}
