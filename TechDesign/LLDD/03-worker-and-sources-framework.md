# LLDD 03 — Worker và framework nguồn dữ liệu

> Phiên bản 0.3 · Ngày 2026-10-31 · Trạng thái: Đã triển khai
> Liên quan: [HLDD](../HLDD/HLDD.md) · [01 Database schema](01-database-schema.md) · [LLDD 02 Data sources](02-data-sources.md) · [07 Kiểm thử và vận hành](07-testing-and-operations.md)
> Mã nguồn: `config/sources.ts`, `lib/sources/{types,http,store,runner,index}.ts`, `worker/{index,lock,code-watch}.ts`, `lib/worker-info.ts`, `scripts/fetch.ts`

## 1. Interface

```ts
// lib/sources/types.ts
interface SourceContext {
  db: DatabaseSync;               // node:sqlite
  log: (msg: string) => void;     // đã gắn tiền tố "[<id>]"
  note: (msg: string) => void;    // lần chạy vẫn ok nhưng thiếu một phần; xem §2.2
}

interface Source {
  id: SourceId;                                   // khóa của SOURCE_META
  intervalMs: number;                             // lấy từ SOURCE_META
  requiresEnv?: string[];                         // thiếu env → nguồn bị bỏ qua (skipped)
  needsAi?: boolean;                              // cần AI provider đã cấu hình (lib/ai/config.ts)
  isDue?: (now: number, status: SourceStatusRow | undefined, db: DatabaseSync) => boolean; // ghi đè luật đến hạn (có thể đọc cờ trong bảng kv)
  run(ctx: SourceContext): Promise<number>;       // lấy → kiểm tra → ghi; trả về số bản ghi
}
```

**`config/sources.ts` (`SOURCE_META`)** khai báo `intervalMs`, `requiresEnv` và `needsAi` cho mọi nguồn. File này **không import fetcher**, nhờ vậy web server dùng được nó để tính stale mà không phải bundle code fetcher. `SourceId = keyof typeof SOURCE_META`.

Mỗi fetcher spread meta của mình, ví dụ `lib/sources/usgs.ts`:

```ts
export const usgs: Source = { id: "usgs", ...SOURCE_META.usgs, async run({ db }) { … } };
```

## 2. Runner (`lib/sources/runner.ts`)

| Hàm | Hành vi |
|---|---|
| `getStatus(db, id)` | Đọc dòng `source_status` của nguồn |
| `missingEnv(source)` | Những gì nguồn còn thiếu: env trong `requiresEnv` chưa đặt, cộng thêm `aiStatus().reason` nếu `needsAi` mà AI chưa cấu hình (ví dụ `set AI_API_KEY (Gemini or Claude) in .env.local`) |
| `isDue(source, db, now)` | Dùng `source.isDue(now, status, db)` nếu có. Chưa có status → đến hạn ngay. Lần trước thành công → đến hạn sau `intervalMs`. Lần trước lỗi → sau `retryWait`: `max(60 000 ms, intervalMs / 4)` khi server có trả lời (lỗi HTTP, sai định dạng); khi không nhận được trả lời nào (`fetch failed`, timeout, `ECONN…`, `ENOTFOUND`: máy mất mạng hoặc vừa thức dậy) thì 1, 2, 4… phút theo số lần lỗi liên tiếp trong `fetch_log`, tối đa bằng mức trên. Trước 2026-11-30 một nguồn chạy hằng ngày lỗi lúc máy vừa thức phải chờ 6 giờ. Sau `HTTP 429` thì chờ đủ `intervalMs` (hỏi lại sớm chỉ kéo dài lệnh chặn: ForexFactory trả 429 suốt 1,5 giờ ngày 26/11/2026) |
| `runSource(source, db, log)` | Thiếu env thì trả `{ skipped: true }` và **không ghi status**. Nếu không thì chạy `source.run`, bắt mọi lỗi (cắt message còn 500 ký tự), upsert `source_status` (`last_ok` chỉ cập nhật khi thành công), chèn một dòng `fetch_log` và xóa log cũ hơn 7 ngày. Trả về `RunResult { id, ok, count, error?, durationMs, skipped? }` |

```
runSource
  ├─ missingEnv? ──yes──► return skipped
  ├─ t0 = now
  ├─ try count = await source.run(ctx)        → ok
  │  catch err                                 → ok = false, error = message[0..500]
  ├─ UPSERT source_status (last_ok = COALESCE(new, old))
  ├─ INSERT fetch_log
  └─ DELETE fetch_log WHERE at < now − 7 ngày
```

### 2.1 Máy ngủ, lần chạy treo, hai tiến trình cùng ghi (2026-11-30)

Worker chủ yếu chạy trên laptop. Trong tuần đến 30/11/2026, `fetch_log` cho thấy 517 quãng hoạt động, 484 quãng dưới một phút: máy ngủ và thức chớp nhoáng mỗi 5–30 phút. Request đang chạy lúc máy ngủ lại sẽ lỗi ở lần thức sau (`fetch failed`, timeout) dù nguồn không sao: 553 lần chạy thường "kéo dài" hơn 3 phút và 150 lần gọi model hơn 10 phút, trên tổng 2.750 lần lỗi.

- **`heartbeat()`**: worker gọi mỗi tick. Hai tick cách nhau từ 60 giây trở lên nghĩa là tiến trình vừa bị đóng băng; hàm trả về quãng đó và ghi nhớ thời điểm thức (`wokeAt()`).
- **Lần chạy bị giấc ngủ cắt ngang**: `runSource` gặp lỗi mà máy đã ngủ trong lúc chạy (tick đã thấy, hoặc chưa có tick nào từ lúc thức) thì trả `{ skipped: true, error: "interrupted by sleep (…)" }`, **không ghi** `source_status` hay `fetch_log`. Nguồn vẫn đến hạn và chạy lại ở tick sau; worker in `skip`.
- **Nguồn `slow`** (`SOURCE_META`: `brief`, `macronote`, `technote`, `themes`, mỗi lần một request model 1–5 phút): worker chỉ khởi động khi máy đã thức ít nhất 3 phút (`AWAKE_BEFORE_SLOW_MS`). Khởi động trong một lần thức dưới một phút thì chắc chắn bị cắt, mà vẫn tốn một lượt trong hạn mức 20 lượt/ngày.
- **Hạn chót mỗi lần chạy** (`withDeadline`, 30 phút): promise không bao giờ kết thúc từng giữ nguồn trong `running` đến khi khởi động lại worker (ví dụ `mospi` khi server đóng kết nối giữa chừng). Quá hạn thì ghi lỗi `no result after 30 minutes` và nhả chỗ.
- **Kết quả tốt mới hơn được giữ**: lần chạy lỗi mà `source_status.last_ok` đã mới hơn lúc nó bắt đầu (do `npm run fetch` ở terminal khác hoặc `scripts/apply-backfill.mjs`) thì chỉ ghi `fetch_log`. Ngày 30/11/2026 một lần chạy `brief` bắt đầu trước khi backfill, lỗi sau đó và để panel báo "Lỗi nguồn" cạnh bản tin của ngày.

### 2.2 Chạy được một phần (2026-12-01)

Nhiều nguồn gọi nhiều request và chỉ FAIL khi quá nửa số request lỗi (`fred`, `imf`, `oecd`, `bis`, `pkgtrends`). Trước 2026-12-01, phần lỗi chỉ nằm trong log: 7/26 lần chạy `fred` "ok" trong tuần đến 30/11 thiếu 5–8 series, và khi vang.today bị chặn `sjc` dùng PNJ, mất ba dòng giá mà vẫn báo ok.

- Nguồn gọi `note(msg)` cho phần thiếu hoặc phần lấy từ dự phòng. Runner gom các ghi chú (nối bằng `; `, tối đa 500 ký tự, `noteText`) và lần chạy tốt ghi chúng vào `source_status.error` với `ok = 1`, cùng vào `fetch_log.error`. Lần chạy tốt không có ghi chú thì `error = NULL`. `isDue` và `retryWait` chỉ đọc `error` khi `ok = 0`, nên ghi chú không đổi lịch chạy.
- Web (`getPanelStatus`) trả thêm `partial: { source, note }[]` cho các nguồn `ok = 1` có `error`. `PanelStatusLine` đổi chấm xanh thành chấm vàng (không có chữ, `aria-label` "Thiếu một phần") và đưa ghi chú vào tooltip.
- Đang dùng: `fred`, `imf`, `bis`, `pkgtrends` (`missing N of M: <mã>`), `oecd`, `bis` (thêm `nothing for <mã> <nước>`), `imfcpi` (`nothing for <nước>`), `sjc` (dự phòng PNJ, LLDD 02 §7.2), `calendar` (lịch khai tay sắp hết, LLDD 02 §5.2).

## 3. Scheduler (`worker/index.ts`)

- Khi khởi động, giành khóa `kv['worker:lock']` (`worker/lock.ts`, giá trị `{ pid, host }`). Nếu khóa còn heartbeat trong 60 giây gần nhất và tiến trình giữ khóa vẫn sống thì worker mới in `another worker is already running…` và thoát với mã 1. Khóa của worker đã chết (heartbeat cũ, hoặc cùng máy mà pid không còn) thì được giành lại ngay.
- Mỗi tick làm mới heartbeat của khóa; nếu khóa đã bị worker khác giành (ví dụ sau khi máy ngủ lâu) thì worker thoát.
- Khi khởi động, in danh sách nguồn bị bỏ qua vì thiếu env.
- **Tự báo phiên bản** (từ 2026-11-11). Worker chỉ nạp code và danh sách nguồn một lần lúc khởi động, nên worker khởi động trước một thay đổi vẫn chạy code cũ: nguồn mới không bao giờ được lên lịch, bản sửa không có hiệu lực. Ngày 2026-11-10 worker chạy từ 08:54, sau đó có 3 commit, nên `technote` chưa chạy lần nào và `vnstocks`, `vnflows` báo "Dữ liệu cũ". Để thấy được chuyện này:
  - Lúc khởi động, `importGraph` (`worker/code-watch.ts`) đi theo các import lúc chạy (bỏ `import type`, bỏ package) từ `worker/index.ts` để lấy danh sách file code của worker (102 file ngày 2026-11-11; không gồm file chỉ của web như `lib/queries.ts`). Worker ghi `kv['worker:info']` = `{ pid, startedAt, sources, files, changed, changedAt }`, với `startedAt` là giờ tiến trình bắt đầu (`performance.timeOrigin`).
  - Mỗi tick, `changedSince` so mtime của các file đó với `startedAt`. File sửa (hoặc xoá) sau lúc khởi động vào `changed`; worker ghi lại `worker:info` khi danh sách đổi và in `code changed since start (…); restart the worker to load it`.
  - Web (`getWorkerHealth` → `workerHealth` trong `lib/worker-info.ts`) đọc khóa và `worker:info`. Khóa không có heartbeat trong 2 phút → `down`. `worker:info` thiếu hoặc khác pid với khóa → `outdated` (worker khởi động trước khi có phần tự báo, hoặc báo cáo của worker trước). Có id trong `SOURCE_META` mà worker không có, hoặc `changed` khác rỗng → `outdated`. `WorkerNotice` hiện dải cảnh báo dưới TopBar ở mọi trang, nêu nguồn chưa biết và file đã sửa.
  - Không so git hash: với `dev:all` worker tự khởi động lại mỗi lần lưu file, nên sau mỗi commit hash sẽ lệch dù code đã nạp mới; còn sửa chưa commit thì hash không bắt được. Mtime bắt được cả hai mà không báo nhầm khi commit.
- Gọi `tick()` ngay, sau đó lặp lại mỗi **`TICK_MS = 20 000`**.
- `tick()` duyệt từng nguồn, bỏ qua nếu nguồn đang chạy (`running: Set`), thiếu env, hoặc chưa đến hạn. Ngược lại thì gọi `runSource` **không chờ**: các nguồn chạy song song, mỗi nguồn tối đa 1 lần chạy cùng lúc.
- Log có dạng `HH:MM:SS ok <id> (<n> rows, <ms>ms)` hoặc `HH:MM:SS FAIL <id>: <error>`.
- Thời điểm đến hạn tính theo DB (`last_run`), nên restart worker không làm mọi nguồn chạy lại cùng lúc.
- Lỗi không làm chết worker: lỗi khi xét đến hạn (`isDue` riêng của nguồn) chỉ bỏ qua nguồn đó ở tick này; lỗi khi ghi `source_status`/`fetch_log` (ví dụ `SQLITE_BUSY` quá 5 giây) được bắt ở `.catch` của lần chạy; unhandled rejection còn sót được ghi log thay vì thoát tiến trình.
- SIGINT/SIGTERM: dừng lịch, nhả khóa, đóng DB rồi thoát. Lần chạy đang dở bị bỏ; `last_run` của nó chưa đổi nên sẽ chạy lại ở lần khởi động sau.
- Daily Brief (`lib/ai/brief.ts`) dùng `isDue(now, status, db)` riêng:
  - Nếu lần chạy gần nhất lỗi và chưa quá 30 phút → chưa đến hạn (tránh gọi lại liên tục).
  - Đến hạn khi **một trong hai**: (a) bảng `briefs` chưa có bản cho ngày hôm nay (theo giờ Asia/Ho_Chi_Minh) và giờ hiện tại ≥ 06:00; (b) cờ `kv['brief:force']` (do nút "Viết lại" trên web đặt) mới hơn bản brief gần nhất **và** bản đó đã cũ ít nhất 10 phút (bấm nhiều lần cũng chỉ ra tối đa một brief mỗi 10 phút).
  - Thêm điều kiện: có ít nhất 15 bài trong 24 giờ qua.

## 4. CLI chạy tay (`scripts/fetch.ts`)

```bash
npm run fetch -- usgs            # chạy một nguồn
npm run fetch -- usgs fred rss   # chạy nhiều nguồn
npm run fetch -- all             # chạy tất cả, lần lượt từng nguồn
npm run fetch                    # in hướng dẫn và danh sách nguồn
```

- Id không tồn tại thì báo lỗi và exit 1.
- Mỗi nguồn in ra `ok`, `skip` hoặc `FAIL`. Exit code là 1 nếu có ít nhất một nguồn FAIL.
- CLI đi qua `runSource`, nên vẫn cập nhật `source_status` và `fetch_log` như worker.
- Script npm khai báo trong `package.json`: `worker` = `node --env-file-if-exists=.env.local --import tsx worker/index.ts`, `fetch` = `node --env-file-if-exists=.env.local --import tsx scripts/fetch.ts`. Cả hai **nạp `.env.local`** (thiếu file chỉ in cảnh báo). Ngoài ra có `typecheck` (`tsc --noEmit`), `worker:watch` (`tsx watch --clear-screen=false --include "./messages/*.json" --env-file-if-exists=.env.local worker/index.ts`: khởi động lại worker mỗi khi một file nó import đổi; tsx gửi SIGTERM nên worker nhả khóa trước khi tiến trình mới giành lại) và `dev:all` (`worker:watch` + `npm run dev`). `dev` và `start` chạy Next với `-H 127.0.0.1`, chỉ nghe trên loopback. `--include` là vì `tsx watch` không theo dõi file JSON được import: sửa `messages/*.json` (worker dùng cho tin nhắn Telegram) thì worker không khởi động lại và web báo "worker chạy code cũ" cho tới lần sửa file `.ts` kế tiếp.

## 5. HTTP helpers (`lib/sources/http.ts`)

| Hàm | Mô tả |
|---|---|
| `fetchText(url, opts)` | Trả về text |
| `fetchBuffer(url, opts)` | Trả về `Buffer` (dùng cho file xls/xlsx) |
| `fetchJson(url, schema, opts)` | Thêm `Accept: application/json` và parse bằng zod `safeParse`. Sai định dạng thì ném lỗi `Unexpected response shape from <host>: <path>: <message>` (tối đa 3 issue) |
| `parseCsv(text)` | Parser CSV gần chuẩn RFC 4180: hỗ trợ trường có ngoặc kép, `""` escape, CRLF; bỏ dòng rỗng |

`FetchOpts`: `timeoutMs` (mặc định **20 000**), `headers`, `method`, `body`, `browserUA`.

`errorText(err)` trả thông điệp lỗi kèm nguyên nhân trong `err.cause`: `fetch` của Node báo mọi lỗi mạng là `fetch failed` và giấu lý do (`ENOTFOUND`, `ECONNRESET`, hết giờ kết nối…) ở đó. Runner dùng hàm này khi ghi `source_status.error`.

**Chính sách request:**
- User-Agent mặc định nhận diện ứng dụng (`… WhatHappendDashboard/0.1`). `browserUA: true` thì dùng UA Chrome cho các host chặn bot. Có host làm ngược lại: The Guardian trả 403 cho mọi UA bắt đầu bằng `Mozilla/5.0` từ 23/11/2026 nhưng nhận UA trơn, nên feed đó khai `plainUA: true` (`config/feeds.ts`) và `rss` gửi `WhatHappendDashboard/0.1`.
- Tối đa **2 lần thử**:
  - HTTP 5xx hoặc 429: chờ 1,5 giây × số lần đã thử rồi thử lại.
  - HTTP 4xx khác: ném lỗi ngay, không retry.
  - Lỗi mạng hoặc timeout: thử lại ngay một lần. Vẫn lỗi thì ném `<errorText> (<host>)`, ví dụ `fetch failed: read ECONNRESET (gamma-api.polymarket.com)`. Chỉ ghi host, không ghi đường dẫn, vì có URL chứa key.

## 6. Store helpers (`lib/sources/store.ts`)

| Helper | Tóm tắt (chi tiết ở [01](01-database-schema.md#5-cách-ghi-store-helpers)) |
|---|---|
| `upsertSeries(db, seriesId, source, points: Point[])` | Upsert `observations`, cập nhật `series.updated_at`, bỏ điểm không hữu hạn |
| `upsertQuotes(db, quotes: QuoteRow[])` | Upsert `quotes` |
| `replaceItems(db, kind, items: ItemRow[])` | Thay toàn bộ snapshot của `kind`; `data` được `JSON.stringify` |
| `replaceEvents(db, source, events: EventRow[])` | Thay events của `source`, giữ lại `title_vi`. Bản dịch chỉ giữ khi tiêu đề không đổi, như `replaceItems` (USGS sửa độ lớn và khoảng cách sau ước tính đầu). |
| `nonEmpty(list, what)` | Trả `list`, hoặc ném `<what>: empty list; kept the previous one` khi rỗng. Dùng trước `replaceItems`/`replaceEvents` ở nguồn bình thường luôn có mục (`hackernews`, `who`, `launches`, `wikipedia`, `kalshi`, `polymarket`, `usgs`, `eonet`, `gdacs`): danh sách rỗng từ các nguồn đó là feed hỏng, và thay vào sẽ làm trống panel mà không báo (2026-12-01). |
| `hashId(input)` | sha1 → 16 ký tự hex |
| `dayTs(date)` | 00:00 UTC của ngày tương ứng |

## 7. Cách thêm một nguồn mới

1. Thêm khóa vào `SOURCE_META` trong `config/sources.ts` với `intervalMs`, và `requiresEnv` / `needsAi` nếu cần.
2. Tạo `lib/sources/<id>.ts`:
   - khai báo zod schema cho phản hồi;
   - viết `run({ db, log })` gọi `fetchJson`/`fetchText`;
   - map sang `Point` / `QuoteRow` / `ItemRow` / `EventRow`;
   - gọi store helper và trả về số bản ghi.
3. Thêm 1 dòng vào mảng `sources` trong `lib/sources/index.ts`.
4. Nếu cần key thì thêm biến vào `.env.example`.
5. Chạy `npm run fetch -- <id>` và kiểm tra dòng `ok`, sau đó kiểm tra dữ liệu trong DB.
6. Gắn nguồn vào panel tương ứng qua prop `sources={["<id>"]}` để có trạng thái stale.

## 8. Chu kỳ cập nhật (theo `SOURCE_META` hiện tại)

| Nhóm | Nguồn → chu kỳ |
|---|---|
| Thị trường | `yahoo` 3 phút |
| Vĩ mô | `fred`, `cnbc` 6 giờ · `bis` 12 giờ · `imf`, `imfcpi`, `ibge`, `mospi`, `oecd`, `worldbank`, `gpr`, `gscpi` 24 giờ |
| Tin tức và AI | `rss` 10 phút · `gdelt` 15 phút · `translate` 5 phút* · `insights` 30 phút* · `brief` 24 giờ* (lúc 06:00) · `themes` 24 giờ* (sau 06:00, viết lại khi trạng thái một chủ đề đổi) · `macronote`, `technote` 1 tuần* (thứ Hai) · `changes` 15 phút (chỉ đọc DB) |
| Cảnh báo | `telegram` 5 phút (cần `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`; xem §9) |
| Bản đồ | `usgs` 10 phút · `gdacs` 30 phút · `eonet` 1 giờ |
| Trending / lịch / dự đoán | `hackernews` 20 phút · `polymarket`, `kalshi` 15 phút · `wikipedia`, `calendar`, `launches` 3 giờ |
| Môi trường và sức khỏe | `airquality` 1 giờ · `who` 6 giờ · `co2`, `gistemp` 24 giờ |
| Việt Nam | `vnindex` 3 phút · `vnvalue` 6 giờ · `sjc` 30 phút · `vcb` 1 giờ · `sbv` 12 giờ · `nso` 6 giờ* (10 phút khi còn báo cáo cũ chưa đọc) |
| Công nghệ | `cloudstatus` 10 phút · `huggingface` 3 giờ · `openrouter`, `kev` 6 giờ |

\* `needsAi`: cần AI provider đã cấu hình (`AI_API_KEY`, Gemini hoặc Claude). Lúc khởi động, worker in `AI: <provider> (brief …, fast …)` hoặc `AI: off`, rồi in một dòng `skip <id>: <lý do>` cho mỗi nguồn còn thiếu cấu hình. Cả 43 nguồn đã được cài đặt.

## 9. Cảnh báo Telegram (`lib/data/alerts.ts`, `lib/sources/telegram.ts`)

Nguồn `telegram` (BR-26) chạy mỗi 5 phút, chỉ khi có `TELEGRAM_BOT_TOKEN` và `TELEGRAM_CHAT_ID` (`requiresEnv`). Nó đọc DB, quyết định gửi gì, gửi qua `sendMessage` của Bot API (HTML, tắt xem trước link), rồi mới lưu trạng thái vào `kv['alerts:state']` (JSON `AlertState`). Một tin gửi lỗi thì ném lỗi trước khi lưu, nên lần sau gửi lại. Token nằm trong URL của Bot API nên `sendTelegram` không dùng `fetchJson` (lỗi của nó in cả URL) và che token trong mọi thông báo lỗi.

Hai loại cảnh báo:

| Loại | Lấy từ | Gửi khi |
|---|---|---|
| Sự kiện | Bảng `changes` (LLDD 01 §3.13), các dòng có `id` lớn hơn `cursor` và ghi trong 12 giờ qua | `regime` (mọi lần đổi); `release` có dự báo và `surprise ≠ 0` |
| Điều kiện | Tính lại mỗi lần chạy từ dữ liệu đang có | Điều kiện chuyển sang "bật" mà chưa có trong `active` |

Mỗi điều kiện trả về một trong ba trạng thái: bật (qua mức "bật"), tắt (lùi qua mức "tắt") hoặc giữ nguyên (ở giữa hai mức). `stepConditions` gửi khi bật lần đầu, xoá khỏi `active` khi tắt, và quên một khoá không được đánh giá lại trong 3 ngày. Dữ liệu cũ thì không trả gì, điều kiện giữ nguyên trạng thái.

| Điều kiện | Khoá | Bật / tắt (mặc định trong `config/alerts.ts`) | Không đánh giá khi |
|---|---|---|---|
| Vietcombank gần trần | `vcb:ceiling` | cách trần (tỷ giá trung tâm × 1,05) < 2% / ≥ 2,5% | Giá Vietcombank cũ hơn 3 ngày, hoặc tỷ giá trung tâm cũ hơn 7 ngày (từ 2026-12-01) |
| Chênh lệch SJC | `sjc:up`, `sjc:down` | đổi trong 24 giờ ≥ 3 / < 1,5 triệu ₫/lượng, so `calc:SJC_PREMIUM` (chênh lệch tính lúc đọc giá SJC, với giá vàng thế giới cùng lúc, LLDD 02 §7.2) với điểm gần nhất cách đó 24 giờ (± 3 giờ). Trước 2026-12-01 so ngày Hà Nội với giá đóng cửa New York: hôm qua dùng giá thế giới còn chạy tới 05:00 sáng nay, sáng nay dùng lại chính giá đó, nên biến động giữa nửa đêm và trưa Hà Nội bị bỏ sót hoặc báo ngược | Điểm mới nhất cũ hơn 2 giờ, hoặc không có điểm nào quanh 24 giờ trước |
| Polymarket | `pm:<id sự kiện>` | một kết quả đổi ≥ 15 / mọi kết quả < 10 điểm trong 24 giờ; chỉ `polymarket` (bỏ `polymarket_crypto`) | Danh sách lấy cách đây hơn 2 giờ |
| Sự cố đám mây | `status:<dịch vụ>:<hash tiêu đề + giờ bắt đầu>` (đến 2026-11-30 là tiêu đề + vùng: nhà cung cấp thêm bớt vùng khi sự cố lan ra, mỗi lần đổi là gửi lại) | sự cố đang mở có mức ≥ `statusMinImpact` (hoặc không rõ mức, như Azure) / sự cố không còn trong danh sách | Trang trạng thái không đọc được (`level = null`) hoặc lấy cách đây hơn 2 giờ |

Lần chạy đầu (chưa có trạng thái) gửi một tin "Đã bật cảnh báo" kèm quy tắc và các điều kiện đang bật, đặt `cursor` bằng `MAX(changes.id)` để không gửi lại nhật ký cũ. Nhiều cảnh báo trong một lần chạy gộp thành một tin, tách tin khi dài quá 3.800 ký tự. Muốn gửi lại tin "Đã bật" thì xoá khoá `alerts:state` trong `kv`.
