import assert from "node:assert/strict";
import { test } from "node:test";
import { columnLinks, fridayRates, moveSign, parseColumn, weekOf, type ColumnPicks } from "@/lib/sources/ibfriday";

// Sentences from Thời báo Tài chính's weekly columns of October and November 2026. Each Friday derived from them was
// checked against the State Bank's own daily figures (sbv.gov.vn, read 2026-12-01).

const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const pub = (iso: string) => Date.parse(iso);

test("weekOf: the week in the title and the Friday before it", () => {
  const w = weekOf("Thị trường tiền tệ tuần 23 - 27/11: Khối lượng trúng thầu OMO", pub("2026-11-28T07:32:23+07:00"))!;
  assert.deepEqual([w.start, w.end, w.friday], [day("2026-11-23"), day("2026-11-27"), day("2026-11-20")]);
  assert.equal(weekOf("Thị trường tiền tệ tuần 2-6/11: Vay mượn qua đêm", pub("2026-11-06T20:44:24+07:00"))!.friday, day("2026-10-30"));
  assert.equal(weekOf("Thị trường tiền tệ tuần  28/9 - 2/10: Lãi suất trồi sụt", pub("2026-10-03T07:58:59+07:00"))!.friday, day("2026-09-25"));
  // A week across the new year, published in January.
  const ny = weekOf("Thị trường tiền tệ tuần 29/12 - 2/1: …", pub("2027-01-02T08:00:00+07:00"))!;
  assert.deepEqual([ny.start, ny.end, ny.friday], [day("2026-12-29"), day("2027-01-02"), day("2026-12-25")]);
  assert.equal(weekOf("Thị trường tiền tệ: lãi suất tăng", pub("2026-11-28T07:00:00+07:00")), null);
  assert.equal(weekOf("Thị trường tiền tệ tuần 30 - 31/2", pub("2026-03-01T07:00:00+07:00")), null, "no 31 February");
});

test("moveSign: the verb right before the number", () => {
  assert.equal(moveSign("kỳ hạn 1 tuần giảm 0,49 điểm phần trăm, xuống 4,8%/năm", "0,49"), -1);
  assert.equal(moveSign("lãi suất kỳ hạn 1 tháng nhích tăng 0,05 điểm phần trăm lên 5,2%/năm", "0,05"), 1);
  assert.equal(moveSign("lãi suất qua đêm giảm xuống 4,51%/năm, thấp hơn 1,28 điểm phần trăm so với mức 5,79%/năm ngày 30/10", "1,28"), -1);
  assert.equal(moveSign("kỳ hạn 3 tháng tăng mạnh nhất, thêm 1,22 điểm phần trăm, lên 7,85%/năm", "1,22"), 1);
  assert.equal(moveSign("kỳ hạn 1 tháng giảm thêm 0,2 điểm phần trăm", "0,2"), -1);
  assert.equal(moveSign("kỳ hạn 3 tháng giảm nhẹ 0,09 điểm phần trăm, còn 6,64%/năm", "0,09"), -1);
  assert.equal(moveSign("lãi suất qua đêm ở mức 6,1%/năm", "0,84"), null);
});

const pick = (tenor: string, level: string, change: string, quote: string) => ({ tenor, level, change, quote });

test("fridayRates: week of 16-20/11 gives Friday 13/11 as the State Bank published it", () => {
  const text =
    "Chốt ngày 19/11, lãi suất liên ngân hàng kỳ hạn qua đêm ở mức 4,68%/năm, giảm 0,86 điểm phần trăm so với cuối tuần trước; kỳ hạn 1 tuần giảm 0,49 điểm phần trăm, xuống 4,8%/năm. Trái chiều, nhu cầu vốn ở các kỳ hạn dài hơn vẫn duy trì ở mức cao, đẩy lãi suất cao hơn. Theo đó, lãi suất kỳ hạn 2 tuần tăng 0,92 điểm phần trăm, lên 5,33%/năm; kỳ hạn 1 tháng nhích 0,05 điểm phần trăm, lên 5,36%/năm. Đáng chú ý, lãi suất kỳ hạn 3 tháng tăng mạnh nhất, thêm 1,22 điểm phần trăm, lên 7,85%/năm.";
  const picks: ColumnPicks = {
    day: "19/11",
    against: "so với cuối tuần trước",
    rates: [
      pick("on", "4,68", "0,86", "kỳ hạn qua đêm ở mức 4,68%/năm, giảm 0,86 điểm phần trăm"),
      pick("w1", "4,8", "0,49", "kỳ hạn 1 tuần giảm 0,49 điểm phần trăm, xuống 4,8%/năm"),
      pick("w2", "5,33", "0,92", "lãi suất kỳ hạn 2 tuần tăng 0,92 điểm phần trăm, lên 5,33%/năm"),
      pick("m1", "5,36", "0,05", "kỳ hạn 1 tháng nhích 0,05 điểm phần trăm, lên 5,36%/năm"),
    ],
  };
  const week = weekOf("Thị trường tiền tệ tuần 16 - 20/11", pub("2026-11-21T10:30:45+07:00"))!;
  const r = fridayRates(picks, text, week);
  assert.ok(!("refused" in r));
  assert.deepEqual(r.values, { on: 5.54, w1: 5.29, w2: 4.41, m1: 5.31 });
});

test("fridayRates: the base stated outright (week of 2-6/11, Friday 30/10), a tenor without a move (week of 9-13/11)", () => {
  const text =
    "Theo số liệu cập nhật đến ngày 5/11, lãi suất qua đêm giảm xuống 4,51%/năm, thấp hơn 1,28 điểm phần trăm so với mức 5,79%/năm ngày 30/10. Lãi suất kỳ hạn 1 tuần giảm 0,36 điểm phần trăm, xuống 5%/năm; kỳ hạn 2 tuần giảm 0,4 điểm phần trăm, còn 5,1%/năm.";
  const week = weekOf("Thị trường tiền tệ tuần 2-6/11", pub("2026-11-06T20:44:24+07:00"))!;
  const r = fridayRates(
    {
      day: "5/11",
      against: "so với mức 5,79%/năm ngày 30/10",
      rates: [
        pick("on", "4,51", "1,28", "lãi suất qua đêm giảm xuống 4,51%/năm, thấp hơn 1,28 điểm phần trăm"),
        pick("w1", "5", "0,36", "Lãi suất kỳ hạn 1 tuần giảm 0,36 điểm phần trăm, xuống 5%/năm"),
        pick("w2", "5,1", "0,4", "kỳ hạn 2 tuần giảm 0,4 điểm phần trăm, còn 5,1%/năm"),
      ],
    },
    text,
    week,
  );
  assert.ok(!("refused" in r));
  assert.deepEqual(r.values, { on: 5.79, w1: 5.36, w2: 5.5 });
  assert.equal(r.dropped.m1, "not given");

  const text2 = "Bước sang tuần này, lãi suất qua đêm giảm xuống 4,8%/năm ngày 12/11. Tương tự, lãi suất liên ngân hàng kỳ hạn 1 tuần giảm 0,9 điểm phần trăm, xuống 4,8%/năm;";
  const r2 = fridayRates(
    {
      day: "12/11",
      against: null,
      rates: [
        { tenor: "on", level: "4,8", change: null, quote: null },
        pick("w1", "4,8", "0,9", "kỳ hạn 1 tuần giảm 0,9 điểm phần trăm, xuống 4,8%/năm"),
      ],
    },
    text2,
    weekOf("Thị trường tiền tệ tuần 9 - 13/11", pub("2026-11-14T06:43:29+07:00"))!,
  );
  assert.ok(!("refused" in r2));
  assert.deepEqual(r2.values, { w1: 5.7 }, "6 November: 5,7 for one week; the overnight move is not given");
});

test("fridayRates: what is refused or dropped", () => {
  const text =
    "Chốt ngày 22/10, lãi suất kỳ hạn qua đêm ở mức 4,31%/năm, giảm 0,14 điểm phần trăm so với cuối tuần trước; kỳ hạn 1 tuần giảm 0,26 điểm phần trăm xuống 4,35%/năm. Lãi suất kỳ hạn 1 tháng giảm 0,72 điểm phần trăm xuống 5,11%/năm và kỳ hạn 3 tháng giảm 0,37 điểm phần trăm xuống 6,93%/năm. Lãi suất USD qua đêm ở mức 3,85%/năm, tăng 0,01 điểm phần trăm so với phiên trước.";
  const week = weekOf("Thị trường tiền tệ tuần 19 - 23/10", pub("2026-10-24T09:20:04+07:00"))!;
  const base = { day: "22/10", against: "so với cuối tuần trước" };
  // Each tenor goes wrong in its own way.
  const r = fridayRates(
    {
      ...base,
      rates: [
        pick("on", "3,85", "0,01", "Lãi suất USD qua đêm ở mức 3,85%/năm, tăng 0,01 điểm phần trăm"),
        pick("w1", "4,35", "0,26", "kỳ hạn 1 tuần giảm 0,26 điểm phần trăm xuống 4,35%/năm."),
        pick("w2", "6,93", "0,37", "kỳ hạn 2 tuần giảm 0,37 điểm phần trăm xuống 6,93%/năm"),
        pick("m1", "5,11", "0,72", "Lãi suất kỳ hạn 1 tháng giảm 0,72 điểm phần trăm xuống 5,11%/năm và kỳ hạn 3 tháng giảm 0,37"),
      ],
    },
    text,
    week,
  );
  assert.ok(!("refused" in r));
  assert.deepEqual(r.values, { w1: 4.61 }, "16 October: 4,61 for one week");
  assert.equal(r.dropped.on, "quote is about USD");
  assert.equal(r.dropped.w2, "quote not in the column");
  assert.equal(r.dropped.m1, "quote does not name this tenor alone");

  // Compared with the previous session, or rates for a day of another week: the whole column is refused.
  assert.deepEqual(fridayRates({ day: null, against: "so với phiên trước", rates: [] }, text, week), {
    refused: 'moves compared "so với phiên trước", not with Friday 16/10',
  });
  assert.deepEqual(fridayRates({ day: null, against: "so với đầu tuần", rates: [] }, text, week), {
    refused: 'comparison "so với đầu tuần" is not in the column',
  });
  assert.deepEqual(fridayRates({ day: "15/10", against: null, rates: [] }, text, week), { refused: "rates are for 15/10, outside the week" });
  // A level that is not in the quote.
  const r3 = fridayRates({ ...base, rates: [pick("on", "4,3", "0,14", "kỳ hạn qua đêm ở mức 4,31%/năm, giảm 0,14 điểm phần trăm")] }, text, week);
  assert.ok(!("refused" in r3) && r3.dropped.on === "level 4,3 not in the quote");
});

test("parseColumn and columnLinks: the parts of a column page and the tag page", () => {
  const page = `<html><head><meta property="og:title" content="Thị trường tiền tệ tuần 23 - 27/11: Khối lượng trúng thầu"/>
    <meta property="article:published_time" content="2026-11-28T07:32:23+07:00"/></head><body>
    <div class="article-detail-content"><p>Ngày 26/11, lãi suất qua đêm ở mức 6,1%/năm,</p><script>var x = "qua đêm 9%";</script>
    <figure><figcaption>Ảnh minh họa</figcaption></figure><p>tăng 0,84 điểm phần trăm so với cuối tuần trước.</p></div>
    <div class="article-tags">thị trường tiền tệ</div></body></html>`;
  const col = parseColumn(page)!;
  assert.equal(col.title, "Thị trường tiền tệ tuần 23 - 27/11: Khối lượng trúng thầu");
  assert.equal(col.published, pub("2026-11-28T07:32:23+07:00"));
  assert.ok(col.text.includes("6,1%/năm, tăng 0,84 điểm phần trăm") && !col.text.includes("9%") && !col.text.includes("Ảnh"), col.text);
  assert.equal(parseColumn("<html></html>"), null);

  const tag = `<a href="https://thoibaotaichinhvietnam.vn/thi-truong-tien-te-tuan-23-27-11-omo-207661.html">x</a>
    <a href="https://thoibaotaichinhvietnam.vn/thi-truong-tien-te-tuan-23-27-11-omo-207661.html">x</a>
    <a href="https://thoibaotaichinhvietnam.vn/gia-vang-hom-nay-207591.html">y</a>`;
  assert.deepEqual(columnLinks(tag), ["https://thoibaotaichinhvietnam.vn/thi-truong-tien-te-tuan-23-27-11-omo-207661.html"]);
});
