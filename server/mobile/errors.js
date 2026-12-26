// What a call can fail with (docs/mobile-protocol.md, section 2). Anything else that is thrown reaches the phone as `failed`, without its words.
class CallError extends Error { constructor(code, message) { super(message || code); this.code = code; } }
const bad = (m) => new CallError('bad-request', m); const gone = (m) => new CallError('not-found', m);
module.exports = { CallError, bad, gone };
