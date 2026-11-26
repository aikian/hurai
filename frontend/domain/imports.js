import H from "./model";
export async function readSheets(file) {
  if (/\.csv$/i.test(file.name))
    return [
      {
        name: "CSV",
        rows: H.parseCSV((await file.text()).replace(/^\uFEFF/, "")),
      },
    ];
  if (!/\.xlsx$/i.test(file.name))
    throw Error("CSV 또는 XLSX 파일을 선택하세요.");
  const bytes = new Uint8Array(await file.arrayBuffer()),
    view = new DataView(bytes.buffer);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--)
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  if (end < 0) throw Error("올바른 XLSX 파일이 아닙니다.");
  const entries = new Map(),
    count = view.getUint16(end + 10, true);
  let pos = view.getUint32(end + 16, true);
  for (let i = 0; i < count; i++) {
    if (view.getUint32(pos, true) !== 0x02014b50)
      throw Error("XLSX ZIP 구조를 읽지 못했습니다.");
    const method = view.getUint16(pos + 10, true),
      size = view.getUint32(pos + 20, true),
      nameLen = view.getUint16(pos + 28, true),
      extra = view.getUint16(pos + 30, true),
      comment = view.getUint16(pos + 32, true),
      offset = view.getUint32(pos + 42, true),
      name = new TextDecoder().decode(
        bytes.subarray(pos + 46, pos + 46 + nameLen),
      );
    entries.set(name, { method, size, offset });
    pos += 46 + nameLen + extra + comment;
  }
  async function entry(name) {
    const e = entries.get(name);
    if (!e) return null;
    const p = e.offset;
    if (view.getUint32(p, true) !== 0x04034b50)
      throw Error("XLSX 파일 구조 오류");
    const start =
        p + 30 + view.getUint16(p + 26, true) + view.getUint16(p + 28, true),
      compressed = bytes.subarray(start, start + e.size);
    if (e.method === 0) return new TextDecoder().decode(compressed);
    if (e.method !== 8 || !globalThis.DecompressionStream)
      throw Error(
        "이 브라우저는 XLSX 압축 해제를 지원하지 않습니다. CSV로 저장해 가져오세요.",
      );
    try {
      const stream = new Blob([compressed])
        .stream()
        .pipeThrough(new DecompressionStream("deflate-raw"));
      return await new Response(stream).text();
    } catch {
      throw Error("XLSX 압축 해제에 실패했습니다. CSV로 저장해 가져오세요.");
    }
  }
  const parser = new DOMParser(),
    sharedText = await entry("xl/sharedStrings.xml"),
    shared = sharedText
      ? [
          ...parser
            .parseFromString(sharedText, "text/xml")
            .getElementsByTagNameNS("*", "si"),
        ].map((si) =>
          [...si.getElementsByTagNameNS("*", "t")]
            .map((t) => t.textContent)
            .join(""),
        )
      : [];
  const workbook = parser.parseFromString(
    await entry("xl/workbook.xml"),
    "text/xml",
  );
  const rels = parser.parseFromString(
    await entry("xl/_rels/workbook.xml.rels"),
    "text/xml",
  );
  const targets = new Map(
    [...rels.getElementsByTagNameNS("*", "Relationship")].map((r) => [
      r.getAttribute("Id"),
      r.getAttribute("Target"),
    ]),
  );
  const sheets = [];
  for (const sheet of workbook.getElementsByTagNameNS("*", "sheet")) {
    const target = targets.get(sheet.getAttribute("r:id"));
    if (!target) continue;
    const sheetName = new URL(
      target,
      "https://workbook.local/xl/",
    ).pathname.slice(1);
    const xml = parser.parseFromString(await entry(sheetName), "text/xml"),
      rows = [];
    for (const row of xml.getElementsByTagNameNS("*", "row")) {
      const cells = [];
      for (const c of row.getElementsByTagNameNS("*", "c")) {
        const ref = c.getAttribute("r") || "",
          col = /^[A-Z]+/.exec(ref)?.[0] || "A";
        let index = 0;
        for (const ch of col) index = index * 26 + ch.charCodeAt(0) - 64;
        index--;
        const type = c.getAttribute("t"),
          v = c.getElementsByTagNameNS("*", "v")[0]?.textContent || "",
          inline = c.getElementsByTagNameNS("*", "is")[0]?.textContent;
        let value =
          type === "s"
            ? (shared[+v] ?? "")
            : type === "inlineStr"
              ? inline || ""
              : v;
        if (
          type !== "s" &&
          type !== "inlineStr" &&
          /^\d{5}(\.\d+)?$/.test(value) &&
          /date|날짜|일자/i.test(rows[0]?.[index] || "")
        ) {
          const d = new Date(
            Date.UTC(1899, 11, 30) + Math.floor(+value) * 864e5,
          );
          value = d.toISOString().slice(0, 10);
        }
        if (type === "d" && /^\d{4}-\d{2}-\d{2}T/.test(value))
          value = value.slice(0, 10);
        if (
          type !== "s" &&
          type !== "inlineStr" &&
          Number(value) >= 0 &&
          Number(value) < 1 &&
          value !== "" &&
          /시간|시각|time/i.test(rows[0]?.[index] || "")
        ) {
          const minutes = Math.round(Number(value) * 1440) % 1440;
          value =
            String(Math.floor(minutes / 60)).padStart(2, "0") +
            ":" +
            String(minutes % 60).padStart(2, "0");
        }
        cells[index] = value;
      }
      rows.push(cells.map((x) => x ?? ""));
    }
    sheets.push({ name: sheet.getAttribute("name"), rows });
  }
  if (!sheets.length) throw Error("읽을 수 있는 시트가 없습니다.");
  return sheets;
}
