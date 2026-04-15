import type {
  ChannelAreaType,
  ModbusSessionConfig,
  PollBlock,
  PollChannel,
  PollPlannerOptions,
  RegisterDataType,
} from './types.js'

export const DEFAULT_MIN_POLL_INTERVAL_MS = 5
export const DEFAULT_MAX_BLOCK_QUANTITY = 120

export function toParity(value?: string): 'none' | 'even' | 'odd' | 'mark' | 'space' {
  const normalized = (value ?? '').trim().toLowerCase()
  if (
    normalized === 'none' ||
    normalized === 'even' ||
    normalized === 'odd' ||
    normalized === 'mark' ||
    normalized === 'space'
  ) {
    return normalized
  }
  return 'none'
}

export function isRegisterArea(areaType?: ChannelAreaType): areaType is 'holding_register' | 'input_register' {
  return areaType === 'holding_register' || areaType === 'input_register'
}

export function getRegisterQuantity(dataType?: RegisterDataType) {
  if (dataType === 'uint32' || dataType === 'int32' || dataType === 'float32') return 2
  return 1
}

export function getDefaultAddressStep(dataType: RegisterDataType) {
  return getRegisterQuantity(dataType) * 2
}

export function getSafePollIntervalMs(
  value?: string | number,
  minIntervalMs = DEFAULT_MIN_POLL_INTERVAL_MS,
  fallbackMs = 1000,
) {
  const parsed = Number(value ?? fallbackMs)
  if (!Number.isFinite(parsed) || parsed <= 0) return fallbackMs
  return Math.max(minIntervalMs, Math.trunc(parsed))
}

export function decodeRegisterValue(dataType: RegisterDataType | undefined, registers: number[]) {
  const normalized = dataType ?? 'uint16'
  const safeRegisters = registers.map((value) => value & 0xffff)

  if (normalized === 'uint32' || normalized === 'int32' || normalized === 'float32') {
    if (safeRegisters.length < 2) return undefined
    const buffer = Buffer.allocUnsafe(4)
    buffer.writeUInt16BE(safeRegisters[0], 0)
    buffer.writeUInt16BE(safeRegisters[1], 2)

    if (normalized === 'uint32') return buffer.readUInt32BE(0)
    if (normalized === 'int32') return buffer.readInt32BE(0)
    return buffer.readFloatBE(0)
  }

  const value = safeRegisters[0]
  if (typeof value !== 'number') return undefined
  if (normalized === 'int16') {
    return value > 0x7fff ? value - 0x10000 : value
  }
  return value
}

export function encodeRegisterValues(dataType: RegisterDataType | undefined, value: boolean | number) {
  const numericValue = typeof value === 'boolean' ? (value ? 1 : 0) : Number(value)
  if (!Number.isFinite(numericValue)) {
    throw new Error('invalid register value')
  }

  const type = dataType ?? 'uint16'
  if (type === 'float32') {
    const buffer = Buffer.allocUnsafe(4)
    buffer.writeFloatBE(numericValue, 0)
    return [buffer.readUInt16BE(0), buffer.readUInt16BE(2)]
  }

  if (type === 'uint32') {
    const buffer = Buffer.allocUnsafe(4)
    buffer.writeUInt32BE(Math.trunc(numericValue) >>> 0, 0)
    return [buffer.readUInt16BE(0), buffer.readUInt16BE(2)]
  }

  if (type === 'int32') {
    const buffer = Buffer.allocUnsafe(4)
    buffer.writeInt32BE(Math.trunc(numericValue), 0)
    return [buffer.readUInt16BE(0), buffer.readUInt16BE(2)]
  }

  return [Math.trunc(numericValue) & 0xffff]
}

export function toRegisterAddress(rawAddress: number) {
  return Math.floor(rawAddress / 2)
}

export function createPollBlocks(channels: PollChannel[], options: PollPlannerOptions = {}) {
  const maxBlockQuantity = options.maxBlockQuantity ?? DEFAULT_MAX_BLOCK_QUANTITY
  const normalized = channels
    .map((channel) => {
      if (channel.accessMode === 'write') return null
      const rawStart = Number(channel.startRegister ?? '0')
      if (!Number.isFinite(rawStart) || rawStart < 0) return null
      const areaType = channel.areaType ?? 'holding_register'
      const registerStart = isRegisterArea(areaType) ? toRegisterAddress(rawStart) : rawStart
      return {
        areaType,
        registerStart,
        registerQuantity: isRegisterArea(areaType) ? getRegisterQuantity(channel.dataType) : 1,
      }
    })
    .filter((item): item is { areaType: ChannelAreaType; registerStart: number; registerQuantity: number } => item !== null)
    .sort((a, b) => a.areaType.localeCompare(b.areaType) || a.registerStart - b.registerStart)

  const blocks: PollBlock[] = []
  for (const item of normalized) {
    const currentEnd = item.registerStart + item.registerQuantity - 1
    const last = blocks[blocks.length - 1]

    if (!last || last.areaType !== item.areaType) {
      blocks.push({
        areaType: item.areaType,
        registerAddress: item.registerStart,
        registerQuantity: item.registerQuantity,
      })
      continue
    }

    const lastEnd = last.registerAddress + last.registerQuantity - 1
    const mergedQuantity = currentEnd - last.registerAddress + 1
    if (item.registerStart <= lastEnd + 1 && mergedQuantity <= maxBlockQuantity) {
      last.registerQuantity = mergedQuantity
      continue
    }

    blocks.push({
      areaType: item.areaType,
      registerAddress: item.registerStart,
      registerQuantity: item.registerQuantity,
    })
  }

  return blocks
}

export function sanitizeSessionPart(input: string) {
  return input.replace(/[^a-zA-Z0-9_-]/g, '_')
}

export function buildSharedSessionId(config: ModbusSessionConfig, prefix = 'runtime-template-') {
  if (config.type === 'tcp') {
    const host = sanitizeSessionPart(config.host || '127.0.0.1')
    const port = Number(config.port || '502') || 502
    return `${prefix}tcp-${host}-${port}`
  }

  const path = sanitizeSessionPart(config.path || 'COM1')
  const baud = Number(config.baudRate || '9600') || 9600
  const parity = sanitizeSessionPart(toParity(config.parity))
  return `${prefix}serial-${path}-${baud}-${parity}`
}
