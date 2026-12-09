/**
 * 아주 작은 zip 읽기 (외부 라이브러리 없음).
 * 아이폰 카톡 "대화 내용 내보내기"는 대화를 Talk_…-1.txt, -2.txt … 로 나눠 zip으로 묶는다. 그 안의 파일을 꺼낸다.
 * - 중앙 디렉터리(파일 끝의 목록)를 읽고, 압축 없음(0)·deflate(8)만 푼다.
 * - deflate는 브라우저 내장 DecompressionStream('deflate-raw')로 푼다 (iOS 16.4+, Chrome 80+, Node 18+).
 * - 암호 걸린 zip, zip64(4GB 이상)는 지원하지 않는다.
 */

const EOCD = 0x06054b50;
const CEN = 0x02014b50;
const LOC = 0x04034b50;

/** 파일 앞 4바이트가 zip 서명(PK\x03\x04 또는 빈 zip PK\x05\x06)인지 */
export function isZip(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && ((b[2] === 3 && b[3] === 4) || (b[2] === 5 && b[3] === 6));
}

/** 이 환경에서 deflate zip을 풀 수 있는지 */
export const canInflate = () => typeof DecompressionStream === 'function';

async function inflateRaw(data) {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * zip 바이트 → [{ name, data(Uint8Array) }]. 폴더·macOS 부속 파일(__MACOSX/, ._*)은 뺀다.
 * @param {ArrayBuffer|Uint8Array} buf
 * @param {(name: string) => boolean} [want] 꺼낼 파일 고르기 (고르지 않은 파일은 풀지 않는다)
 */
export async function unzip(buf, want = () => true) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  // 끝에서부터 중앙 디렉터리 끝 표시를 찾는다 (뒤에 최대 65535바이트 주석이 붙을 수 있다)
  let end = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 0xffff); i--) {
    if (v.getUint32(i, true) === EOCD) { end = i; break; }
  }
  if (end < 0) throw new Error('zip 파일이 아니거나 손상되었습니다.');
  const count = v.getUint16(end + 10, true);
  let p = v.getUint32(end + 16, true);
  if (p === 0xffffffff || count === 0xffff) throw new Error('너무 큰 zip(zip64)은 열 수 없습니다.');
  const utf8 = new TextDecoder('utf-8');
  const out = [];
  for (let n = 0; n < count; n++) {
    if (p + 46 > b.length || v.getUint32(p, true) !== CEN) throw new Error('zip 목록이 손상되었습니다.');
    const flags = v.getUint16(p + 8, true);
    const method = v.getUint16(p + 10, true);
    const csize = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true);
    const extraLen = v.getUint16(p + 30, true);
    const commentLen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = utf8.decode(b.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    const base = name.split('/').pop();
    if (name.endsWith('/') || name.startsWith('__MACOSX/') || base.startsWith('._') || !want(name)) continue;
    if (flags & 1) throw new Error('암호가 걸린 zip은 열 수 없습니다.');
    if (v.getUint32(local, true) !== LOC) throw new Error('zip 파일이 손상되었습니다.');
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const raw = b.subarray(start, start + csize);
    let data;
    if (method === 0) data = raw.slice();
    else if (method === 8) {
      if (!canInflate()) throw new Error('이 브라우저는 zip을 풀 수 없습니다. 압축을 푼 .txt 파일을 열어 주세요.');
      data = await inflateRaw(raw);
    } else throw new Error(`지원하지 않는 압축 방식입니다 (${method}).`);
    out.push({ name, data });
  }
  return out;
}
