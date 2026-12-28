/* @noble/hashes 2.5.1 · MIT · LICENSE.txt · Empacotado por regras/sha256.mjs */
const utils=(()=>{
/**
 * Checks if something is Uint8Array. Be careful: nodejs Buffer will return true.
 * @param a - value to test
 * @returns `true` when the value is a Uint8Array-compatible view.
 * @example
 * Check whether a value is a Uint8Array-compatible view.
 * ```ts
 * isBytes(new Uint8Array([1, 2, 3]));
 * ```
 */
function isBytes(a) {
    // Plain `instanceof Uint8Array` is too strict for some Buffer / proxy / cross-realm cases.
    // The fallback still requires a real ArrayBuffer view, so plain
    // JSON-deserialized `{ constructor: ... }` spoofing is rejected, and
    // `BYTES_PER_ELEMENT === 1` keeps the fallback on byte-oriented views.
    return (a instanceof Uint8Array ||
        (ArrayBuffer.isView(a) &&
            a.constructor.name === 'Uint8Array' &&
            'BYTES_PER_ELEMENT' in a &&
            a.BYTES_PER_ELEMENT === 1));
}
// Shared error-message prefix builder. Only called on throw paths, so assert
// success paths never pay for the string concatenation.
const atitle = (title) => (title ? `"${title}" ` : '');
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
/**
 * Asserts something is a non-negative integer.
 * @param n - number to validate
 * @param title - label included in thrown errors
 * @returns The validated number.
 * @throws On wrong argument types. {@link TypeError}
 * @throws On wrong argument ranges or values. {@link RangeError}
 * @example
 * Validate a non-negative integer option.
 * ```ts
 * anumber(32, 'length');
 * ```
 */
function anumber(n, title = '') {
    if (typeof n !== 'number')
        throw new TypeError(atitle(title) + 'expected number, got ' + typeof n);
    if (!Number.isSafeInteger(n) || n < 0)
        throw new RangeError(atitle(title) + 'expected integer >= 0, got ' + n);
    return n;
}
/**
 * Validates an output length for APIs that allocate their own output.
 * @param length - Requested number of bytes.
 * @param title - Argument name used in errors.
 * @returns The validated length.
 * @throws If the length is not a number. {@link TypeError}
 * @throws If the length is invalid or reaches 512 MiB. {@link RangeError}
 * @example
 * ```ts
 * import { _checkOutputLength } from '@noble/hashes/utils.js';
 * const out = new Uint8Array(_checkOutputLength(32));
 * ```
 * @internal
 */
function _checkOutputLength(length, title = 'outputLen') {
    anumber(length, title);
    if (length >= 2 ** 29)
        throw new RangeError(atitle(title) + 'expected fewer than 2^29 bytes');
    return length;
}
/**
 * Asserts something is a boolean.
 * @param value - value to validate
 * @param title - label included in thrown errors
 * @returns The validated boolean.
 * @throws On wrong argument types. {@link TypeError}
 * @example
 * Validate a boolean option.
 * ```ts
 * abool(true, 'enableXOF');
 * ```
 */
function abool(value, title = '') {
    if (typeof value !== 'boolean')
        throw new TypeError(atitle(title) + 'expected boolean, got type=' + typeof value);
    return value;
}
/**
 * Asserts something is Uint8Array.
 * @param value - value to validate
 * @param length - optional exact length constraint
 * @param title - label included in thrown errors
 * @returns The validated byte array.
 * @throws On wrong argument types. {@link TypeError}
 * @throws On wrong argument ranges or values. {@link RangeError}
 * @example
 * Validate that a value is a byte array.
 * ```ts
 * abytes(new Uint8Array([1, 2, 3]));
 * ```
 */
function abytes(value, length, title = '') {
    // Success path first: this runs at the start of every update() / digestInto(), and the
    // common `abytes(data)` form must not pay for length handling it does not use.
    if (isBytes(value) && (length === undefined || value.length === length))
        return value;
    // Error path: recompute freely to build the exact message.
    if (length !== undefined)
        anumber(length, 'length');
    const bytes = isBytes(value);
    const ofLen = length !== undefined ? ` of length ${length}` : '';
    const got = bytes ? `length=${value.length}` : `type=${typeof value}`;
    const message = atitle(title) + 'expected Uint8Array' + ofLen + ', got ' + got;
    if (!bytes)
        throw new TypeError(message);
    throw new RangeError(message);
}
/**
 * Copies bytes into a fresh Uint8Array.
 * Buffer-style slices can alias the same backing store, so callers that need ownership should copy.
 * @param bytes - source bytes to clone
 * @returns Freshly allocated copy of `bytes`.
 * @throws On wrong argument types. {@link TypeError}
 * @example
 * Clone a byte array before mutating it.
 * ```ts
 * const copy = copyBytes(new Uint8Array([1, 2, 3]));
 * ```
 */
function copyBytes(bytes) {
    // `Uint8Array.from(...)` would also accept arrays / other typed arrays. Keep this helper strict
    // because callers use it at byte-validation boundaries before mutating the detached copy.
    return Uint8Array.from(abytes(bytes));
}
/**
 * Asserts something is a wrapped hash constructor.
 * @param h - hash constructor to validate
 * @throws On wrong argument types or invalid hash wrapper shape. {@link TypeError}
 * @throws On invalid hash metadata ranges or values. {@link RangeError}
 * @throws If the hash metadata allows empty outputs or block sizes. {@link Error}
 * @example
 * Validate a callable hash wrapper.
 * ```ts
 * import { ahash } from '@noble/hashes/utils.js';
 * import { sha256 } from '@noble/hashes/sha2.js';
 * ahash(sha256);
 * ```
 */
function ahash(h) {
    if (typeof h !== 'function' || typeof h.create !== 'function')
        throw new TypeError('expected hash wrapped by utils.createHasher');
    if (Object.prototype.hasOwnProperty.call(h, 'tupleMode') && h.tupleMode)
        throw new TypeError('expected a byte-stream hash');
    anumber(h.outputLen);
    anumber(h.blockLen);
    // HMAC and KDF callers treat these as real byte lengths; allowing zero lets fake wrappers pass
    // validation and can produce empty outputs instead of failing fast.
    if (h.outputLen < 1 || h.blockLen < 1)
        throw new Error('hash blockLen / outputLen must be >= 1');
}
// Brand check via the built-in tag: plain, null-prototype, class-instance, cross-realm and Proxy
// objects all report "[object Object]"; exotic built-ins (Date, Map, RegExp, Error, Promise, boxed
// primitives, ArrayBuffer, typed arrays, arguments...) report their own tag and are rejected
// instead of being silently treated as an empty options object.
const aobject = (value, label) => {
    if (value === null ||
        typeof value !== 'object' ||
        Array.isArray(value) ||
        Object.prototype.toString.call(value) !== '[object Object]')
        throw new TypeError(atitle(label === 'object' ? '' : label) + 'expected object, got type=' + typeof value);
};
const aopts = (value, label) => {
    aobject(value, label);
    // Prototype does not matter (class instances, null-prototype and cross-realm objects are
    // fine); known keys are checked one by one in checkOpts() instead.
    if (ArrayBuffer.isView(value))
        throw new TypeError(`"${label}" expected object, got ArrayBuffer view`);
    // Object.assign() treats an own "__proto__" source key as a write to the target's legacy
    // prototype setter. Reject it before merging so inherited option values cannot be injected.
    if (hasOwn(value, '__proto__'))
        throw new TypeError(`"${label}.__proto__" is not allowed`);
};
/**
 * Asserts a hash instance has not been destroyed or finished.
 * @param instance - hash instance to validate
 * @param checkFinished - whether to reject finalized instances
 * @throws If `checkFinished` is not a boolean. {@link TypeError}
 * @throws If the hash instance has already been destroyed or finalized. {@link Error}
 * @example
 * Validate that a hash instance is still usable.
 * ```ts
 * import { aexists } from '@noble/hashes/utils.js';
 * import { sha256 } from '@noble/hashes/sha2.js';
 * const hash = sha256.create();
 * aexists(hash);
 * ```
 */
function aexists(instance, checkFinished = true) {
    // Runs on every update()/digestInto(); the flags are library-owned booleans, so only their
    // truthiness is checked - re-validating their type per call was pure hot-path overhead.
    // `checkFinished` is caller-provided, so it must still be a real boolean.
    if (checkFinished !== true && checkFinished !== false)
        throw new TypeError('"checkFinished" expected boolean, got type=' + typeof checkFinished);
    if (instance.destroyed)
        throw new Error('hash was destroyed');
    if (checkFinished && instance.finished)
        throw new Error('digest() was already called');
}
/**
 * Asserts output is a sufficiently-sized byte array.
 * @param out - destination buffer
 * @param instance - hash instance providing output length
 * Oversized buffers are allowed; downstream code only promises to fill the first `outputLen` bytes.
 * @throws On wrong argument types. {@link TypeError}
 * @throws On wrong argument ranges or values. {@link RangeError}
 * @example
 * Validate a caller-provided digest buffer.
 * ```ts
 * import { aoutput } from '@noble/hashes/utils.js';
 * import { sha256 } from '@noble/hashes/sha2.js';
 * const hash = sha256.create();
 * aoutput(new Uint8Array(hash.outputLen), hash);
 * ```
 */
function aoutput(out, instance) {
    abytes(out, undefined, 'output');
    // `outputLen` is a library-owned readonly number; the negated comparison keeps failing fast
    // when it is missing/NaN (comparisons with undefined/NaN are false) without an anumber() call.
    const min = instance.outputLen;
    if (!(out.length >= min)) {
        throw new RangeError('"output" expected length >= ' + min);
    }
}
/**
 * Casts a typed array view to Uint8Array.
 * @param arr - source typed array
 * @returns Uint8Array view over the same buffer.
 * @example
 * Reinterpret a typed array as bytes.
 * ```ts
 * u8(new Uint32Array([1, 2]));
 * ```
 */
function u8(arr) {
    return new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
}
/**
 * Casts a typed array view to Uint32Array.
 * `arr.byteOffset` must already be 4-byte aligned or the platform
 * Uint32Array constructor will throw.
 * @param arr - source typed array
 * @returns Uint32Array view over the same buffer.
 * @example
 * Reinterpret a byte array as 32-bit words.
 * ```ts
 * u32(new Uint8Array(8));
 * ```
 */
function u32(arr) {
    return new Uint32Array(arr.buffer, arr.byteOffset, Math.floor(arr.byteLength / 4));
}
/**
 * Signed word view for SHA-3 and scrypt. Keep byte lengths full-width for large inputs.
 * @param arr - source view with a four-byte-aligned offset
 * @returns Signed view over the complete words in the source.
 * @internal
 */
function _i32(arr) {
    return new Int32Array(arr.buffer, arr.byteOffset, Math.floor(arr.byteLength / 4));
}
/**
 * Zeroizes typed arrays in place. Warning: JS provides no guarantees.
 * @param arrays - arrays to overwrite with zeros
 * @example
 * Zeroize sensitive buffers in place.
 * ```ts
 * clean(new Uint8Array([1, 2, 3]));
 * ```
 */
function clean(...arrays) {
    for (let i = 0; i < arrays.length; i++) {
        arrays[i].fill(0);
    }
}
/**
 * Creates a DataView for byte-level manipulation.
 * @param arr - source typed array
 * @returns DataView over the same buffer region.
 * @example
 * Create a DataView over an existing buffer.
 * ```ts
 * createView(new Uint8Array(4));
 * ```
 */
function createView(arr) {
    return new DataView(arr.buffer, arr.byteOffset, arr.byteLength);
}
/**
 * Rotate-right operation for uint32 values.
 * @param word - source word
 * @param shift - shift amount in bits
 * @returns Rotated word.
 * @example
 * Rotate a 32-bit word to the right.
 * ```ts
 * rotr(0x12345678, 8);
 * ```
 */
function rotr(word, shift) {
    return (word << (32 - shift)) | (word >>> shift);
}
/**
 * Rotate-left operation for uint32 values.
 * @param word - source word
 * @param shift - shift amount in bits
 * @returns Rotated word.
 * @example
 * Rotate a 32-bit word to the left.
 * ```ts
 * rotl(0x12345678, 8);
 * ```
 */
function rotl(word, shift) {
    return (word << shift) | ((word >>> (32 - shift)) >>> 0);
}
/** Whether the current platform is little-endian. */
const isLE = /* @__PURE__ */ (() => new Uint8Array(new Uint32Array([0x11223344]).buffer)[0] === 0x44)();
/**
 * Byte-swap operation for uint32 values.
 * @param word - source word
 * @returns Word with reversed byte order.
 * @example
 * Reverse the byte order of a 32-bit word.
 * ```ts
 * byteSwap(0x11223344);
 * ```
 */
function byteSwap(word) {
    return (((word << 24) & 0xff000000) |
        ((word << 8) & 0xff0000) |
        ((word >>> 8) & 0xff00) |
        ((word >>> 24) & 0xff));
}
/**
 * Conditionally byte-swaps one 32-bit word on big-endian platforms.
 * @param n - source word
 * @returns Original or byte-swapped word depending on platform endianness.
 * @example
 * Normalize a 32-bit word for host endianness.
 * ```ts
 * swap8IfBE(0x11223344);
 * ```
 */
const swap8IfBE = isLE
    ? (n) => n
    : (n) => byteSwap(n) >>> 0;
/**
 * Byte-swaps every word of a Uint32Array in place.
 * @param arr - array to mutate
 * @returns The same array after mutation; callers pass live state arrays here.
 * @example
 * Reverse the byte order of every word in place.
 * ```ts
 * byteSwap32(new Uint32Array([0x11223344]));
 * ```
 */
function byteSwap32(arr) {
    for (let i = 0; i < arr.length; i++) {
        arr[i] = byteSwap(arr[i]);
    }
    return arr;
}
/**
 * Conditionally byte-swaps a Uint32Array on big-endian platforms.
 * @param u - array to normalize for host endianness
 * @returns Original or byte-swapped array depending on platform endianness.
 *   On big-endian runtimes this mutates `u` in place via `byteSwap32(...)`.
 * @example
 * Normalize a word array for host endianness.
 * ```ts
 * swap32IfBE(new Uint32Array([0x11223344]));
 * ```
 */
const swap32IfBE = isLE
    ? (u) => u
    : byteSwap32;
// Built-in hex conversion https://caniuse.com/mdn-javascript_builtins_uint8array_fromhex
const hasHexBuiltin = /* @__PURE__ */ (() =>
// @ts-ignore
typeof Uint8Array.from([]).toHex === 'function' && typeof Uint8Array.fromHex === 'function')();
// Array where index 0xf0 (240) is mapped to string 'f0'
const hexes = /* @__PURE__ */ Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));
/**
 * Convert byte array to hex string.
 * Uses the built-in function when available and assumes it matches the tested
 * fallback semantics.
 * @param bytes - bytes to encode
 * @returns Lowercase hexadecimal string.
 * @throws On wrong argument types. {@link TypeError}
 * @example
 * Convert bytes to lowercase hexadecimal.
 * ```ts
 * bytesToHex(Uint8Array.from([0xca, 0xfe, 0x01, 0x23])); // 'cafe0123'
 * ```
 */
function bytesToHex(bytes) {
    abytes(bytes);
    // @ts-ignore
    if (hasHexBuiltin)
        return bytes.toHex();
    // `hex += hexes[byte]` per byte would keep millions of tiny string pieces alive for large
    // inputs. Joining 4096 bytes at a time adds one flat string per batch instead.
    // for-of (not an index loop) throws TypeError on detached buffers instead of returning ''.
    const batch = [];
    let hex = '';
    for (const byte of bytes) {
        batch.push(hexes[byte]);
        if (batch.length === 4096) {
            hex += batch.join('');
            batch.length = 0;
        }
    }
    return hex + batch.join('');
}
// Strict ASCII nibble parser: non-ASCII hex lookalikes are rejected as undefined.
// ASCII codes: '0'..'9' = 48..57, 'A'..'F' = 65..70, 'a'..'f' = 97..102.
// prettier-ignore
function asciiToBase16(ch) {
    return ch >= 48 && ch <= 57 ? ch - 48 // '2' => 50-48
        : ch >= 65 && ch <= 70 ? ch - (65 - 10) // 'B' => 66-(65-10)
            : ch >= 97 && ch <= 102 ? ch - (97 - 10) // 'b' => 98-(97-10)
                : undefined;
}
/**
 * Convert hex string to byte array. Uses built-in function, when available.
 * @param hex - hexadecimal string to decode
 * @returns Decoded bytes.
 * @throws On wrong argument types. {@link TypeError}
 * @throws On wrong argument ranges or values. {@link RangeError}
 * @example
 * Decode lowercase hexadecimal into bytes.
 * ```ts
 * hexToBytes('cafe0123'); // Uint8Array.from([0xca, 0xfe, 0x01, 0x23])
 * ```
 */
function hexToBytes(hex) {
    if (typeof hex !== 'string')
        throw new TypeError('hex string expected, got ' + typeof hex);
    if (hasHexBuiltin) {
        try {
            return Uint8Array.fromHex(hex);
        }
        catch (error) {
            if (error instanceof SyntaxError)
                throw new RangeError(error.message);
            throw error;
        }
    }
    const hl = hex.length;
    const al = hl / 2;
    if (hl % 2)
        throw new RangeError('hex string expected, got unpadded hex of length ' + hl);
    const array = new Uint8Array(al);
    for (let ai = 0, hi = 0; ai < al; ai++, hi += 2) {
        const n1 = asciiToBase16(hex.charCodeAt(hi)); // parse first char, multiply it by 16
        const n2 = asciiToBase16(hex.charCodeAt(hi + 1)); // parse second char
        if (n1 === undefined || n2 === undefined) {
            const char = hex[hi] + hex[hi + 1];
            throw new RangeError('hex string expected, got non-hex character "' + char + '" at index ' + hi);
        }
        array[ai] = n1 * 16 + n2; // example: 'A9' => 10*16 + 9
    }
    return array;
}
/**
 * Yields to the host task scheduler so timers, I/O, and rendering can make progress.
 * Uses the Web Scheduling API when available or `setTimeout` as a cross-platform fallback.
 * Host-task yields are much slower than microtasks (roughly 1ms with the timer fallback), so
 * async loops should use `asyncTick >= 10` to amortize scheduling overhead to about 10% while
 * still allowing other event-loop work to proceed.
 * @param onReject - optional cleanup invoked only if the host yield fails
 * @example
 * Yield to the next scheduler tick.
 * ```ts
 * await nextTick();
 * ```
 */
function nextTick(onReject) {
    const host = globalThis;
    if (typeof host.scheduler?.yield === 'function') {
        const promise = host.scheduler.yield();
        // Keep the original scheduler rejection; this handler exists only for cleanup.
        if (onReject)
            promise.catch(onReject);
        return promise;
    }
    return new Promise((resolve) => host.setTimeout(resolve, 0));
}
/**
 * Returns control to the host event loop every `tick` milliseconds to avoid blocking long loops.
 * @param iters - number of loop iterations to run
 * @param tick - maximum time slice in milliseconds
 * @param cb - callback executed on each iteration
 * @param onReject - optional cleanup invoked only if a host yield fails
 * @throws On wrong argument types. {@link TypeError}
 * @throws On wrong argument ranges or values. {@link RangeError}
 * @example
 * Run a loop that periodically yields back to the event loop.
 * ```ts
 * await asyncLoop(2, 0, () => {});
 * ```
 */
async function asyncLoop(iters, tick, cb, onReject) {
    anumber(iters, 'iters');
    anumber(tick, 'tick');
    if (typeof cb !== 'function')
        throw new TypeError('callback must be a function');
    // Callback is synchronous by contract; asyncLoop only yields between sync work windows.
    let ts = Date.now();
    for (let i = 0; i < iters; i++) {
        cb(i);
        // Date.now() is not monotonic, so in case if clock goes backwards we return return control too
        const diff = Date.now() - ts;
        if (diff >= 0 && diff < tick)
            continue;
        await nextTick(onReject);
        // Track only synchronous work time; scheduler delay after yielding is outside our budget.
        ts = Date.now();
    }
}
/**
 * Converts string to bytes using UTF8 encoding.
 * Built-in doesn't validate input to be string: we do the check.
 * Non-ASCII details are delegated to the platform `TextEncoder`.
 * @param str - string to encode
 * @returns UTF-8 encoded bytes.
 * @throws On wrong argument types. {@link TypeError}
 * @example
 * Encode a string as UTF-8 bytes.
 * ```ts
 * utf8ToBytes('abc'); // Uint8Array.from([97, 98, 99])
 * ```
 */
function utf8ToBytes(str) {
    if (typeof str !== 'string')
        throw new TypeError('string expected');
    const encoded = new TextEncoder().encode(str);
    try {
        // Copy into the current realm for Firefox extension contexts. Callers that own the returned
        // buffer can then wipe it independently of TextEncoder's temporary result.
        return new Uint8Array(encoded); // https://bugzil.la/1681809
    }
    finally {
        clean(encoded);
    }
}
/**
 * Helper for KDFs: consumes Uint8Array or string.
 * String inputs are UTF-8 encoded; byte-array inputs stay aliased to the caller buffer.
 * @param data - user-provided KDF input
 * @param errorTitle - label included in thrown errors
 * @returns Byte representation of the input.
 * @throws On wrong argument types. {@link TypeError}
 * @example
 * Normalize KDF input to bytes.
 * ```ts
 * kdfInputToBytes('password');
 * ```
 */
function kdfInputToBytes(data, errorTitle = '') {
    if (typeof data === 'string')
        return utf8ToBytes(data);
    return abytes(data, undefined, errorTitle);
}
/**
 * Copies several Uint8Arrays into one.
 * @param arrays - arrays to concatenate
 * @returns Concatenated byte array.
 * @throws On wrong argument types. {@link TypeError}
 * @example
 * Concatenate multiple byte arrays.
 * ```ts
 * concatBytes(new Uint8Array([1]), new Uint8Array([2]));
 * ```
 */
function concatBytes(...arrays) {
    let sum = 0;
    for (let i = 0; i < arrays.length; i++) {
        const a = arrays[i];
        abytes(a);
        sum += a.length;
    }
    const res = new Uint8Array(sum);
    for (let i = 0, pad = 0; i < arrays.length; i++) {
        const a = arrays[i];
        res.set(a, pad);
        pad += a.length;
    }
    return res;
}
/**
 * Validates declared required and optional field types on a plain object.
 * This walks field schemas and formats detailed errors, so avoid it on hot paths; use direct
 * one-line guards such as `abytes()`, `abool()`, or `anumber()` instead.
 * @param object - object to validate
 * @param fields - map of required field names to expected types
 * @param optFields - map of optional field names to expected types
 * @param title - label included in thrown errors
 * @throws On wrong argument types. {@link TypeError}
 * @example
 * Validate required and optional option fields.
 * ```ts
 * validateObject({ N: 1024, dkLen: 32 }, { N: 'number' }, { dkLen: 'number' });
 * ```
 */
const validateObject = (object, fields = {}, optFields = {}, title = 'object') => {
    aobject(object, title);
    aobject(fields, 'fields');
    aobject(optFields, 'optFields');
    function checkField(fieldName, expectedType, isOpt) {
        const label = title === 'object' ? `param "${String(fieldName)}"` : `"${title}.${String(fieldName)}"`;
        // Config fields must be explicit own properties. Optional inherited values are rejected too
        // because callers keep reading the same options object after validation.
        const val = object[fieldName];
        // Runtime objects such as Field instances intentionally satisfy required method slots
        // via their shared prototype.
        if (!hasOwn(object, fieldName) && (isOpt ? val !== undefined : expectedType !== 'function')) {
            throw new TypeError(`${label} is invalid: expected own property`);
        }
        if (isOpt && val === undefined)
            return;
        const current = typeof val;
        if (current !== expectedType || val === null)
            throw new TypeError(`${label} is invalid: expected ${expectedType}, got ${current}`);
    }
    const iter = (f, isOpt) => Object.entries(f).forEach(([k, v]) => checkField(k, v, isOpt));
    iter(fields, false);
    iter(optFields, true);
};
/**
 * Merges default options and passed options.
 * @param defaults - base option object
 * @param opts - user overrides
 * @param title - label included in thrown override errors
 * @param keys - extra option keys the caller reads (besides `defaults` keys). Each must be an own
 *   property of `opts` if present; values inherited from `Object.prototype` are ignored and other
 *   inherited values throw.
 * @returns Fresh merged option object with a null prototype.
 * @throws On wrong argument types. {@link TypeError}
 * @example
 * Merge user overrides onto default options.
 * ```ts
 * checkOpts({ dkLen: 32 }, { asyncTick: 10 });
 * ```
 */
function checkOpts(defaults, opts, title = 'opts', keys = []) {
    aopts(defaults, 'defaults');
    if (opts !== undefined)
        aopts(opts, title);
    // Callers read optional fields directly, so omitted values must not fall through to ambient
    // Object.prototype pollution (for example a forged `dkLen` changing SHAKE's default output).
    const merged = Object.assign(Object.create(null), defaults, opts);
    if (opts === undefined)
        return merged;
    // Fast path: a plain / null-prototype object can only inherit from Object.prototype, whose
    // values Object.assign() already skipped (pollution ignored). Only own non-enumerable keys remain.
    const proto = Object.getPrototypeOf(opts);
    if ((proto === Object.prototype || proto === null) &&
        Object.getOwnPropertyNames(opts).length === Object.keys(opts).length)
        return merged;
    for (const k of keys.concat(Object.keys(defaults))) {
        // Object.assign() only copies own enumerable keys: pick up own non-enumerable ones too.
        if (hasOwn(opts, k)) {
            if (!Object.prototype.propertyIsEnumerable.call(opts, k))
                merged[k] = opts[k];
        }
        else if (k in opts) {
            // Reject inherited option keys unless they come from polluted Object.prototype.
            for (let p = proto; p !== null; p = Object.getPrototypeOf(p)) {
                if (!hasOwn(p, k))
                    continue;
                if (p === Object.prototype)
                    break; // pollution: ignore
                throw new TypeError(`"${k}" option must be an own property`);
            }
        }
    }
    return merged;
}
/**
 * Absorbs a message and digests it, destroying the owned instance if either step throws.
 * @param hash - Owned hash instance.
 * @param message - Message to absorb.
 * @returns Digest bytes.
 * @example
 * ```ts
 * import { sha256 } from '@noble/hashes/sha2.js';
 * import { _hashOnce } from '@noble/hashes/utils.js';
 * const digest = _hashOnce(sha256.create(), Uint8Array.of(1));
 * ```
 * @internal
 */
function _hashOnce(hash, message) {
    try {
        // Fail on an unusable output length (e.g. a huge XOF dkLen) before absorbing a possibly
        // large message, instead of hashing it all and only then rejecting the allocation.
        _checkOutputLength(hash.outputLen);
        return hash.update(message).digest();
    }
    catch (error) {
        hash.destroy();
        throw error;
    }
}
/**
 * Allocates and fills an owned digest buffer, wiping it and the hash on failure.
 * @param hash - Hash instance to finalize.
 * @returns Digest bytes.
 * @throws If the digest size has the wrong type. {@link TypeError}
 * @throws If the digest size is out of range. {@link RangeError}
 * @example
 * ```ts
 * import { shake128 } from '@noble/hashes/sha3.js';
 * import { _digestOutput } from '@noble/hashes/utils.js';
 * const digest = _digestOutput(shake128.create().update(Uint8Array.of(1)));
 * ```
 * @internal
 */
function _digestOutput(hash) {
    let out;
    try {
        out = new Uint8Array(_checkOutputLength(hash.outputLen));
        hash.digestInto(out);
        return out;
    }
    catch (error) {
        if (out)
            clean(out);
        hash.destroy();
        throw error;
    }
}
/**
 * Wraps a stateful hash with a bounded direct path for ordinary byte arrays.
 * Algorithm-specific padding, scratch leasing, reentry, and cleanup remain inside `direct`.
 * @param stateful - Existing createHasher-compatible fallback.
 * @param maxLen - Largest input length accepted by the direct path, inclusive.
 * @param direct - Closed short-input implementation.
 * @param onlyDefaultOpts - Whether any supplied options object must use the stateful path.
 * @returns Frozen callable hash with the stateful wrapper's public metadata.
 * @example
 * Wrap a one-block implementation whose padding accepts at most 55 input bytes.
 * ```ts
 * const hash = _wrapShortHash(stateful, 55, direct);
 * ```
 */
function _wrapShortHash(stateful, maxLen, direct, onlyDefaultOpts = false) {
    const U8_PROTOTYPE = Uint8Array.prototype;
    const GET_PROTOTYPE = Object.getPrototypeOf;
    const IS_VIEW = ArrayBuffer.isView;
    const HAS_OWN = Object.prototype.hasOwnProperty;
    const GET_TAG = Object.getOwnPropertyDescriptor(GET_PROTOTYPE(U8_PROTOTYPE), Symbol.toStringTag).get;
    const oneShot = (msg, opts) =>
    // These intrinsic checks cannot invoke input-controlled code: Proxies fail isView before
    // getPrototypeOf, while subclasses, Buffer, cross-realm views, and forged metadata stay on the
    // stateful path. Passing all checks guarantees a plain Uint8Array, so abytes(msg) is skipped.
    (onlyDefaultOpts && opts !== undefined) ||
        !IS_VIEW(msg) ||
        GET_PROTOTYPE(msg) !== U8_PROTOTYPE ||
        GET_TAG.call(msg) !== 'Uint8Array' ||
        HAS_OWN.call(msg, 'length') ||
        HAS_OWN.call(msg, 'buffer') ||
        HAS_OWN.call(msg, 'byteOffset') ||
        HAS_OWN.call(msg, 'byteLength') ||
        msg.length > maxLen
        ? stateful(msg, opts)
        : direct(msg, msg.length);
    return Object.freeze(Object.assign(oneShot, stateful));
}
function _initHasher(hashC, hashCons, info) {
    const tmp = hashCons(undefined);
    hashC.outputLen = tmp.outputLen;
    hashC.blockLen = tmp.blockLen;
    hashC.canXOF = tmp.canXOF;
    hashC.create = (opts) => hashCons(opts);
    if (info)
        Object.assign(hashC, info);
    return Object.freeze(hashC);
}
/**
 * Internal factory for library-owned fixed-output hashes with static metadata and `outputLen`.
 * Avoids pulling `checkOpts` and `_checkOutputLength` into tree-shaken bundles.
 * @param hashCons - hash constructor or factory
 * @param info - library-owned metadata such as DER OID
 * @returns Frozen callable hash wrapper with `.create()`.
 * @example
 * ```ts
 * import { _createHasher } from '@noble/hashes/utils.js';
 * import { sha256 } from '@noble/hashes/sha2.js';
 * const wrapped = _createHasher(sha256.create);
 * wrapped(new Uint8Array([1]));
 * ```
 * @internal
 */
function _createHasher(hashCons, info) {
    const hashC = (msg, opts) => {
        const h = hashCons(opts);
        try {
            return h.update(msg).digest();
        }
        catch (error) {
            h.destroy();
            throw error;
        }
    };
    return _initHasher(hashC, hashCons, info);
}
/**
 * Internal factory for library-owned XOF / variable-output hashes. Validates `outputLen` before
 * absorbing input via `_hashOnce`, without pulling public `createHasher`'s `info` checks.
 * @param hashCons - hash constructor or factory
 * @param info - library-owned metadata such as DER OID
 * @returns Frozen callable hash wrapper with `.create()`.
 * @example
 * ```ts
 * import { _createXOFHasher } from '@noble/hashes/utils.js';
 * import { shake128 } from '@noble/hashes/sha3.js';
 * const wrapped = _createXOFHasher(shake128.create);
 * wrapped(new Uint8Array([1]));
 * ```
 * @internal
 */
function _createXOFHasher(hashCons, info) {
    const hashC = (msg, opts) => _hashOnce(hashCons(opts), msg);
    return _initHasher(hashC, hashCons, info);
}
/**
 * Creates a callable hash function from a stateful class constructor.
 * @param hashCons - hash constructor or factory
 * @param info - optional metadata such as DER OID
 * @returns Frozen callable hash wrapper with `.create()`.
 *   Wrapper construction eagerly calls `hashCons(undefined)` once to read
 *   `outputLen` / `blockLen`, so constructor side effects happen at module
 *   init time.
 * @throws On wrong argument types. {@link TypeError}
 * @example
 * Wrap a stateful hash constructor into a callable helper.
 * ```ts
 * import { createHasher } from '@noble/hashes/utils.js';
 * import { sha256 } from '@noble/hashes/sha2.js';
 * const wrapped = createHasher(sha256.create, { oid: sha256.oid });
 * wrapped(new Uint8Array([1]));
 * ```
 */
function createHasher(hashCons, info = {}) {
    if (typeof hashCons !== 'function')
        throw new TypeError('"hashCons" expected function, got type=' + typeof hashCons);
    info = checkOpts({}, info, 'info', ['oid']);
    return _createXOFHasher(hashCons, info);
}
/**
 * Cryptographically secure PRNG backed by `crypto.getRandomValues`.
 * @param bytesLength - number of random bytes to generate
 * @returns Random bytes.
 * The platform `getRandomValues()` implementation still defines any
 * single-call length cap, and this helper rejects oversize requests
 * with a stable library `RangeError` instead of host-specific errors.
 * @throws On wrong argument types. {@link TypeError}
 * @throws On wrong argument ranges or values. {@link RangeError}
 * @throws If the current runtime does not provide `crypto.getRandomValues`. {@link Error}
 * @example
 * Generate a fresh random key or nonce.
 * ```ts
 * const key = randomBytes(16);
 * ```
 */
function randomBytes(bytesLength = 32) {
    // Match the repo's other length-taking helpers instead of relying on Uint8Array coercion.
    anumber(bytesLength, 'bytesLength');
    const cr = typeof globalThis === 'object' ? globalThis.crypto : null;
    if (typeof cr?.getRandomValues !== 'function')
        throw new Error('crypto.getRandomValues must be defined');
    // Web Cryptography API Level 2 §10.1.1:
    // if `byteLength > 65536`, throw `QuotaExceededError`.
    // Keep the guard explicit so callers can see the quota in code
    // instead of discovering it by reading the spec or host errors.
    // This wrapper surfaces the same quota as a stable library RangeError.
    if (bytesLength > 65536)
        throw new RangeError(`"bytesLength" expected <= 65536, got ${bytesLength}`);
    return cr.getRandomValues(new Uint8Array(bytesLength));
}
/**
 * Creates OID metadata for NIST hashes with prefix `06 09 60 86 48 01 65 03 04 02`.
 * @param suffix - final OID byte for the selected hash.
 *   The helper accepts any byte even though only the documented NIST hash
 *   suffixes are meaningful downstream.
 * @returns Object containing the DER-encoded OID.
 * @example
 * Build OID metadata for a NIST hash.
 * ```ts
 * oidNist(0x01);
 * ```
 */
const oidNist = (suffix) => ({
    // Current NIST hashAlgs suffixes used here fit in one DER subidentifier octet.
    // Larger suffix values would need base-128 OID encoding and a different length byte.
    oid: Uint8Array.from([0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x02, suffix]),
});

return {abool,abytes,aexists,anumber,aoutput,createView,_createHasher,_wrapShortHash,clean,oidNist,bytesToHex}
})();
const u64=(()=>{
/**
 * Internal helpers for u64.
 * BigUint64Array is too slow as per 2026, so we implement it using
 * Uint32Array.
 * @privateRemarks TODO: re-check {@link https://issues.chromium.org/issues/42212588}
 * @module
 */
const U32_MASK64 = /* @__PURE__ */ (() => BigInt(2 ** 32 - 1))();
const _32n = /* @__PURE__ */ BigInt(32);
// Split bigint into two 32-bit halves. With `le=true`, returned fields become `{ h: low, l: high
// }` to match little-endian word order rather than the property names.
function fromBig(n, le = false) {
    if (le)
        return { h: Number(n & U32_MASK64), l: Number((n >> _32n) & U32_MASK64) };
    return { h: Number((n >> _32n) & U32_MASK64) | 0, l: Number(n & U32_MASK64) | 0 };
}
// Split bigint list into `[highWords, lowWords]` when `le=false`; with `le=true`, the first array
// holds the low halves because `fromBig(...)` swaps the semantic meaning of `h` and `l`.
function split(lst, le = false) {
    const len = lst.length;
    let Ah = new Uint32Array(len);
    let Al = new Uint32Array(len);
    for (let i = 0; i < len; i++) {
        const { h, l } = fromBig(lst[i], le);
        [Ah[i], Al[i]] = [h, l];
    }
    return [Ah, Al];
}
// Combine explicit `(high, low)` 32-bit halves into a bigint; `>>> 0` normalizes signed JS
// bitwise results back to uint32 first, and little-endian callers must swap.
const toBig = (h, l) => (BigInt(h >>> 0) << _32n) | BigInt(l >>> 0);
// Split a JS number into u32 halves without a BigInt allocation. Exact only for integers
// `0 <= n < 2**53`; callers use it on byte / bit counters, which JS length math caps far below
// that (an ArrayBuffer cannot exceed 2**53 - 1 bytes).
const fromNumH = (n) => (n / 2 ** 32) | 0;
const fromNumL = (n) => n >>> 0;
// Drop-in replacement for `view.setBigUint64(byteOffset, BigInt(n), isLE)` without the per-call
// BigInt allocation. Same `n < 2**53` precondition as `fromNumH`/`fromNumL`.
function setU64FromNum(view, byteOffset, n, isLE) {
    const h = fromNumH(n);
    const l = fromNumL(n);
    view.setUint32(byteOffset, isLE ? l : h, isLE);
    view.setUint32(byteOffset + 4, isLE ? h : l, isLE);
}
// High 32-bit half of a 64-bit logical right shift for `s` in `0..31`.
const shrSH = (h, _l, s) => h >>> s;
// Low 32-bit half of a 64-bit logical right shift, valid for `s` in `1..31`.
const shrSL = (h, l, s) => (h << (32 - s)) | (l >>> s);
// High 32-bit half of a 64-bit right rotate, valid for `s` in `1..31`.
const rotrSH = (h, l, s) => (h >>> s) | (l << (32 - s));
// Low 32-bit half of a 64-bit right rotate, valid for `s` in `1..31`.
const rotrSL = (h, l, s) => (h << (32 - s)) | (l >>> s);
// High 32-bit half of a 64-bit right rotate, valid for `s` in `33..63`; `32` uses `rotr32*`.
const rotrBH = (h, l, s) => (h << (64 - s)) | (l >>> (s - 32));
// Low 32-bit half of a 64-bit right rotate, valid for `s` in `33..63`; `32` uses `rotr32*`.
const rotrBL = (h, l, s) => (h >>> (s - 32)) | (l << (64 - s));
// High 32-bit half of a 64-bit right rotate for `s === 32`; this is just the swapped low half.
const rotr32H = (_h, l) => l;
// Low 32-bit half of a 64-bit right rotate for `s === 32`; this is just the swapped high half.
const rotr32L = (h, _l) => h;
// 64-bit left rotates (rotl*) are not defined here: sha3.ts, their only consumer, keeps
// local copies so V8 inlines them into keccakP.
// Add two split 64-bit words and return the split `{ h, l }` sum.
// JS uses 32-bit signed integers for bitwise operations, so we cannot simply shift the carry out
// of the low sum and instead use division.
function add(Ah, Al, Bh, Bl) {
    const l = (Al >>> 0) + (Bl >>> 0);
    return { h: (Ah + Bh + ((l / 2 ** 32) | 0)) | 0, l: l | 0 };
}
// Addition with more than 2 elements
// Unmasked low-word accumulator for 3-way addition; pass the raw result into `add3H(...)`.
const add3L = (Al, Bl, Cl) => (Al >>> 0) + (Bl >>> 0) + (Cl >>> 0);
// High-word finalize step for 3-way addition; `low` must be the untruncated output of `add3L(...)`.
const add3H = (low, Ah, Bh, Ch) => (Ah + Bh + Ch + ((low / 2 ** 32) | 0)) | 0;
// Unmasked low-word accumulator for 4-way addition; pass the raw result into `add4H(...)`.
const add4L = (Al, Bl, Cl, Dl) => (Al >>> 0) + (Bl >>> 0) + (Cl >>> 0) + (Dl >>> 0);
// High-word finalize step for 4-way addition; `low` must be the untruncated output of `add4L(...)`.
const add4H = (low, Ah, Bh, Ch, Dh) => (Ah + Bh + Ch + Dh + ((low / 2 ** 32) | 0)) | 0;
// Unmasked low-word accumulator for 5-way addition; pass the raw result into `add5H(...)`.
const add5L = (Al, Bl, Cl, Dl, El) => (Al >>> 0) + (Bl >>> 0) + (Cl >>> 0) + (Dl >>> 0) + (El >>> 0);
// High-word finalize step for 5-way addition; `low` must be the untruncated output of `add5L(...)`.
const add5H = (low, Ah, Bh, Ch, Dh, Eh) => (Ah + Bh + Ch + Dh + Eh + ((low / 2 ** 32) | 0)) | 0;
// prettier-ignore


return {setU64FromNum}
})();
const md=(()=>{
/**
 * Internal Merkle-Damgard hash utils.
 * @module
 */
const { setU64FromNum } = u64;
const { abool, abytes, aexists, anumber, aoutput, createView } = utils;
/**
 * Shared 32-bit conditional boolean primitive reused by SHA-256, SHA-1, and MD5 `F`.
 * Returns bits from `b` when `a` is set, otherwise from `c`.
 * The XOR form is equivalent to MD5's `F(X,Y,Z) = XY v not(X)Z` because the masked terms never
 * set the same bit.
 * @param a - selector word
 * @param b - word chosen when selector bit is set
 * @param c - word chosen when selector bit is clear
 * @returns Mixed 32-bit word.
 * @example
 * Combine three words with the shared 32-bit choice primitive.
 * ```ts
 * Chi(0xffffffff, 0x12345678, 0x87654321);
 * ```
 */
function Chi(a, b, c) {
    return (a & b) ^ (~a & c);
}
/**
 * Shared 32-bit majority primitive reused by SHA-256 and SHA-1.
 * Returns bits shared by at least two inputs.
 * @param a - first input word
 * @param b - second input word
 * @param c - third input word
 * @returns Mixed 32-bit word.
 * @example
 * Combine three words with the shared 32-bit majority primitive.
 * ```ts
 * Maj(0xffffffff, 0x12345678, 0x87654321);
 * ```
 */
function Maj(a, b, c) {
    return (a & b) ^ (a & c) ^ (b & c);
}
/**
 * Merkle-Damgard hash construction base class.
 * Could be used to create MD5, RIPEMD, SHA1, SHA2.
 * Accepts only byte-aligned `Uint8Array` input, even when the underlying spec describes bit
 * strings with partial-byte tails.
 * @param blockLen - internal block size in bytes
 * @param outputLen - digest size in bytes
 * @param padOffset - trailing length field size in bytes
 * @param isLE - whether length and state words are encoded in little-endian
 * @example
 * Use a concrete subclass to get the shared Merkle-Damgard update/digest flow.
 * ```ts
 * import { _SHA1 } from '@noble/hashes/legacy.js';
 * const hash = new _SHA1();
 * hash.update(new Uint8Array([97, 98, 99]));
 * hash.digest();
 * ```
 */
class HashMD {
    blockLen;
    outputLen;
    canXOF = false;
    padOffset;
    isLE;
    // For partial updates less than block size
    buffer;
    view;
    finished = false;
    length = 0;
    pos = 0;
    destroyed = false;
    constructor(blockLen, outputLen, padOffset, isLE) {
        anumber(blockLen, 'blockLen');
        anumber(outputLen, 'outputLen');
        anumber(padOffset, 'padOffset');
        abool(isLE, 'isLE');
        this.blockLen = blockLen;
        this.outputLen = outputLen;
        this.padOffset = padOffset;
        this.isLE = isLE;
        this.buffer = new Uint8Array(blockLen);
        this.view = createView(this.buffer);
    }
    update(data) {
        aexists(this);
        abytes(data);
        const { view, buffer, blockLen } = this;
        const len = data.length;
        let processed = false;
        for (let pos = 0; pos < len;) {
            const take = Math.min(blockLen - this.pos, len - pos);
            // Fast path only when there is no buffered partial block: `take === blockLen` implies
            // `this.pos === 0`, so we can process full blocks directly from the input view.
            if (take === blockLen) {
                // A lone full block (e.g. HMAC's key pad) is cheaper to copy through the internal buffer
                // than to wrap in a fresh DataView. Wipe the copy: it may be key material. The byteLength
                // check keeps the DataView RangeError for inputs whose `length` overstates their bytes.
                if (len - pos < 2 * blockLen && data.byteLength - pos >= blockLen) {
                    buffer.set(len === blockLen ? data : data.subarray(pos, pos + blockLen));
                    this.process(view, 0);
                    buffer.fill(0);
                    pos += blockLen;
                    processed = true;
                    continue;
                }
                const dataView = createView(data);
                for (; blockLen <= len - pos; pos += blockLen)
                    this.process(dataView, pos);
                processed = true;
                continue;
            }
            // When the whole input is buffered in one go (common for short messages), passing `data`
            // directly avoids allocating a subarray view.
            buffer.set(pos === 0 && take === len ? data : data.subarray(pos, pos + take), this.pos);
            this.pos += take;
            pos += take;
            if (this.pos === blockLen) {
                this.process(view, 0);
                this.pos = 0;
                processed = true;
            }
        }
        this.length += data.length;
        // Shared schedule buffers only pick up input-derived words inside process(); if everything
        // was buffered without processing, there is nothing to zero.
        if (processed)
            this.roundClean();
        return this;
    }
    digestInto(out) {
        aexists(this);
        aoutput(out, this);
        this.finished = true;
        // Padding
        // We can avoid allocation of buffer for padding completely if it
        // was previously not allocated here. But it won't change performance.
        const { buffer, view, blockLen, isLE } = this;
        let { pos } = this;
        // append the bit '1' to the message, then zero-pad the rest of the block
        buffer[pos++] = 0b10000000;
        buffer.fill(0, pos);
        // we have less than padOffset left in buffer, so we cannot put length in
        // current block, need process it and pad again
        if (this.padOffset > blockLen - pos) {
            this.process(view, 0);
            buffer.fill(0);
        }
        // `padOffset` reserves the whole length field. For SHA-384/512 the high 64 bits stay zero from
        // the padding fill above, and JS will overflow before user input can make that half non-zero.
        // So we only need to write the low 64 bits here (`length * 8` only scales the exponent of an
        // integer below 2**53, so the split inside the helper stays exact).
        setU64FromNum(view, blockLen - 8, this.length * 8, isLE);
        this.process(view, 0);
        // The final block above is processed outside update(), so the shared message-schedule
        // buffers (e.g. SHA256_W) would otherwise retain input-derived words after digest().
        this.roundClean();
        const len = this.outputLen;
        // NOTE: we do division by 4 later, which must be fused in single op with modulo by JIT
        const outLen = len / 4;
        const state = this.get();
        // Subclass-misconfiguration invariant: outputLen must be 32-bit aligned and fit the state.
        if (len % 4 || outLen > state.length)
            throw new Error('invalid outputLen');
        // Plain byte stores: a DataView over `out` would be a fresh allocation on every digest.
        for (let i = 0, p = 0; i < outLen; i++, p += 4) {
            const w = state[i];
            if (isLE) {
                out[p] = w;
                out[p + 1] = w >>> 8;
                out[p + 2] = w >>> 16;
                out[p + 3] = w >>> 24;
            }
            else {
                out[p] = w >>> 24;
                out[p + 1] = w >>> 16;
                out[p + 2] = w >>> 8;
                out[p + 3] = w;
            }
        }
    }
    digest() {
        const { buffer, outputLen } = this;
        this.digestInto(buffer);
        // Copy before destroy(): subclasses wipe `buffer` during cleanup, but `digest()` must return
        // fresh bytes to the caller.
        const res = buffer.slice(0, outputLen);
        this.destroy();
        return res;
    }
    _cloneIntoMeta(to) {
        const { buffer, length, finished, destroyed, pos } = this;
        to.destroyed = destroyed;
        to.finished = finished;
        to.length = length;
        to.pos = pos;
        // Only partial-block bytes need copying: when `length % blockLen === 0`, `pos === 0` and
        // later `update()` / `digestInto()` overwrite `to.buffer` from the start before reading it.
        if (pos)
            to.buffer.set(buffer); // Avoid a hot modulo guard.
        return to;
    }
    clone() {
        return this._cloneInto();
    }
}
/**
 * Initial SHA-2 state: fractional parts of square roots of first 16 primes 2..53.
 * Check out `test/misc/sha2-gen-iv.js` for recomputation guide.
 */
/**
 * Derives the first 32 fractional bits of `fn(p)` for the first `out.length` primes `p`, verified
 * against a 32-bit rolling checksum (`31 * h + w`) so a broken root implementation fails fast.
 * @param out - destination typed array to fill
 * @param fn - root function (`Math.sqrt` or `Math.cbrt`)
 * @param check - expected 32-bit signed polynomial checksum over the derived words
 * @returns The filled `out` array.
 * @throws If the derived words fail the integrity checksum. {@link Error}
 * @example
 * ```ts
 * import { _primeRoots } from '@noble/hashes/_md.js';
 * const iv = _primeRoots(new Uint32Array(8), Math.sqrt, -1516613119);
 * ```
 * @internal
 */
function _primeRoots(out, fn, check) {
    let h = 0;
    for (let p = 2, i = 0; i < out.length; p++) {
        let d = 2;
        while (p % d)
            d++;
        if (d === p) {
            const w = ((fn(p) % 1) * 2 ** 32) | 0;
            out[i++] = w;
            h = ((h << 5) - h + w) | 0;
        }
    }
    if (h !== check)
        throw new Error('invalid SHA2 constants');
    return out;
}
/** Initial SHA256 state from RFC 6234 §6.1: the first 32 bits of the fractional parts of the
 * square roots of the first eight prime numbers. Exported as a shared table; callers must treat
 * it as read-only because constructors copy words from it by index. */
const SHA256_IV = /* @__PURE__ */ _primeRoots(
/* @__PURE__ */ new Uint32Array(8), Math.sqrt, -1516613119);
/** Initial SHA224 state `H(0)` from RFC 6234 §6.1. Exported as a shared table; callers must
 * treat it as read-only because constructors copy words from it by index. */
const SHA224_IV = /* @__PURE__ */ Uint32Array.from([
    0xc1059ed8, 0x367cd507, 0x3070dd17, 0xf70e5939, 0xffc00b31, 0x68581511, 0x64f98fa7, 0xbefa4fa4,
]);
/** Initial SHA384 state from RFC 6234 §6.3: eight RFC 64-bit `H(0)` words stored as sixteen
 * big-endian 32-bit halves. Derived from the fractional parts of the square roots of the ninth
 * through sixteenth prime numbers. Exported as a shared table; callers must treat it as read-only
 * because constructors copy halves from it by index. */
const SHA384_IV = /* @__PURE__ */ Uint32Array.from([
    0xcbbb9d5d, 0xc1059ed8, 0x629a292a, 0x367cd507, 0x9159015a, 0x3070dd17, 0x152fecd8, 0xf70e5939,
    0x67332667, 0xffc00b31, 0x8eb44a87, 0x68581511, 0xdb0c2e0d, 0x64f98fa7, 0x47b5481d, 0xbefa4fa4,
]);
/** Initial SHA512 state from RFC 6234 §6.3: eight RFC 64-bit `H(0)` words stored as sixteen
 * big-endian 32-bit halves. Derived from the fractional parts of the square roots of the first
 * eight prime numbers. Exported as a shared table; callers must treat it as read-only because
 * constructors copy halves from it by index. */
const SHA512_IV = /* @__PURE__ */ Uint32Array.from([
    0x6a09e667, 0xf3bcc908, 0xbb67ae85, 0x84caa73b, 0x3c6ef372, 0xfe94f82b, 0xa54ff53a, 0x5f1d36f1,
    0x510e527f, 0xade682d1, 0x9b05688c, 0x2b3e6c1f, 0x1f83d9ab, 0xfb41bd6b, 0x5be0cd19, 0x137e2179,
]);

return {_primeRoots,HashMD,SHA224_IV,SHA256_IV,SHA384_IV,SHA512_IV}
})();
const sha2=(()=>{
/**
 * SHA2 hash function. A.k.a. sha256, sha384, sha512, sha512_224, sha512_256.
 * SHA256 is the fastest hash implementable in JS, even faster than Blake3.
 * Check out {@link https://www.rfc-editor.org/rfc/rfc4634 | RFC 4634} and
 * {@link https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.180-4.pdf | FIPS 180-4}.
 * @module
 */
const { _primeRoots, HashMD, SHA224_IV, SHA256_IV, SHA384_IV, SHA512_IV } = md;
const { _createHasher, _wrapShortHash, clean, oidNist } = utils;
/**
 * SHA-224 / SHA-256 round constants from RFC 6234 §5.1: the first 32 bits
 * of the cube roots of the first 64 primes (2..311).
 * Derived at import time with a 32-bit integrity checksum (~6,483-ULP margin to nearest boundary).
 */
const SHA256_K = /* @__PURE__ */ _primeRoots(
/* @__PURE__ */ new Int32Array(64), Math.cbrt, -366505483);
/**
 * Reusable 16-word rolling SHA-224 / SHA-256 message schedule (off-heap Int32Array avoids
 * V8 on-heap pointer arithmetic and JSC bit-31 deopts). Shared with the short one-shot path.
 */
const SHA256_W = /* @__PURE__ */ new Int32Array(/* @__PURE__ */ new ArrayBuffer(64));
// Reuse the rolling schedule and chaining state for short one-shot calls. Reentrant calls get
// private scratch; both are wiped after every call, including exceptional exits.
let sha256OneShotBusy = false;
function setBig32(out, pos, word) {
    out[pos] = word >>> 24;
    out[pos + 1] = word >>> 16;
    out[pos + 2] = word >>> 8;
    out[pos + 3] = word;
}
/** Reusable SHA-224 / SHA-256 chaining state for short one-shot calls. */
const SHA256_S = /* @__PURE__ */ new Int32Array(8);
// Shared two-round ring compressor used by both SHA2_32B.process() and the short one-shot path.
// S is the chaining value (updated in place); W is the loaded block and is clobbered. S and W are
// Int32Arrays: JSC deoptimizes Uint32Array loads with bit 31 set.
// This stays outside the lease's try/finally: wrapping the hot loop in a finally region prevents
// V8 from optimizing it.
// BEGIN generated SHA-256 compression
// Generated by test/misc/unrolled-sha2.js from FIPS 180-4. Do not edit by hand.
// prettier-ignore
function sha256Compress(S, W) {
    let A = S[0], B = S[1], C = S[2], D = S[3], E = S[4], F = S[5], G = S[6], H = S[7];
    let T1 = 0, T2 = 0;
    for (let i = 0; i < 64; i += 2) {
        const j = i & 15;
        let w0 = W[j];
        if (i >= 16) {
            const W15 = W[(j + 1) & 15], W2 = W[(j + 14) & 15];
            w0 = (((w0 + (((W15 >>> 7) | (W15 << 25)) ^ ((W15 >>> 18) | (W15 << 14)) ^ (W15 >>> 3))) | 0) + ((W[(j + 9) & 15] + (((W2 >>> 17) | (W2 << 15)) ^ ((W2 >>> 19) | (W2 << 13)) ^ (W2 >>> 10))) | 0)) | 0;
            W[j] = w0;
        }
        T1 = (((((H + SHA256_K[i]) | 0) + w0) | 0) + (G ^ (E & (F ^ G)))) | 0;
        T1 = (T1 + (((E >>> 6) | (E << 26)) ^ ((E >>> 11) | (E << 21)) ^ ((E >>> 25) | (E << 7)))) | 0;
        T2 = ((((A >>> 2) | (A << 30)) ^ ((A >>> 13) | (A << 19)) ^ ((A >>> 22) | (A << 10))) + ((A & B) ^ (C & (A ^ B)))) | 0;
        H = G;
        G = F;
        F = E;
        E = (D + T1) | 0;
        D = C;
        C = B;
        B = A;
        A = (T1 + T2) | 0;
        const j1 = (i + 1) & 15;
        let w1 = W[j1];
        if (i >= 16) {
            const W15 = W[(j1 + 1) & 15], W2 = W[(j1 + 14) & 15];
            w1 = (((w1 + (((W15 >>> 7) | (W15 << 25)) ^ ((W15 >>> 18) | (W15 << 14)) ^ (W15 >>> 3))) | 0) + ((W[(j1 + 9) & 15] + (((W2 >>> 17) | (W2 << 15)) ^ ((W2 >>> 19) | (W2 << 13)) ^ (W2 >>> 10))) | 0)) | 0;
            W[j1] = w1;
        }
        T1 = (((((H + SHA256_K[i + 1]) | 0) + w1) | 0) + (G ^ (E & (F ^ G)))) | 0;
        T1 = (T1 + (((E >>> 6) | (E << 26)) ^ ((E >>> 11) | (E << 21)) ^ ((E >>> 25) | (E << 7)))) | 0;
        T2 = ((((A >>> 2) | (A << 30)) ^ ((A >>> 13) | (A << 19)) ^ ((A >>> 22) | (A << 10))) + ((A & B) ^ (C & (A ^ B)))) | 0;
        H = G;
        G = F;
        F = E;
        E = (D + T1) | 0;
        D = C;
        C = B;
        B = A;
        A = (T1 + T2) | 0;
    }
    S[0] = (A + S[0]) | 0;
    S[1] = (B + S[1]) | 0;
    S[2] = (C + S[2]) | 0;
    S[3] = (D + S[3]) | 0;
    S[4] = (E + S[4]) | 0;
    S[5] = (F + S[5]) | 0;
    S[6] = (G + S[6]) | 0;
    S[7] = (H + S[7]) | 0;
}
// END generated SHA-256 compression
// Messages of 0..55 bytes pad to one block and 56..119 bytes to exactly two. Both geometries go
// through one loop and one compressor: separately spelled-out one- and two-block cores would
// each carry another textual copy of the round function into every sha256 bundle.
// The caller owns and wipes W and S.
function sha256OneShotCore(input, len, IV, outputLen, W, S) {
    // The exported IV tables are mutable for backwards compatibility; read them on every call.
    // Native conversion avoids JSC int32-overflow OSR exits on bit-31 IV words.
    S.set(IV);
    for (let start = 0;; start += 64) {
        // Message bytes inside this block: 0 when the second block holds only padding.
        const blockLen = Math.min(64, Math.max(0, len - start));
        let pos = 0;
        for (; pos + 4 <= blockLen; pos += 4) {
            const offset = start + pos;
            W[pos >>> 2] =
                (input[offset] << 24) |
                    (input[offset + 1] << 16) |
                    (input[offset + 2] << 8) |
                    input[offset + 3];
        }
        // Initialize every remaining padding word, even if a stateful call used W earlier.
        for (let i = pos >>> 2; i < 16; i++)
            W[i] = 0;
        let word = 0;
        let shift = 24;
        for (; pos < blockLen; pos++, shift -= 8)
            word |= input[start + pos] << shift;
        // The 0x80 terminator follows the last message byte: it lands in the block where the message
        // ends, which is the second one only if the message fills the first block completely.
        if (len >= start && blockLen < 64)
            W[pos >>> 2] = word | (0x80 << shift);
        // The 64-bit length needs 8 bytes after the terminator; len <= 119 keeps the high word zero.
        const last = len - start < 56;
        if (last)
            W[15] = len * 8;
        sha256Compress(S, W);
        if (last)
            break;
    }
    const out = new Uint8Array(outputLen);
    for (let pos = 0; pos < outputLen; pos += 4)
        setBig32(out, pos, S[pos >>> 2]);
    return out;
}
function sha256HashOneShot(input, len, IV, outputLen) {
    const shared = !sha256OneShotBusy;
    const W = shared ? SHA256_W : new Int32Array(16);
    const S = shared ? SHA256_S : new Int32Array(8);
    if (shared)
        sha256OneShotBusy = true;
    try {
        return sha256OneShotCore(input, len, IV, outputLen, W, S);
    }
    finally {
        for (let i = 0; i < 16; i++)
            W[i] = 0;
        for (let i = 0; i < 8; i++)
            S[i] = 0;
        if (shared)
            sha256OneShotBusy = false;
    }
}
function sha256Wrap(stateful, IV) {
    const outputLen = stateful.outputLen;
    return _wrapShortHash(stateful, 119, (input, len) => sha256HashOneShot(input, len, IV, outputLen));
}
/** Internal SHA-224 / SHA-256 compression engine from RFC 6234 §6.2. */
class SHA2_32B extends HashMD {
    // Chaining value in one Int32Array(8), updated in place by the shared sha256Compress().
    S;
    constructor(outputLen, IV) {
        super(64, outputLen, 8, false);
        const S = new Int32Array(8);
        S.set(IV);
        this.S = S;
    }
    get() {
        // Live view, not a copy: `digestInto()` only reads `outputLen / 4` words from it, and a copy
        // would leave an unwipeable duplicate of the state behind.
        return this.S;
    }
    _cloneInto(to) {
        (to ||= new this.constructor()).S.set(this.S);
        return this._cloneIntoMeta(to);
    }
    process(view, offset) {
        for (let i = 0; i < 16; i++, offset += 4)
            SHA256_W[i] = view.getInt32(offset, false);
        sha256Compress(this.S, SHA256_W);
    }
    roundClean() {
        for (let i = 0; i < 16; i++)
            SHA256_W[i] = 0;
    }
    destroy() {
        // HashMD callers route post-destroy usability through `destroyed`; zeroizing alone still leaves
        // update()/digest() callable on reused instances.
        this.destroyed = true;
        this.buffer.fill(0);
        for (let i = 0; i < 8; i++)
            this.S[i] = 0;
    }
}
/** Internal SHA-256 hash class grounded in RFC 6234 §6.2. */
class _SHA256 extends SHA2_32B {
    constructor() {
        super(32, SHA256_IV);
    }
}
/** Internal SHA-224 hash class grounded in RFC 6234 §6.2 and §8.5. */
class _SHA224 extends SHA2_32B {
    constructor() {
        super(28, SHA224_IV);
    }
}
// SHA2-512 is slower than sha256 in js because u64 operations are slow.
// SHA-384 / SHA-512 round constants (FIPS 180-4 §4.2.3): the first 64 fractional bits of the cube
// roots of the first 80 primes, as interleaved u32 halves (`K[2 * t]` high, `K[2 * t + 1]` low).
// Derived at import instead of shipping the 160-word table: ~0.2 ms once, ~0.9 KB less gzip.
// `test/misc/sha2-constants.js --check` compares this block against the FIPS table.
// BEGIN derived SHA-512 constants
const SHA512_K = /* @__PURE__ */ (() => {
    const K = new Uint32Array(160);
    const big = BigInt;
    const _2n = big(2);
    const _3n = big(3);
    const _2_32n = big(2 ** 32);
    for (let p = 2, i = 0; i < 160; p++) {
        // Trial division: `d` stops at the smallest divisor > 1, which is `p` itself for primes.
        let d = 2;
        while (p % d)
            d++;
        if (d < p)
            continue;
        // floor(cbrt(p) * 2**64) is the integer cube root of n = p * 2**192. Integer Newton iteration:
        // from any x > 0 one step lands at or above the root, then steps decrease strictly until the
        // root is reached. The float estimate only saves iterations; exactness does not depend on it.
        const n = big(p) << big(192);
        let y = big(Math.ceil(Math.cbrt(p) * 2 ** 40)) << big(24);
        let x;
        do {
            x = y;
            y = (_2n * x + n / (x * x)) / _3n;
        } while (y < x);
        // The Uint32Array store wraps mod 2**32, dropping the root's integer part (bits 64 and up).
        K[i++] = Number(x / _2_32n);
        K[i++] = Number(x % _2_32n);
    }
    return K;
})();
// END derived SHA-512 constants
// Reusable 16-word rolling high/low-half schedule for the RFC 6234 §6.4 64-bit `W_t` words.
const SHA512_W_H = /* @__PURE__ */ new Uint32Array(16);
const SHA512_W_L = /* @__PURE__ */ new Uint32Array(16);
// Reusable chaining state (eight 64-bit words as big-endian high/low halves) for short one-shot
// calls; wiped together with the schedule. Int32Array, not Uint32Array: JSC's compressor was ~10%
// slower when state loads could exceed int32.
const SHA512_S = /* @__PURE__ */ new Int32Array(16);
// Reentrant one-shot calls get private scratch, like SHA-256's lease.
let sha512OneShotBusy = false;
/**
 * Shared SHA-384 / SHA-512 / SHA-512/t compression (RFC 6234 §6.4) over split u32 halves:
 * `S += compress(S, W)`. `Wh`/`Wl` hold the 16 message words and are overwritten as a rolling
 * schedule. Every SHA-512-family caller (class and one-shot) uses this single copy.
 *
 * Shape notes, measured on V8/JSC: spelling the split rotates inline lets disjoint-bit halves be
 * XORed rather than ORed (fewer instructions where shifts fuse into XOR); `T1` sums its
 * state-independent `H + K + W` terms first so only `Ch` and `Sigma1` remain on the dependency
 * chain; and `T1`'s carry is deferred by feeding its exact low-half sum (< 5 * 2**32) into the
 * `E` and `A` sums (< 7 * 2**32, still exact in a double).
 */
function sha512Compress(S, Wh, Wl) {
    let Ah = S[0] | 0;
    let Al = S[1] | 0;
    let Bh = S[2] | 0;
    let Bl = S[3] | 0;
    let Ch = S[4] | 0;
    let Cl = S[5] | 0;
    let Dh = S[6] | 0;
    let Dl = S[7] | 0;
    let Eh = S[8] | 0;
    let El = S[9] | 0;
    let Fh = S[10] | 0;
    let Fl = S[11] | 0;
    let Gh = S[12] | 0;
    let Gl = S[13] | 0;
    let Hh = S[14] | 0;
    let Hl = S[15] | 0;
    for (let i = 0; i < 80; i++) {
        const j = i & 15;
        if (i >= 16) {
            // W[j] += sigma0(W[j + 1]) + W[j + 9] + sigma1(W[j + 14]), indices mod 16.
            const xh = Wh[(j + 1) & 15];
            const xl = Wl[(j + 1) & 15];
            const yh = Wh[(j + 14) & 15];
            const yl = Wl[(j + 14) & 15];
            // sigma0 = rotr 1 ^ rotr 8 ^ shr 7
            const s0h = (xh >>> 1) ^ (xl << 31) ^ (xh >>> 8) ^ (xl << 24) ^ (xh >>> 7);
            const s0l = (xh << 31) ^ (xl >>> 1) ^ (xh << 24) ^ (xl >>> 8) ^ (xh << 25) ^ (xl >>> 7);
            // sigma1 = rotr 19 ^ rotr 61 ^ shr 6
            const s1h = (yh >>> 19) ^ (yl << 13) ^ (yh << 3) ^ (yl >>> 29) ^ (yh >>> 6);
            const s1l = (yh << 13) ^ (yl >>> 19) ^ (yh >>> 29) ^ (yl << 3) ^ (yh << 26) ^ (yl >>> 6);
            const lo = Wl[(j + 9) & 15] + Wl[j] + (s0l >>> 0) + (s1l >>> 0);
            Wh[j] = Wh[(j + 9) & 15] + Wh[j] + s0h + s1h + ((lo / 2 ** 32) | 0);
            Wl[j] = lo;
        }
        // Sigma1 = rotr 14 ^ rotr 18 ^ rotr 41
        const S1h = (Eh >>> 14) ^ (El << 18) ^ (Eh >>> 18) ^ (El << 14) ^ (Eh << 23) ^ (El >>> 9);
        const S1l = (Eh << 18) ^ (El >>> 14) ^ (Eh << 14) ^ (El >>> 18) ^ (Eh >>> 9) ^ (El << 23);
        // T1 = H + K + W + Ch(E, F, G) + Sigma1(E); t1l is the untruncated low-half sum.
        const t1l = (Hl >>> 0) + SHA512_K[2 * i + 1] + Wl[j] + ((Gl ^ (El & (Fl ^ Gl))) >>> 0) + (S1l >>> 0);
        const T1h = Hh + SHA512_K[2 * i] + Wh[j] + (Gh ^ (Eh & (Fh ^ Gh))) + S1h;
        // Sigma0 = rotr 28 ^ rotr 34 ^ rotr 39
        const S0h = (Ah >>> 28) ^ (Al << 4) ^ (Ah << 30) ^ (Al >>> 2) ^ (Ah << 25) ^ (Al >>> 7);
        const S0l = (Ah << 4) ^ (Al >>> 28) ^ (Ah >>> 2) ^ (Al << 30) ^ (Ah >>> 7) ^ (Al << 25);
        const MAJh = (Ah & Bh) ^ (Ch & (Ah ^ Bh));
        const MAJl = (Al & Bl) ^ (Cl & (Al ^ Bl));
        Hh = Gh;
        Hl = Gl;
        Gh = Fh;
        Gl = Fl;
        Fh = Eh;
        Fl = El;
        // E = D + T1
        const el = (Dl >>> 0) + t1l;
        Eh = (Dh + T1h + ((el / 2 ** 32) | 0)) | 0;
        El = el | 0;
        Dh = Ch;
        Dl = Cl;
        Ch = Bh;
        Cl = Bl;
        Bh = Ah;
        Bl = Al;
        // A = T1 + Sigma0(A) + Maj(A, B, C)
        const al = t1l + (S0l >>> 0) + (MAJl >>> 0);
        Ah = (T1h + S0h + MAJh + ((al / 2 ** 32) | 0)) | 0;
        Al = al | 0;
    }
    // Add the compressed chunk to the current hash value.
    let l = (S[1] >>> 0) + (Al >>> 0);
    S[0] += Ah + ((l / 2 ** 32) | 0);
    S[1] = l;
    l = (S[3] >>> 0) + (Bl >>> 0);
    S[2] += Bh + ((l / 2 ** 32) | 0);
    S[3] = l;
    l = (S[5] >>> 0) + (Cl >>> 0);
    S[4] += Ch + ((l / 2 ** 32) | 0);
    S[5] = l;
    l = (S[7] >>> 0) + (Dl >>> 0);
    S[6] += Dh + ((l / 2 ** 32) | 0);
    S[7] = l;
    l = (S[9] >>> 0) + (El >>> 0);
    S[8] += Eh + ((l / 2 ** 32) | 0);
    S[9] = l;
    l = (S[11] >>> 0) + (Fl >>> 0);
    S[10] += Fh + ((l / 2 ** 32) | 0);
    S[11] = l;
    l = (S[13] >>> 0) + (Gl >>> 0);
    S[12] += Gh + ((l / 2 ** 32) | 0);
    S[13] = l;
    l = (S[15] >>> 0) + (Hl >>> 0);
    S[14] += Hh + ((l / 2 ** 32) | 0);
    S[15] = l;
}
// Big-endian word at byte `pos` of the padded message: input bytes, then 0x80, then zeros. The
// length field is written by the caller. Branches depend only on the public length.
function sha512PaddedWord(input, len, pos) {
    if (pos + 4 <= len)
        return (input[pos] << 24) | (input[pos + 1] << 16) | (input[pos + 2] << 8) | input[pos + 3];
    let word = 0;
    for (let k = 0; k < 4 && pos + k <= len; k++)
        word |= (pos + k < len ? input[pos + k] : 0x80) << (24 - 8 * k);
    return word;
}
// Short one-shot SHA-384 / SHA-512 / SHA-512/t over one or two padded blocks (<= 239 bytes). This
// reuses the shared compressor, so it adds only padding/serialization code. The caller owns and
// wipes the scratch arrays.
function sha512OneShotCore(input, len, IV, outputLen, S, Wh, Wl) {
    // The exported IV tables are mutable for backwards compatibility; mirror the stateful
    // constructors by reading their current values for every call.
    // Native conversion: a JIT-compiled Uint32Array -> Int32Array copy takes repeated int32-overflow
    // OSR exits on JSC (IV words have bit 31 set) and can leave this function stuck in Baseline.
    S.set(IV);
    const end = len < 112 ? 128 : 256;
    for (let block = 0; block < end; block += 128) {
        for (let i = 0; i < 16; i++) {
            Wh[i] = sha512PaddedWord(input, len, block + i * 8);
            Wl[i] = sha512PaddedWord(input, len, block + i * 8 + 4);
        }
        // 128-bit bit length: everything but the low word is zero for len <= 239.
        if (block + 128 === end)
            Wl[15] = len * 8;
        sha512Compress(S, Wh, Wl);
    }
    const out = new Uint8Array(outputLen);
    for (let pos = 0; pos < outputLen; pos += 4)
        setBig32(out, pos, S[pos >>> 2]);
    return out;
}
function sha512HashOneShot(input, len, IV, outputLen) {
    const shared = !sha512OneShotBusy;
    const S = shared ? SHA512_S : new Int32Array(16);
    const Wh = shared ? SHA512_W_H : new Uint32Array(16);
    const Wl = shared ? SHA512_W_L : new Uint32Array(16);
    if (shared)
        sha512OneShotBusy = true;
    try {
        return sha512OneShotCore(input, len, IV, outputLen, S, Wh, Wl);
    }
    finally {
        clean(S, Wh, Wl);
        if (shared)
            sha512OneShotBusy = false;
    }
}
function sha512Wrap(stateful, IV) {
    const outputLen = stateful.outputLen;
    return _wrapShortHash(stateful, 239, (input, len) => sha512HashOneShot(input, len, IV, outputLen));
}
/** Internal SHA-384 / SHA-512 compression engine from RFC 6234 §6.4. */
class SHA2_64B extends HashMD {
    // Chaining value as sixteen high/low u32 halves: Ah, Al, Bh, Bl, ..., Hh, Hl. The shared
    // compressor updates it in place, so `process()` copies no state in or out. Int32Array matches
    // the compressor's other callers (one element type at every call site).
    S;
    constructor(outputLen, IV) {
        super(128, outputLen, 16, false);
        this.S = new Int32Array(IV);
    }
    get() {
        // Live view, not a copy: `digestInto()` only reads `outputLen / 4` words from it, and a copy
        // would leave an unwipeable duplicate of the state behind.
        return this.S;
    }
    _cloneInto(to) {
        (to ||= new this.constructor()).S.set(this.S);
        return this._cloneIntoMeta(to);
    }
    process(view, offset) {
        for (let i = 0; i < 16; i++, offset += 8) {
            SHA512_W_H[i] = view.getUint32(offset);
            SHA512_W_L[i] = view.getUint32(offset + 4);
        }
        sha512Compress(this.S, SHA512_W_H, SHA512_W_L);
    }
    roundClean() {
        clean(SHA512_W_H, SHA512_W_L);
    }
    destroy() {
        // HashMD callers route post-destroy usability through `destroyed`; zeroizing alone still leaves
        // update()/digest() callable on reused instances.
        this.destroyed = true;
        clean(this.buffer, this.S);
    }
}
/** Internal SHA-512 hash class grounded in RFC 6234 §6.3 and §6.4. */
class _SHA512 extends SHA2_64B {
    constructor() {
        super(64, SHA512_IV);
    }
}
/** Internal SHA-384 hash class grounded in RFC 6234 §6.3 and §6.4. */
class _SHA384 extends SHA2_64B {
    constructor() {
        super(48, SHA384_IV);
    }
}
/**
 * Truncated SHA512/256 and SHA512/224.
 * SHA512_IV is XORed with 0xa5a5a5a5a5a5a5a5, then used as "intermediary" IV of SHA512/t.
 * Then t hashes string to produce result IV.
 * See the repo-side derivation recipe in `test/misc/sha2-gen-iv.js`.
 * These IV literals are checked against that script rather than a dedicated
 * local RFC section.
 */
/** SHA-512/224 IV derived by the SHA-512/t recipe in `test/misc/sha2-gen-iv.js` and
 * stored as sixteen big-endian 32-bit halves. */
const T224_IV = /* @__PURE__ */ Uint32Array.from([
    0x8c3d37c8, 0x19544da2, 0x73e19966, 0x89dcd4d6, 0x1dfab7ae, 0x32ff9c82, 0x679dd514, 0x582f9fcf,
    0x0f6d2b69, 0x7bd44da8, 0x77e36f73, 0x04c48942, 0x3f9d85a8, 0x6a1d36c8, 0x1112e6ad, 0x91d692a1,
]);
/** SHA-512/256 IV derived by the SHA-512/t recipe in `test/misc/sha2-gen-iv.js` and
 * stored as sixteen big-endian 32-bit halves. */
const T256_IV = /* @__PURE__ */ Uint32Array.from([
    0x22312194, 0xfc2bf72c, 0x9f555fa3, 0xc84c64c2, 0x2393b86b, 0x6f53b151, 0x96387719, 0x5940eabd,
    0x96283ee2, 0xa88effe3, 0xbe5e1e25, 0x53863992, 0x2b0199fc, 0x2c85b8aa, 0x0eb72ddc, 0x81c52ca2,
]);
/** Internal SHA-512/224 hash class using the derived `T224_IV` and the shared
 * RFC 6234 §6.4 compression engine. */
class _SHA512_224 extends SHA2_64B {
    constructor() {
        super(28, T224_IV);
    }
}
/** Internal SHA-512/256 hash class using the derived `T256_IV` and the shared
 * RFC 6234 §6.4 compression engine. */
class _SHA512_256 extends SHA2_64B {
    constructor() {
        super(32, T256_IV);
    }
}
/**
 * SHA2-256 hash function from RFC 4634. In JS it's the fastest: even faster than Blake3. Some info:
 *
 * - Trying 2^128 hashes would get 50% chance of collision, using birthday attack.
 * - BTC network is doing 2^70 hashes/sec (2^95 hashes/year) as per 2025.
 * - Each sha256 hash is executing 2^18 bit operations.
 * - Good 2024 ASICs can do 200Th/sec with 3500 watts of power, corresponding to 2^36 hashes/joule.
 * @param msg - message bytes to hash
 * @param opts - Reserved hash options.
 * @returns Digest bytes.
 * @example
 * Hash a message with SHA2-256.
 * ```ts
 * sha256(new Uint8Array([97, 98, 99]));
 * ```
 */
const sha256 = /* @__PURE__ */ sha256Wrap(
/* @__PURE__ */ _createHasher(() => new _SHA256(), /* @__PURE__ */ oidNist(0x01)), SHA256_IV);
/**
 * SHA2-224 hash function from RFC 4634.
 * @param msg - message bytes to hash
 * @param opts - Reserved hash options.
 * @returns Digest bytes.
 * @example
 * Hash a message with SHA2-224.
 * ```ts
 * sha224(new Uint8Array([97, 98, 99]));
 * ```
 */
const sha224 = /* @__PURE__ */ sha256Wrap(
/* @__PURE__ */ _createHasher(() => new _SHA224(), /* @__PURE__ */ oidNist(0x04)), SHA224_IV);
/**
 * SHA2-512 hash function from RFC 4634.
 * @param msg - message bytes to hash
 * @param opts - Reserved hash options.
 * @returns Digest bytes.
 * @example
 * Hash a message with SHA2-512.
 * ```ts
 * sha512(new Uint8Array([97, 98, 99]));
 * ```
 */
const sha512 = /* @__PURE__ */ sha512Wrap(
/* @__PURE__ */ _createHasher(() => new _SHA512(), /* @__PURE__ */ oidNist(0x03)), SHA512_IV);
/**
 * SHA2-384 hash function from RFC 4634.
 * @param msg - message bytes to hash
 * @param opts - Reserved hash options.
 * @returns Digest bytes.
 * @example
 * Hash a message with SHA2-384.
 * ```ts
 * sha384(new Uint8Array([97, 98, 99]));
 * ```
 */
const sha384 = /* @__PURE__ */ sha512Wrap(
/* @__PURE__ */ _createHasher(() => new _SHA384(), /* @__PURE__ */ oidNist(0x02)), SHA384_IV);
/**
 * SHA2-512/256 "truncated" hash function, with improved resistance to length extension attacks.
 * See the paper on {@link https://eprint.iacr.org/2010/548.pdf | truncated SHA512}.
 * @param msg - message bytes to hash
 * @param opts - Reserved hash options.
 * @returns Digest bytes.
 * @example
 * Hash a message with SHA2-512/256.
 * ```ts
 * sha512_256(new Uint8Array([97, 98, 99]));
 * ```
 */
const sha512_256 = /* @__PURE__ */ sha512Wrap(
/* @__PURE__ */ _createHasher(() => new _SHA512_256(), /* @__PURE__ */ oidNist(0x06)), T256_IV);
/**
 * SHA2-512/224 "truncated" hash function, with improved resistance to length extension attacks.
 * See the paper on {@link https://eprint.iacr.org/2010/548.pdf | truncated SHA512}.
 * @param msg - message bytes to hash
 * @param opts - Reserved hash options.
 * @returns Digest bytes.
 * @example
 * Hash a message with SHA2-512/224.
 * ```ts
 * sha512_224(new Uint8Array([97, 98, 99]));
 * ```
 */
const sha512_224 = /* @__PURE__ */ sha512Wrap(
/* @__PURE__ */ _createHasher(() => new _SHA512_224(), /* @__PURE__ */ oidNist(0x05)), T224_IV);

return {sha256}
})();
export const sha256=sha2.sha256
export const bytesToHex=utils.bytesToHex
