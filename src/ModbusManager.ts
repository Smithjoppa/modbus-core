import { SerialPort } from 'serialport'
import { createPrefixedLogger, noopLogger } from './logger.js'
import type { ModbusLogger } from './logger.js'
import { ModbusSession } from './ModbusSession.js'
import type {
  CoilWriteRequest,
  CoilsWriteRequest,
  CreateSessionRequest,
  ModbusManagerOptions,
  ModbusSessionSnapshot,
  RegisterReadRequest,
  RegisterWriteRequest,
  RegistersWriteRequest,
  SerialPortInfo,
  SessionIdentifier,
} from './types.js'

export class ModbusManager {
  private readonly sessions = new Map<string, ModbusSession>()
  private readonly logger: ModbusLogger

  constructor(options: ModbusManagerOptions = {}) {
    this.logger = createPrefixedLogger(options.logger ?? noopLogger, 'modbus-manager')
  }

  async listSerialPorts(): Promise<SerialPortInfo[]> {
    const ports = await SerialPort.list()
    return ports.map((port) => ({
      path: port.path,
      manufacturer: port.manufacturer,
      serialNumber: port.serialNumber,
      vendorId: port.vendorId,
      productId: port.productId,
      pnpId: port.pnpId,
      locationId: port.locationId,
      friendlyName:
        'friendlyName' in port ? (port as typeof port & { friendlyName?: string }).friendlyName : undefined,
    }))
  }

  async createSession(request: CreateSessionRequest): Promise<ModbusSessionSnapshot> {
    if (this.sessions.has(request.sessionId)) {
      throw new Error(`session already exists: ${request.sessionId}`)
    }

    const session = new ModbusSession(request.sessionId, request.config, this.logger)
    try {
      this.sessions.set(request.sessionId, session)
      this.logger.info(`session created: ${request.sessionId}`)

      if (request.autoConnect) {
        return await session.connect()
      }

      return session.getSnapshot()
    } catch (error) {
      this.sessions.delete(request.sessionId)
      this.logger.warn(`session create failed, rolled back: ${request.sessionId}`, error)
      throw error
    }
  }

  hasSession(sessionId: string) {
    return this.sessions.has(sessionId)
  }

  async connectSession({ sessionId }: SessionIdentifier): Promise<ModbusSessionSnapshot> {
    return this.getSession(sessionId).connect()
  }

  async disconnectSession({ sessionId }: SessionIdentifier): Promise<boolean> {
    await this.getSession(sessionId).close()
    return true
  }

  async removeSession({ sessionId }: SessionIdentifier): Promise<boolean> {
    const session = this.getSession(sessionId)
    await session.close()
    this.sessions.delete(sessionId)
    this.logger.info(`session removed: ${sessionId}`)
    return true
  }

  getSessionSnapshot({ sessionId }: SessionIdentifier): ModbusSessionSnapshot {
    return this.getSession(sessionId).getSnapshot()
  }

  listSessions(): ModbusSessionSnapshot[] {
    return Array.from(this.sessions.values()).map((session) => session.getSnapshot())
  }

  async readHoldingRegisters(request: RegisterReadRequest): Promise<number[]> {
    return this.getSession(request.sessionId).readHoldingRegisters(request)
  }

  async readInputRegisters(request: RegisterReadRequest): Promise<number[]> {
    return this.getSession(request.sessionId).readInputRegisters(request)
  }

  async readCoils(request: RegisterReadRequest): Promise<number[]> {
    return this.getSession(request.sessionId).readCoils(request)
  }

  async readDiscreteInputs(request: RegisterReadRequest): Promise<number[]> {
    return this.getSession(request.sessionId).readDiscreteInputs(request)
  }

  async writeRegister(request: RegisterWriteRequest): Promise<boolean> {
    return this.getSession(request.sessionId).writeRegister(request)
  }

  async writeRegisters(request: RegistersWriteRequest): Promise<boolean> {
    return this.getSession(request.sessionId).writeRegisters(request)
  }

  async writeCoil(request: CoilWriteRequest): Promise<boolean> {
    return this.getSession(request.sessionId).writeCoil(request)
  }

  async writeCoils(request: CoilsWriteRequest): Promise<boolean> {
    return this.getSession(request.sessionId).writeCoils(request)
  }

  async dispose(): Promise<void> {
    const sessions = Array.from(this.sessions.values())
    await Promise.allSettled(sessions.map((session) => session.close()))
    this.sessions.clear()
  }

  private getSession(sessionId: string): ModbusSession {
    const session = this.sessions.get(sessionId)
    if (!session) {
      throw new Error(`session not found: ${sessionId}`)
    }
    return session
  }
}
