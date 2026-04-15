# modbus-core

Reusable Modbus RTU/TCP foundations for Node.js and Electron projects.

This package contains the reusable part of a Modbus stack:

- RTU/TCP session configuration types
- session lifecycle and request serialization
- retry-aware read/write helpers
- session manager
- register/coil poll-block planning helpers
- register encode/decode helpers
- shared session id helpers

It intentionally does **not** include application-specific runtime concerns such as:

- template persistence
- alarm management
- history storage
- dashboard state

## Install

### Other projects

```bash
npm install git+https://github.com/Smithjoppa/modbus-core.git
```

### Current project local reuse

If you want to reference the local package inside this repository during development:

```bash
npm install ./packages/modbus-core
```

If you later publish to npm, consumers can switch to:

```bash
npm install modbus-core
```

## Exports

```ts
import {
  ModbusManager,
  ModbusSession,
  createPollBlocks,
  decodeRegisterValue,
  encodeRegisterValues,
  buildSharedSessionId,
  toParity,
} from 'modbus-core'
```

## Example

### 1. Create a manager

```ts
import { ModbusManager } from 'modbus-core'

const manager = new ModbusManager()
```

### 2. Create a TCP session

```ts
await manager.createSession({
  sessionId: 'tcp-192_168_1_10-502',
  config: {
    type: 'tcp',
    host: '192.168.1.10',
    port: 502,
    timeout: 2000,
    unitId: 1,
  },
})
```

### 3. Read holding registers

```ts
const values = await manager.readHoldingRegisters({
  sessionId: 'tcp-192_168_1_10-502',
  address: 0,
  quantity: 4,
  unitId: 1,
})
```

### 4. Plan poll blocks from channels

```ts
import { createPollBlocks } from 'modbus-core'

const blocks = createPollBlocks([
  { areaType: 'holding_register', startRegister: '0', dataType: 'int16', accessMode: 'read' },
  { areaType: 'holding_register', startRegister: '2', dataType: 'int16', accessMode: 'read' },
  { areaType: 'holding_register', startRegister: '4', dataType: 'float32', accessMode: 'read' },
])
```

## Main APIs

- `ModbusSession`
  Handles a single RTU or TCP connection, including connect/close, serialized operations, and retries.
- `ModbusManager`
  Holds multiple sessions and routes read/write operations by `sessionId`.
- `createPollBlocks(channels, options?)`
  Merges readable channels into minimal contiguous blocks by area.
- `decodeRegisterValue(dataType, registers)`
  Decodes `uint16`, `int16`, `uint32`, `int32`, and `float32`.
- `encodeRegisterValues(dataType, value)`
  Encodes scalar values back into one or two 16-bit registers.
- `buildSharedSessionId(config, prefix?)`
  Builds a stable session id for shared RTU/TCP links.

## Notes

- Register addresses are treated as **byte offsets** before being converted to Modbus register addresses with `/ 2`.
- `float32`, `uint32`, and `int32` use big-endian word order by default.
- Requests on the same session are serialized to avoid packet overlap on a shared link.

## Build

```bash
npm install
npm run build
```

## Repo Use

- Push the contents of this directory to `https://github.com/Smithjoppa/modbus-core.git` as the standalone package repository.
- In this Electron project, you can keep iterating locally with `./packages/modbus-core`.
- In other projects, install directly from the GitHub repository until you decide to publish to npm.

## License

MIT
