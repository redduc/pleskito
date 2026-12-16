// Redirect only the test socket to the ephemeral local Docker double.
const http = require('node:http')
const original = http.request
http.request = function (options, ...args) {
  if (options?.socketPath) {
    options = {
      ...options,
      socketPath: undefined,
      hostname: '127.0.0.1',
      port: Number(process.env.MOCK_PORT),
    }
  }
  return original.call(this, options, ...args)
}
require('node:module').syncBuiltinESMExports()
