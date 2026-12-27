import AdmZip from "adm-zip";
import { crc32 } from "node:zlib";

const utf8 = new TextDecoder("utf-8", { fatal: true });
const browserTrace = /^(?:\d+-)?trace\.trace$/;
const framePath = /^screencast\/[^/\\]+\.jpeg$/;
const jpegStart = Buffer.from([0xff, 0xd8, 0xff]);
const jpegScan = Buffer.from([0xff, 0xda]);
const jpegEnd = Buffer.from([0xff, 0xd9]);

function readEvents(entries, name, origin) {
  const data = entries.get(name);
  if (!data?.length) throw new Error(`Missing or empty ${name}`);

  const [context, ...events] = utf8
    .decode(data)
    .replace(/\r?\n$/, "")
    .split("\n")
    .map((line, index) => {
      let event;
      try {
        event = JSON.parse(line);
      } catch (cause) {
        throw new Error(`Invalid JSON in ${name}:${index + 1}`, { cause });
      }
      if (typeof event?.type !== "string" || !event.type)
        throw new Error(`Invalid event in ${name}:${index + 1}`);
      return event;
    });

  if (
    context.type !== "context-options" ||
    context.origin !== origin ||
    !Number.isInteger(context.version) ||
    context.version < 1
  )
    throw new Error(`Invalid Playwright context in ${name}`);
  return events;
}

function validateTestActions(events) {
  const actions = new Set();
  let completed = false;
  for (const event of events) {
    if (event.type === "before") {
      if (
        typeof event.callId !== "string" ||
        !event.callId ||
        typeof event.method !== "string" ||
        !event.method ||
        !Number.isFinite(event.startTime)
      )
        throw new Error("Invalid action start in test.trace");
      actions.add(event.callId);
    } else if (event.type === "after") {
      if (!Number.isFinite(event.endTime) || !actions.delete(event.callId))
        throw new Error("Invalid action end in test.trace");
      completed = true;
    }
  }
  if (!completed || actions.size)
    throw new Error("Expected completed actions in test.trace");
}

function validateFrame(entries, event, name) {
  if (
    typeof event.file !== "string" ||
    !framePath.test(event.file) ||
    typeof event.pageId !== "string" ||
    !event.pageId ||
    !Number.isInteger(event.width) ||
    event.width <= 0 ||
    !Number.isInteger(event.height) ||
    event.height <= 0 ||
    !Number.isFinite(event.timestamp)
  )
    throw new Error(`Invalid screencast frame in ${name}`);

  const frame = entries.get(event.file);
  if (!frame) throw new Error(`Missing screencast frame: ${event.file}`);
  if (
    !jpegStart.equals(frame.subarray(0, jpegStart.length)) ||
    !frame.includes(jpegScan, jpegStart.length) ||
    !jpegEnd.equals(frame.subarray(-jpegEnd.length))
  )
    throw new Error(`Invalid JPEG screencast frame: ${event.file}`);
}

export function validateTrace(bytes) {
  if (!(bytes instanceof Uint8Array))
    throw new TypeError("Expected Playwright ZIP bytes");
  const zip = new AdmZip(Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes));
  const entries = new Map();
  for (const entry of zip.getEntries()) {
    if (entry.isDirectory) continue;
    const name = entry.entryName;
    if (entries.has(name)) throw new Error(`Duplicate ZIP entry: ${name}`);
    const data = entry.getData();
    // adm-zip checks the local header or data descriptor on extraction.
    if (data.length !== entry.header.size || crc32(data) !== entry.header.crc)
      throw new Error(`ZIP size or CRC mismatch: ${name}`);
    entries.set(name, data);
  }

  validateTestActions(readEvents(entries, "test.trace", "testRunner"));
  const browserTraces = [...entries.keys()].filter((name) =>
    browserTrace.test(name),
  );
  if (!browserTraces.length)
    throw new Error("Missing Playwright browser trace");

  let hasFrames = false;
  for (const name of browserTraces) {
    for (const event of readEvents(entries, name, "library")) {
      if (event.type !== "screencast-frame") continue;
      validateFrame(entries, event, name);
      hasFrames = true;
    }
  }
  if (!hasFrames) throw new Error("Missing Playwright screencast frames");
}
