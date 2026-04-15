export type ModbusSessionType = 'serial' | 'tcp'

export type ModbusSessionState = 'idle' | 'connecting' | 'connected' | 'closing' | 'error'

export interface RetryPolicy {
  retries?: number
  retryDelayMs?: number
}

export interface BaseSessionConfig extends RetryPolicy {
  timeout?: number
  unitId?: number
}

export interface SerialSessionConfig extends BaseSessionConfig {
  type: 'serial'
  path: string
  baudRate?: number
  dataBits?: 5 | 6 | 7 | 8
  stopBits?: 1 | 2
  parity?: 'none' | 'even' | 'odd' | 'mark' | 'space'
}

export interface TcpSessionConfig extends BaseSessionConfig {
  type: 'tcp'
  host: string
  port?: number
}

export type ModbusSessionConfig = SerialSessionConfig | TcpSessionConfig

export interface RegisterReadRequest extends RetryPolicy {
  sessionId: string
  address: number
  quantity: number
  unitId?: number
}

export interface RegisterWriteRequest extends RetryPolicy {
  sessionId: string
  address: number
  value: number
  unitId?: number
}

export interface RegistersWriteRequest extends RetryPolicy {
  sessionId: string
  address: number
  values: number[]
  unitId?: number
}

export interface CoilWriteRequest extends RetryPolicy {
  sessionId: string
  address: number
  value: boolean
  unitId?: number
}

export interface CoilsWriteRequest extends RetryPolicy {
  sessionId: string
  address: number
  values: boolean[]
  unitId?: number
}

export interface CreateSessionRequest {
  sessionId: string
  config: ModbusSessionConfig
  autoConnect?: boolean
}

export interface SessionIdentifier {
  sessionId: string
}

export interface ModbusSessionSnapshot {
  sessionId: string
  type: ModbusSessionType
  state: ModbusSessionState
  connected: boolean
  lastConnectedAt: number | null
  lastError: string | null
  config: ModbusSessionConfig
}

export interface SerialPortInfo {
  path: string
  manufacturer?: string
  serialNumber?: string
  vendorId?: string
  productId?: string
  pnpId?: string
  locationId?: string
  friendlyName?: string
}

export type ChannelAreaType = 'holding_register' | 'input_register' | 'coil' | 'discrete_input'

export type RegisterDataType = 'uint16' | 'int16' | 'uint32' | 'int32' | 'float32'

export type ChannelAccessMode = 'read' | 'write' | 'readwrite'

export interface PollChannel {
  key?: string
  name?: string
  areaType?: ChannelAreaType
  startRegister?: string | number
  dataType?: RegisterDataType
  accessMode?: ChannelAccessMode
}

export interface PollBlock {
  areaType: ChannelAreaType
  registerAddress: number
  registerQuantity: number
}

export interface PollPlannerOptions {
  maxBlockQuantity?: number
}

export interface ModbusManagerOptions {
  logger?: import('./logger.js').ModbusLogger
}
