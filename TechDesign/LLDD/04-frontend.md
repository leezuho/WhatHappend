# LLDD 04 — Frontend

> Phiên bản 0.5 · Ngày 2026-11-09 · Trạng thái: Đã triển khai (M1–M7), M8 Phase 1
> Liên quan: [HLDD](../HLDD/HLDD.md) · [01 Database schema](01-database-schema.md) · [06 Risk Regime](06-risk-regime.md) · [BRD 02](../../BRD/02-business-requirements.md)
> Mã nguồn: `proxy.ts`, `app/[lang]/{layout,page}.tsx`, `app/[lang]/{crypto,macro,vietnam,tech}/page.tsx`, `app/api/{brief,series/[key],watchlist}/route.ts`, `app/globals.css`, `components/{TopBar.tsx,ui,panels,charts}`, `lib/{queries,queries-macro,queries-vietnam,queries-tech,i18n,format,use-theme}.ts`, `lib/data/{series,macro,tech,themes,changes}.ts`, `config/themes.ts`, `messages/{vi,en}.json`, `scripts/copy-maplibre-worker.mjs`

## 1. Routing

| Đường dẫn | Xử lý |
|---|---|
| `/` hoặc bất kỳ path nào chưa có locale | `proxy.ts` chọn locale theo thứ tự: cookie `lang` → `Accept-Language` bắt đầu bằng `en` → mặc định `vi`. Sau đó redirect sang `/<locale><path>` |
| `/vi`, `/en` | `app/[lang]/layout.tsx` (root layout) + `app/[lang]/page.tsx` (dashboard) |
| `/vi/crypto`, `/en/crypto` | `app/[lang]/crypto/page.tsx` (trang crypto, xem §3a) |
| `/vi/macro`, `/en/macro` | `app/[lang]/macro/page.tsx` (trang Vĩ mô thế giới, xem §3b) |
| `/vi/vietnam`, `/en/vietnam` | `app/[lang]/vietnam/page.tsx` (trang Việt Nam, xem §3c) |
| `/vi/tech`, `/en/tech` | `app/[lang]/tech/page.tsx` (trang Công nghệ, xem §3d) |
| Locale lạ | `hasLocale()` sai → `notFound()` |

- `proxy.ts` matcher bỏ qua `_next`, `api` và các file có phần mở rộng.
- `generateStaticParams` trả về `vi` và `en`, nên khung trang được prerender cho cả hai.
- `generateMetadata` lấy `title` và `description` từ từ điển.

## 2. Root layout

- `<html lang={lang} suppressHydrationWarning>`.
- Script inline trong `<head>` gán `document.documentElement.dataset.theme` **trước khi vẽ trang**: lấy giá trị đã lưu trong `localStorage.theme`, nếu không có thì theo `prefers-color-scheme`.
- `app/globals.css` được import tại đây.

## 3. Bố cục trang

Lưới `grid-cols-1` → `md:grid-cols-2` → `xl:grid-cols-12`, `max-w-[1600px]`, `gap-4`.

```
TopBar: MarketClocks · RegimeBadge · LangSwitch · ThemeToggle      (sticky)
        Ticker (dải giá chạy ngang)
Hàng 0  Có gì mới từ lần trước [xl:12]: dải danh sách (1/2/3 cột)
        Chủ đề chi phối [xl:12]: 4 thẻ (2 cột ở md, 4 cột ở xl)
Hàng 1  Tin tức hôm nay [xl:8]: tab Tin nổi bật │ Tất cả tin │ Lịch sắp tới [xl:4] (bắt đầu bằng "Hôm nay")
Hàng 2  Vital Signs [xl:12]: 12 tile, chỉ số đang nổi bật có chip lý do + 1 dòng AI
        (+ hàng "Nổi bật ngoài 12 chỉ số trên", + hàng "Bạn đã ghim" nếu có watchlist)
        Thị trường thế giới [xl:12]
        Hàng hoá [xl:7]                  │ Các lớp tài sản năm nay [xl:5]
Hàng 3c Vị thế trên thị trường tương lai [xl:12]: hàng hoá │ tài chính (hai bảng cạnh nhau từ lg)
Hàng 4  Yield curve [xl:6]               │ Lạm phát vs lãi suất [xl:6]      (lưới 2×2)
        Căng thẳng thị trường [xl:6]     │ Nhịp đập kinh tế Mỹ [xl:6]
Hàng 6  Bản đồ [xl:12]: bản đồ + cột "Cảnh báo & động đất lớn"
Hàng 6b Eo biển và kênh đào [xl:6]          │ Rủi ro địa chính trị theo nước [xl:6]   (lưới 2×2)
        Trừng phạt và thương mại của Mỹ [xl:6] │ Prediction [xl:6]
Hàng 7  Trending [xl:6] │ Hành tinh & sức khỏe [xl:6]
Hàng 8  Góc Việt Nam [xl:12]
```

Thứ tự từ 2026-11-12 (TODO P3): màn hình đầu là phần đọc buổi sáng (đổi gì, chủ đề, bản tin, hôm nay có gì) thay cho quả địa cầu; bản đồ và lớp địa chính trị xuống sau tin tức. Trước đó: Hàng 1 bản đồ, Hàng 2 Brief [xl:5] │ Điểm đáng chú ý [xl:7], lịch cạnh tin tức.

Bỏ trùng lặp từ 2026-11-13 (người dùng thấy trang "hơi trùng lặp thông tin"; Brent hiện 7 lần, 4/8 thẻ "Điểm đáng chú ý" trùng ô Vital Signs ngay dưới, "Có gì mới" lặp chính các tín hiệu đó). Mỗi thông tin một chỗ chính:
- "Điểm đáng chú ý" gộp vào Vital Signs: tile nổi bật mang chip lý do và dòng AI, chỉ số nổi bật ngoài 12 tile thành hàng riêng. Không còn panel riêng.
- "Có gì mới" bỏ tín hiệu ngưỡng và biến động của các chỉ số đang nổi bật (đã hiện ở Vital Signs), thay bằng một liên kết "N chỉ số đang nổi bật nằm ở Chỉ số sống còn ↓".
- Chủ đề chi phối: ghi chú AI không nhắc lại số đã in trên thẻ (LLDD 05 §3d); USD/VND và khoảng cách tới trần chỉ còn ở thẻ "Vốn ngoại và tỷ giá", thẻ Fed đổi sang liên ngân hàng qua đêm và lợi suất trái phiếu 10 năm.
- Bản tin: "Cần theo dõi" không liệt kê lại lịch công bố số liệu đặt ngay bên cạnh (LLDD 05 §3).
- Góc Việt Nam: bỏ tile VN-Index và USD/VND (đã có ở Vital Signs), thay bằng bảng bốn chỉ số sàn và khối ngoại phiên gần nhất.
- Bản tin và Tin thế giới gộp thành một panel "Tin tức hôm nay" ở Hàng 1. Trước đó là hai panel (Hàng 1 và Hàng 5) và các chuyện của bản tin (Nvidia, Iran) lại hiện trong danh sách tin bên dưới. Prediction rời Hàng 5 xuống lớp địa chính trị (Hàng 6b thành lưới 2×2).
- Từ 2026-11-16 hai tab là Tin nổi bật (mặc định) và Tất cả tin, chia theo nội dung. Bản 2026-11-13 chia theo cách làm ra (Bản tin AI │ Tin mới nhất): tab đầu chỉ có bản tin 06:00 nên chiều tối đã cũ, và khi job `brief` lỗi (`fetch failed` từ 12/11 đến 16/11) tab đầu của trang Tổng quan là bản tin 4 ngày trước, trong khi RSS vẫn chạy.

Giữ có chủ ý: Ticker (dính trên đầu mọi trang, BR-01); tile tóm tắt so với panel chi tiết (VIX ở Vital Signs và Căng thẳng thị trường 12 tháng, 2s10s và Yield curve, Brent và bảng Hàng hoá, Các lớp tài sản năm nay so sánh chéo các cột "Từ đầu năm"); kèo của chủ đề so với panel Prediction (chủ đề chỉ lấy 2 kèo liên quan).

| Panel | Component (thân) | Nguồn (`sources`) dùng để tính trạng thái |
|---|---|---|
| Có gì mới từ lần trước | `WhatsNewBody` (`WhatsNew.tsx`, server: viết câu) → `WhatsNewList` (`components/ui/WhatsNewList.tsx`, client: lọc theo lần xem trước) | `changes` |
| Chủ đề chi phối | `ThemesBody` (`ThemePanels.tsx`), mỗi chủ đề một thẻ (`ThemeCard`) | `themes`, `yahoo`, `fred`, `rss` |
| Tin tức hôm nay | `NewsTabs` (`ContentPanels.tsx`): `Tabs fill` với tab Tin nổi bật (`SummaryBody` + `BriefRefresh`; chọn chuyện bằng `topStories`, `lib/data/news.ts`) và tab Tất cả tin (`NewsBody` → `NewsList`, client, lọc region/topic, cuộn trong 560px) | `brief`, `rss`, `translate` |
| Bản đồ | `MapBody` (`components/panels/MapBody.tsx`, tách khỏi `ContentPanels.tsx` để trang Việt Nam, vốn dùng các khối vàng/tỷ giá ở file đó, không tải thư viện bản đồ 1,1 MB) → `MapView` (client) | `usgs`, `gdacs`, `eonet`, `gdelt` |
| Eo biển và kênh đào | `ChokepointsBody` (`GeoPanels.tsx`): bảng 7 eo biển (`chokepointRows`, `lib/data/geopolitics.ts`) | `portwatch` |
| Rủi ro địa chính trị theo nước | `GprCountriesBody` (`GeoPanels.tsx`): heatmap 16 nước × 24 tháng (`gprHeatmap`) | `gprc` |
| Trừng phạt và thương mại của Mỹ | `UsPolicyBody` (`GeoPanels.tsx`): tab Tất cả / Trừng phạt / Thương mại và xuất khẩu | `uspolicy` |
| Vital Signs (gồm điểm đáng chú ý) | `VitalSigns` (`MarketPanels.tsx`): 12 tile `VITAL_SIGNS`, rồi chỉ số `findNotables` chọn mà không thuộc 12 tile ("Nổi bật ngoài 12 chỉ số trên"), rồi watchlist. Tile đang nổi bật có thêm phần cuối `StandsOut` (qua `footer` của `KpiTile`): chip lý do và **một dòng** "đổi gì, vì sao quan trọng" (`InsightNote.line`: `enLine`/`viLine` của ghi chú AI, ghi chú cũ thì câu đầu, `noteLine`). Chip mức lưu ý/nguy hiểm chỉ hiện khi vừa vượt, vì nhãn "Lưu ý"/"Nguy hiểm" ở góc tile đã nói mức đang ở. Bấm tile mở `TileDetail` có ghi chú đầy đủ và các bài báo nguồn. Panel có `id="vitals"` để "Có gì mới" trỏ tới | `yahoo`, `fred`, `vnindex`, `insights` |
| Thị trường thế giới | `WorldMarkets` (`MarketPanels.tsx`): bảng 20 chỉ số chứng khoán chính chia 3 khu vực (`config/markets.ts`) | `yahoo`, `vnindex` |
| Hàng hoá | `Commodities` (`MarketPanels.tsx`): 11 hợp đồng tương lai kỳ gần (`COMMODITIES` trong `config/markets.ts`) chia năng lượng / kim loại / lương thực, cùng bảng `MarketTable` với Thị trường thế giới | `yahoo` |
| Các lớp tài sản năm nay | `AssetClasses`: hai tab. "Tiền gốc": `BarList` lợi nhuận từ đầu năm của 10 lớp tài sản (`ASSET_CLASSES`), mỗi tài sản tính bằng đồng tiền của nó, tốt nhất trước. "Quy ra VND" (2026-12-01, `assetClassRowsVnd` trong `lib/data/markets.ts`): tài sản tính bằng USD nhân thêm thay đổi từ đầu năm của USD/VND (`inDong`), VN-Index giữ nguyên (`vnd`), chỉ số DXY thay bằng chính USD/VND (`inVnd`), cộng một dòng tiền gửi 12 tháng mở ngày 1/1 theo lãi niêm yết của Vietcombank (`savingsYtd`: lãi đang áp dụng ngày 1/1 nếu đã lưu, không thì lãi lưu sớm nhất; lãi đơn theo ngày), rồi một câu liệt kê tài sản thắng tiền gửi | `yahoo`, `vnindex`, `vcb` |
| Vị thế trên thị trường tương lai | `CotBody` (`CotPanel.tsx`): vị thế ròng của giới đầu cơ ở 11 thị trường (`COT_MARKETS` trong `config/cot.ts`), xếp hạng so với 3 năm | `cot` |
| Yield curve | `YieldCurvePanel`: đường cong hôm nay / 1 tháng / 1 năm trước; dưới là lịch sử 2 năm của 2s10s và 10Y−3M (`getSpreadHistory`) | `fred` |
| Lạm phát vs lãi suất | `InflationRatesPanel` | `imf`, `bis`, `sbv` |
| Căng thẳng thị trường | `StressPanel` (small multiples VIX, HY OAS, STLFSI, GPR MA7) | `yahoo`, `fred`, `gpr` |
| Nhịp đập kinh tế Mỹ | `EconomyPulse` (8 KPI tile: Claims, Sahm, GDPNow, CPI y/y, Fed funds, 5y5y, Fed BS, GSCPI) | `fred`, `gscpi` |
| Lịch | `CalendarBody` (`WorldPanels.tsx`). Số liệu Mỹ đã công bố có dòng "Thực tế" (`CalendarEntry.result`): số tô `up` khi tốt hơn dự báo cho nền kinh tế, `down` khi xấu hơn (theo `polarity` trong `config/calendar.ts`), kèm độ lệch so với dự báo; mục có kết quả còn hiện 18 giờ sau giờ công bố, mục khác 3 giờ | `calendar`, `releases`, `launches` |
| Trending | `TrendingBody` (tab Wikipedia EN / HN / Wikipedia VI) | `wikipedia`, `hackernews` |
| Prediction | `PredictionBody`: bậc thang lãi suất Fed của Kalshi, rồi các sự kiện Polymarket qua `informativeEvents` (`lib/data/prediction.ts`): ẩn kết quả từ 97% trở lên hoặc từ 3% trở xuống (so trên số đã làm tròn như khi in, để không còn kèo ghi "3%"), bỏ sự kiện không còn kết quả nào, xếp theo mức đổi 24 giờ lớn nhất của các kết quả còn lại (bằng nhau thì theo khối lượng); một dòng ghi chú nói rõ quy tắc | `polymarket`, `kalshi` |
| Hành tinh & sức khỏe | `EnvBody` | `co2`, `gistemp`, `airquality`, `who` |
| Việt Nam | `VietnamBody` | `vnindex`, `sjc`, `vcb` |

Ghi chú hành vi từng panel:
- **Hàng 0, Có gì mới từ lần trước** (từ 2026-11-11, TODO P1, phục vụ KPI-1 nắm tình hình dưới 2 phút): những gì đổi kể từ lần người đọc xem trước. Worker ghi nhật ký (`changes`, LLDD 01 §3.13): mỗi 15 phút nguồn `changes` đọc trạng thái hiện tại (`observe`, `lib/data/changes.ts`), so với trạng thái lần trước lưu ở `kv['changes:state']` (`diffState`) và ghi cái mới kèm giờ nhận ra. Chỉ ghi cái mới xuất hiện, không ghi cái mất đi:
  - trạng thái rủi ro đổi (badge, LLDD 06), trạng thái một chủ đề chi phối đổi; đổi từ hoặc sang "chưa đủ dữ liệu" không tính;
  - chỉ số trong `SERIES` vừa vượt mức lưu ý, hoặc từ lưu ý lên nguy hiểm (`alertOf` trên giá trị tile);
  - biến động bất thường mà "Điểm đáng chú ý" thấy (`findNotables`: lý do `move` trong phiên, `week` trong 7 ngày, từ 2 lần mức thường gặp);
  - số liệu lịch vừa có thực tế (`items.calendar` trong 2 ngày qua), kèm dự báo và tốt hay xấu hơn cho nền kinh tế;
  - lỗ hổng KEV mới (14 ngày) của các hãng trong `KEV_WATCH` (`config/tech.ts`: hãng đứng sau cổ phiếu, đám mây, dịch vụ AI và công cụ mà dashboard theo dõi).

  Web bỏ các mục ngưỡng và biến động của chỉ số đang nổi bật (`withoutShown`, từ 2026-11-13), vì tile của chỉ số đó trong Vital Signs đã có cùng lý do và dòng AI; mục của chỉ số đã hết nổi bật vẫn giữ. Dưới danh sách là liên kết "N chỉ số đang nổi bật nằm ở Chỉ số sống còn ↓" (`#vitals`), hiện cả khi không có gì mới.

  Lần chạy đầu tiên chỉ lưu trạng thái, để DB mới không ghi mọi thứ đang có thành "mới". Cùng một thứ ghi lại trong cửa sổ lặp của loại đó thì bỏ (giá trị lơ lửng quanh ngưỡng sẽ ghi mỗi lượt). Web đọc nhật ký 14 ngày (`getChanges`), viết thành câu theo ngôn ngữ (`describeChange`; mục trỏ tới chủ đề hay chỉ số đã bỏ khỏi config thì ẩn), xếp loại quan trọng trước (`orderChanges`: trạng thái rủi ro, chủ đề, ngưỡng nguy hiểm, ngưỡng lưu ý, số liệu công bố, biến động, lỗ hổng), trong mỗi loại mới nhất trước. Client (`WhatsNewList`) giữ mục có `at` sau mốc "lần trước", hiện 6 mục đầu và nút "+N mục", chấm màu theo tác động (xanh/đỏ theo tốt hay xấu, cam nóng lên, lam hạ nhiệt, vàng/đỏ thẫm cho mức lưu ý/nguy hiểm). Nút "Đã xem" dời mốc tới hiện tại. Không có gì mới thì một dòng "Không có gì mới kể từ …".

  Mốc "lần trước" nằm ở `localStorage['wh:visit']` (`{ prev, last }`, tiện ích riêng của người xem, không cần lưu bền): một lần xem kết thúc sau 30 phút vắng mặt, nên tải lại trang và `AutoRefresh` giữ nguyên mốc; tab để mở qua đêm thì khi được nhìn lại (`visibilitychange`) mốc tự dời tới lúc tab bị ẩn. Lần đầu (chưa có gì trong `localStorage`, hoặc bị chặn) hiện 24 giờ qua. Đọc qua `useSyncExternalStore`, snapshot phía server là `null` nên khung tĩnh chỉ giữ chỗ.
- **Hàng 0, Chủ đề chi phối** (từ 2026-11-11, TODO P1): vài câu chuyện đang dẫn dắt thị trường, khai báo tay trong `config/themes.ts` (`THEMES`: Năng lượng vùng Vịnh, Lạm phát Mỹ và Fed, Chu kỳ AI và bán dẫn, Vốn ngoại và tỷ giá) và giữ đúng thứ tự khai báo để người đọc biết thẻ nào ở đâu. Số liệu tính ở `lib/data/themes.ts` (`themeStates`, không import Next, worker dùng chung cho ghi chú AI và nhận định vĩ mô tuần); web đọc qua `getThemes()`. Mỗi thẻ có:
  - **Trạng thái** Nóng lên / Hạ nhiệt / Đi ngang / Chưa đủ dữ liệu, kèm điểm. Mỗi chỉ số (`gauges`) lấy biến động khoảng một tháng: series ngày so với điểm cuối cùng cách ít nhất 30 ngày (giá live mới hơn giá đóng cửa được tính là điểm hôm nay), series tuần 4 kỳ, tháng và quý 1 kỳ; chia cho độ lệch chuẩn của các biến động cùng độ dài trong khoảng 2 năm, nhân `sign` của chỉ số (+1: tăng là nóng lên), kẹp ±3. Dòng tiền (`sumSessions`, khối ngoại ròng 20 phiên) dùng z của tổng trượt so với lịch sử các tổng đó. Chỉ số có dưới 12 biến động trước đó hoặc số liệu ngày trễ quá 10 ngày vẫn hiện nhưng không tính. Điểm của chủ đề là trung bình các chỉ số được tính (cần ít nhất 2); từ +0,5 là nóng lên, từ −0,5 trở xuống là hạ nhiệt. Có vùng đệm (2026-12-01, `statusOf`, `HEAT_OFF`): chủ đề đang nóng lên (hạ nhiệt) chỉ thôi khi điểm về trong ±0,35; trạng thái trước là trạng thái worker lưu ở lần chạy `changes` gần nhất (`kv['changes:state']`, `lastStatuses`), nên web và worker cùng thấy một trạng thái. Không có vùng đệm, ngày 18/11 năng lượng đổi hạ nhiệt → đi ngang ở −0,4998 rồi về lại hạ nhiệt ở −0,5033 trong 75 phút. Tooltip của chip nói "nóng lên" nghĩa là gì với chủ đề đó (`heat`).
  - **Ghi chú AI** 2–3 câu (`kv['themes:notes']`, LLDD 05 §3d), kể câu chuyện nối các chỉ số mà không nhắc lại số đã in bên dưới; chưa có thì bỏ trống, chân panel hướng dẫn đặt `AI_API_KEY`.
  - **Các chỉ số:** tên ngắn (`label`), giá trị, thay đổi 1 tháng (% cho giá, bp hoặc điểm % cho lãi suất như tile), sparkline 90 ngày (13 kỳ với số tháng). Mũi tên tô theo hướng tác động lên chủ đề, không theo "tăng là tốt": `serious` khi đẩy chủ đề nóng lên, `s1` khi làm hạ nhiệt. Tooltip ghi tên đầy đủ, mô tả, thay đổi tính từ ngày nào và gấp bao nhiêu lần mức thường gặp. Dưới chỉ số là các "sự kiện" tính riêng (`facts`): Vietcombank bán ra cách trần biên độ bao xa, doanh thu tháng của TSMC so cùng kỳ, số tàu qua eo Hormuz (trung bình 7 ngày, so với một năm trước; chủ đề Năng lượng). Hormuz là fact chứ không phải chỉ số tính trạng thái, vì eo biển đã gần như đóng từ tháng 3/2026 nên biến động trong tháng rất nhỏ.
  - **Việt Nam:** một câu về kênh truyền dẫn (`vietnam.text`) và các chỉ số Việt Nam (giá xăng RON 95, CPI; liên ngân hàng qua đêm và lợi suất trái phiếu chính phủ 10 năm; FPT), chỉ để xem, không tính vào trạng thái. USD/VND và khoảng cách tới trần biên độ chỉ nằm ở thẻ "Vốn ngoại và tỷ giá" (trước 2026-11-13 thẻ Fed cũng có, nên hai thẻ in cùng một dòng).
  - **Kèo:** tối đa 2 kèo Polymarket có tiêu đề khớp `markets`, khối lượng 24 giờ lớn nhất trước, hiện kết quả dẫn đầu và mức đổi 24 giờ. Kết quả hiện là kết quả dẫn đầu trong số còn mở (`openOutcomes`: bỏ kết quả ≥ 97% hoặc ≤ 3%, như panel Prediction); kèo không còn kết quả nào và snapshot cũ hơn 3 ngày (nguồn hay bị chặn) bị bỏ.
  - **Tin:** đếm bài khớp trong 24 giờ và 7 ngày (mỗi `title_key` một lần), 3 câu chuyện mới nhất trong 2 ngày, gom bằng `clusterStories` trên tiêu đề tiếng Anh. Bài khớp khi tiêu đề tiếng Anh (gốc hoặc bản dịch) khớp `news.en`, hoặc tiêu đề tiếng Việt chưa dịch khớp `news.vi`; bỏ thể thao và báo crypto, chỉ chủ đề AI đọc báo công nghệ; `news.regions` lọc theo khu vực AI gán (Fed: `americas`, `global`; Vốn ngoại: `vietnam`). Từ khoá được thử trên tin thật ngày 2026-11-11: "Iran" chỉ tính khi đi cùng chiến tranh, đàm phán, phong toả… (một vụ tấn công mạng đổ cho Iran không phải chuyện năng lượng); "Huang" phải là "Jensen Huang"; "dong" bị bỏ vì khớp cả Đồng Nai, Đồng Tháp và "tỷ đồng".
- **Hàng 1:** bản đồ chiếm cả hàng, cao 360 / 440 / 520px (mobile / `md` / `xl`), xem §9.
- **Hàng 1b, lớp địa chính trị** (từ 2026-11-11, TODO P1): ba panel ngay dưới bản đồ, vì chấm GDELT trên bản đồ phần lớn là nhiễu và chỉ số GPR toàn cầu không cho biết ở đâu. Cấu hình trong `config/geopolitics.ts`, số liệu tính ở `lib/data/geopolitics.ts` (không import Next, worker dùng chung cho fact Hormuz của chủ đề Năng lượng), web đọc qua `lib/queries-geo.ts`.
  - **Eo biển và kênh đào:** mỗi eo biển một dòng (tên, một dòng vì sao quan trọng, tối đa 2 dòng): số tàu/ngày trung bình 7 ngày đến ngày mới nhất PortWatch có, % so với cùng 7 ngày của 52 tuần trước (khớp thứ trong tuần), số tàu dầu/ngày (từ `sm`), sparkline trung bình tuần từ 2023 (từ `md`). Cửa sổ 7 ngày có ít hơn 5 ngày số liệu thì để trống. Chưa bằng một nửa năm trước (từ mức ≥ 10 tàu/ngày) thì thêm chấm `critical` và nhãn "Gần như đóng" (Hormuz ngày 11/11: 4 tàu/ngày, −95%). % để màu chữ thường: ít tàu hơn không phải lúc nào cũng xấu (Mũi Hảo Vọng đông lên khi tàu tránh Biển Đỏ). Chân panel ghi ngày của số liệu (ngày dạng "8/11" ở bản vi, "8 Nov" ở bản en để không đọc nhầm thành tháng 8).
  - **Rủi ro địa chính trị theo nước:** heatmap, mỗi dòng một nước của `GPR_COUNTRIES`, mỗi cột một tháng (24 tháng; dưới `sm` chỉ 12 tháng cuối), màu theo chỉ số (100 = trung bình 1985–2019 của chính nước đó) chia 6 lớp `GPR_BINS` (<100, 100–150, 150–200, 200–300, 300–500, ≥ 500) bằng dải tuần tự `--seq-0`…`--seq-5` (§8). Ô cách nhau 2px, tháng thiếu số là ô viền đứt. Dòng xếp theo trung bình 3 tháng gần nhất, cao trước; Việt Nam in đậm. Cột cuối là số của tháng mới nhất (tiêu đề cột là tên tháng đó), trục chỉ ghi năm ở tháng 1. Rê chuột vào ô có tooltip "nước, tháng: chỉ số". Dưới là chú giải và ghi chú: không có Iran, nước nhỏ dao động mạnh. Ngày 11/11 cột 3/2026 đậm ở gần như mọi nước (chiến sự vùng Vịnh).
  - **Trừng phạt và thương mại của Mỹ:** 40 mục mới nhất của `us_policy`, mỗi dòng: ngày, chip cơ quan (OFAC, BIS, USTR, Nhà Trắng; tooltip là tên đầy đủ), tiêu đề (bản dịch ở trang vi, tối đa 3 dòng) mở trang gốc, dưới là các nước tiêu đề nhắc tới. Mục nhắc Việt Nam có nền `surface-2` và chip "Việt Nam" màu `accent`. Danh sách cuộn trong 520px.
- **Hàng 1:** Tin tức hôm nay và Lịch nằm cạnh nhau. `Tabs fill` cho tab đang mở chiếm phần cao còn lại của panel, nên chân tab Tin nổi bật (`mt-auto`) luôn nằm đáy panel. Tab Tất cả tin cuộn trong 560px để hàng không cao vọt khi đổi tab.
  - **Tab Tin nổi bật, khi có bản tin trong 30 giờ qua** (`BRIEF_FRESH_MS`: một ngày cộng chỗ cho lần chạy 06:00 và các lần thử lại): tiêu đề bản tin, dòng "Bản tin AI · giờ viết", 3 ý đầu (còn lại sau "Xem thêm"); rồi "Mới sau bản tin": tối đa 5 chuyện đăng từ lúc viết bản tin, chọn theo số báo cùng đưa (`alsoIn`, bằng nhau thì mới hơn trước), in theo giờ mới nhất trước, mỗi dòng: giờ (hôm nay chỉ giờ, ngày trước thêm thứ), tiêu đề, "báo +N" (tooltip là tên các báo). Bỏ chuyện thể thao (như đầu vào của bản tin) và chuyện bản tin đã dẫn: so URL của chuyện và của các tiêu đề gộp vào nó với `BriefView.cited`, là URL các bài được dẫn cộng mọi bản sao cùng `title_key` (`sameTitleUrls`; khi đọc tin, các bài trùng tiêu đề chỉ giữ một URL, không chắc là URL được dẫn). Sau đó "Cần theo dõi", chân "Dựa trên N tin · model" và nút "Viết lại".
  - **Không có bản tin, hoặc bản tin cũ hơn 30 giờ:** "Được đưa tin nhiều nhất 24 giờ qua", 6 chuyện xếp theo số báo cùng đưa, mỗi chuyện có báo +N, thời gian tương đối, "+N bài cùng chuyện" và ảnh. Chân ghi lý do: chưa có key (`brief.needsKey`), bản tin gần nhất đã cũ kèm giờ viết, hoặc chưa có bản tin (`brief.empty`); có key thì có nút "Viết lại". Badge "Lỗi nguồn" của panel vẫn hiện khi job `brief` lỗi.
- **Thị trường thế giới:** chỉ số chính của mỗi nền kinh tế trên trang Vĩ mô, cộng Russell 2000, Hang Seng và TAIEX; Châu Mỹ và Châu Âu một cột, Châu Á – Thái Bình Dương một cột (hai cột từ `xl`). Cột: điểm, phiên gần nhất (`change_pct` của quote, sàn đang mở hay đã đóng), 1 tuần, 1 tháng, từ đầu năm (`changeSince` trên giá đóng cửa, `lib/data/markets.ts`) và sparkline 1 năm. Ô % tô nền `up`/`down` 3 mức, thang riêng từng cột (`HEAT_STEPS`: phiên 0,5/1,5/3%, tuần 1/3/6%, tháng 2/5/10%, năm 5/15/30%); chữ vẫn màu `ink` và có dấu nên không phụ thuộc màu. Dòng tóm tắt đếm số thị trường tăng và nêu chỉ số mạnh nhất, yếu nhất. Mobile chỉ giữ tên, phiên và từ đầu năm. Tính bằng nội tệ. Cột 1 tuần và 1 tháng lùi từ ngày của mức giá đang hiện (giờ của quote, hoặc nến cuối), không lùi từ `now`: sáng thứ Hai ở Hà Nội giá Mỹ mới nhất là giá đóng cửa thứ Sáu, tính từ `now` thì "tuần" bắt đầu ở giá đóng cửa thứ Hai tuần trước, hụt một phiên (S&P 500 ngày 30/11/2026: hiện +0,8%, đúng ra +5,6%). Bảng cổ phiếu công nghệ tính cột 1 tháng cùng cách.
- **Hàng hoá:** dầu Brent, WTI, khí Henry Hub, khí TTF; vàng, bạc, đồng; lúa mì, ngô, gạo, cà phê arabica (gạo và cà phê vì Việt Nam xuất khẩu nhiều). Cột và tô nền như Thị trường thế giới (`MarketTable` + `MoveSummary` trong `components/panels/MarketTable.tsx`, `commodityRows` trong `lib/data/markets.ts`); sau tên là đơn vị của hợp đồng (`$/thùng`, `¢/giạ`…).
- **Các lớp tài sản năm nay:** cổ phiếu Mỹ (`^GSPC`), thế giới (`ACWI`), mới nổi (`EEM`), VN-Index, trái phiếu Mỹ 7–10 năm (`IEF`), vàng, dầu Brent, đồng, DXY, Bitcoin; % so với giá đóng cửa cuối năm trước (`assetClassRows`), thanh xanh/đỏ theo dấu. ETF chỉ tính giá, không gồm cổ tức và coupon (chú thích ghi rõ).
- **Hàng 3c, vị thế trên thị trường tương lai** (từ 2026-11-11, TODO P2): số liệu từ `cotRows` (`lib/data/cot.ts`, LLDD 02 §2.12), web đọc qua `getCot`. Dòng đầu tóm tắt các thị trường gần đỉnh và gần đáy 3 năm. Hai bảng, hàng hoá và tài chính (cạnh nhau từ `lg`), mỗi dòng: tên và nhóm nhà đầu tư (tooltip giải thích nhóm), vị thế ròng (K/M hợp đồng, có dấu), % hợp đồng mở, thay đổi trong tuần (từ `sm`), thanh hạng 0–100 có chấm và số, sparkline % hợp đồng mở 3 năm (từ `md`). Thanh tô hai đầu 10%; chấm màu `warning` khi hạng ≥ 90 hoặc ≤ 10 và thêm nhãn "Gần đỉnh/đáy 3 năm", còn lại chấm `ink-2`. Không tô xanh/đỏ vì mua ròng không phải là tốt. Chân panel ghi ngày thứ Ba của báo cáo.
- **Yield curve, lịch sử chênh lệch:** `spreadHistory` gộp `fred:T10Y2Y` và `fred:T10Y3M` theo ngày trong 730 ngày, giữ khoảng 1/3 số điểm; đường 0 là `refY`. Dưới biểu đồ, mỗi chênh lệch một dòng: số hiện tại, nhãn Bình thường/Đảo ngược, "dương/đảo ngược từ ngày X" (`spreadRun`, tính trên toàn bộ lịch sử đã lưu; "hoặc sớm hơn" khi chuỗi chạm điểm đầu tiên), và lời nhắc suy thoái thường đến sau khi hết đảo ngược.
- **Lạm phát vs lãi suất:** lạm phát là CPI so cùng kỳ tháng mới nhất (OECD hoặc IMF CPI, lấy số mới hơn: `cpiIds` + `freshest`, giống bảng sức khoẻ trang Vĩ mô) nên lãi suất thực ở hai trang khớp nhau. Nước chưa có số tháng thì dùng ước tính năm của IMF và có dấu `*`.
- **Brief:** hiện tiêu đề chính và 3 ý đầu (`BRIEF_SHOWN`), các ý còn lại nằm trong `<details>` "Xem thêm N ý" (không cần JS). Mỗi ý có ảnh nhỏ của bài báo đầu tiên được trích dẫn mà có ảnh. `getLatestBrief` tra ảnh theo URL nguồn trong `articles` (`BriefView.images`).
- **Ảnh bài báo** (`components/ui/Thumb.tsx`): dùng `<img>` thường, `loading="lazy"`, `referrerPolicy="no-referrer"`, `alt=""` vì tiêu đề bên cạnh đã là chữ. Chỉ nhận URL `https://`; ảnh lỗi thì tự ẩn. Không dùng `next/image`, vì bộ tối ưu ảnh của Next sẽ bắt server web tải URL bên ngoài, trái quy tắc "web không gọi ra ngoài". Ảnh do trình duyệt tải thẳng từ báo, giống tile bản đồ.
- **Điểm đáng chú ý** (trong Vital Signs từ 2026-11-13): chỉ số do `findNotables` chọn (tối đa 8, xem [05 §3a](05-ai-pipeline.md)), chip lý do (Vừa vượt mức lưu ý/nguy hiểm, Tăng/Giảm mạnh bất thường, trong tuần, Cao/Thấp nhất 1 năm) và dòng AI ở cuối tile. Tile có phần cuối cao hơn tile khác cùng hàng, nên `KpiTile` và nút của `TileDetail` là `h-full` để mọi tile trong hàng cao bằng nhau. Ghi chú AI đầy đủ cũng hiện trong hộp thoại của các tile Nhịp đập kinh tế.
- **Lịch:** gộp ForexFactory (`items.calendar`, sự kiện từ 3 giờ trước trở đi), lịch FOMC từ `config/fomc.ts`, bầu cử từ `config/elections.ts` (kind `election`, từ 2026-11-11) và `items.launch`, cửa sổ 21 ngày, nhóm theo ngày (Asia/Ho_Chi_Minh). **Cuộc họp FOMC kế tiếp và cuộc bầu cử kế tiếp luôn hiển thị** dù nằm ngoài cửa sổ. Bầu cử là mục cả ngày, đóng dấu 17:00 Hà Nội của ngày bỏ phiếu, tiêu đề "Nước: loại bầu cử" mở nguồn đã dùng để kiểm ngày; ngày chỉ là hạn chót hoặc dự kiến (`expected`) thì có dòng ghi chú. Trang Vĩ mô cũng có bầu cử (`kinds=["econ","fomc","cb","election"]`), trang Việt Nam thì không.
- **Trending:** tab mặc định là Wikipedia EN. Tab Wikipedia VI chỉ còn bài tăng đột biến (LLDD 02 §5.1), vì top thô của vi.wikipedia phần lớn là lượt xem của bot.
- **Prediction:** thang lãi suất Fed của Kalshi (chỉ hiện các mức có xác suất 2–98%, nếu không có thì 6 mức đầu; nhãn mức dựng từ `strike` qua `prediction.above` để có bản tiếng Việt "Trên 4,00%") và các sự kiện Polymarket, mỗi outcome có thanh meter (track là bước nhạt của cùng hue).
- **Hành tinh & sức khỏe:** CO₂ Mauna Loa (so 1 năm trước), dị thường nhiệt độ GISTEMP (kèm trung bình 12 tháng), AQI của 10 thành phố (chấm màu trạng thái + nhãn chữ, không chỉ dựa vào màu) và tin WHO DON.
- **TopBar:** có thanh điều hướng Tổng quan / Vĩ mô / Việt Nam / Crypto / Công nghệ (`section`). Tab đang chọn tô `bg-accent text-on-accent` (đen ở theme sáng, trắng ở theme tối, đất nung ở theme Anthropic), giống mọi nút đang chọn khác (§8); trước 2026-11-09 nó dùng `surface-2` và gần như không phân biệt được. Logo là ô `bg-accent` có hình quả cầu cạnh chữ WhatHappend; các tab nằm trong một khung `bg-surface` có `shadow-card`. Nhãn tab không bao giờ xuống dòng (`whitespace-nowrap`); năm tab vừa một dòng ở 390px (chữ `text-xs`, từ `sm` lên 13px), và nếu nhãn dài ra thì hàng tab cuộn ngang thay vì gãy chữ. `LangSwitch` giữ nguyên trang khi đổi ngôn ngữ (`/vi/crypto` → `/en/crypto`). Ngôn ngữ và theme là hai nút toggle đơn (không phải nhóm nút), cao 32px như khung tab, và tagline chỉ hiện từ `2xl`. `RegimeBadge` chỉ hiện chấm màu và nhãn ("Né rủi ro"); tiền tố "Trạng thái rủi ro:" hiện từ `2xl`, dưới đó là `sr-only` và nằm trong `title`. Dưới 1440px `MarketClocks` xuống một hàng riêng (`order-last w-full`) để tab và cụm nút vẫn chung hàng đầu. Đo ngày 2026-11-10 sau khi thêm Seoul (8 đồng hồ): ở 1440px hàng đầu bản `vi` rộng 1391/1408px (khoảng cách giữa các đồng hồ `gap-x-3`, trong mỗi đồng hồ `gap-1`, giữa các khối `gap-x-4`), bản `en` hẹp hơn; dưới 1440px chỉ đồng hồ xuống hàng hai. Thêm đồng hồ hay đổi nhãn tab thì đo lại, vì cụm nút sẽ rớt xuống trước. Dưới Ticker, `WorkerNotice` (server, trong `Suspense`) hiện một dải nền `warning/10` khi worker dừng hoặc chạy code cũ (LLDD 03 §3); bình thường không render gì. Dải này có nút ✕ (`DismissibleStrip`, client): bấm thì ghi cookie `wh_worker_notice` = `down:<lastSeen>` hoặc `outdated:<startedAt>`, server thấy khớp thì không render nữa (không nháy khi tải lại, `AutoRefresh` không làm hiện lại). Khoá theo worker chứ không theo chi tiết: sửa thêm file không mở lại dải, worker khởi động lại hoặc dừng hẳn thì dải hiện lại.
- **Việt Nam:** bảng VN-Index, VN30, HNX-Index, UPCoM-Index (điểm, % phiên) kèm độ rộng thị trường và khối ngoại mua/bán ròng phiên gần nhất (`VnIndices`, `getForeignFlows`); bảng giá vàng VN, chênh SJC so với vàng thế giới quy đổi (1 lượng = 37,5 g), tỷ giá Vietcombank, tin VnExpress. Tile VN-Index và USD/VND bỏ từ 2026-11-13 vì trùng Vital Signs.

## 3a. Trang crypto (`app/[lang]/crypto/page.tsx`, `components/panels/CryptoPanels.tsx`)

Cùng TopBar, Ticker, lưới và `AutoRefresh` với dashboard. Mọi panel đọc `getCrypto(lang)` (bọc `cache()`, một lần mỗi request).

```
Hàng 1  Chỉ số sống còn của crypto [xl:12]: 8 tile CRYPTO_SIGNS + thẻ Fear & Greed
Hàng 2  Top coin [xl:8]                  │ Đòn bẩy & nhu cầu trong nước [xl:4]
        Bản đồ thị trường [xl:7]         │ ETH/BTC [xl:5]
        Đòn bẩy BTC [xl:4] │ Dòng tiền ETF bitcoin [xl:4] │ Chain: TVL và phí [xl:4]
Hàng 3  Mạng Bitcoin [xl:4] │ Coin đang hot [xl:4] │ Kèo crypto [xl:4]
Hàng 4  Tin crypto [xl:12] (2 cột từ md)
```

| Panel | Component | `sources` |
|---|---|---|
| Chỉ số sống còn | `CryptoVitals`: tile BTC, ETH, SOL, vốn hóa, BTC.D, DVOL, stablecoin, USDT/VND (đều mở `TileDetail`), thẻ Fear & Greed (meter 0–100, hôm qua/tuần/tháng trước, sparkline 90 ngày) | `yahoo`, `coingecko`, `fng`, `deribit`, `defillama`, `binance` |
| Top coin | `TopCoinsBody`: giá, 1h/24h/7d, vốn hóa, so với ATH, sparkline 7 ngày. Dưới `sm` chỉ còn #, mã, giá, 24h, 7d | `coingecko` |
| Đòn bẩy & nhu cầu trong nước | `DerivsBody`: funding 8h và quy năm, OI và % đổi 24h; USDT/VND P2P (giá mua/bán, so với USD bán ra Vietcombank) | `binance`, `vcb` |
| Bản đồ thị trường | `CoinMapBody` → `Treemap`: 20 top coin, diện tích theo vốn hoá, màu theo % 24 giờ (bước 1/3/6%), tỷ lệ khung 2:1; title mỗi ô ghi vốn hoá, tỷ trọng, 24h, 7d; bấm mở CoinGecko | `coingecko` |
| Đòn bẩy BTC | `LeverageBody` (`btcLeverage` trong `lib/data/crypto.ts`): `LineChart` giá BTC và hợp đồng mở (tính bằng BTC) cùng đưa về 100 ở ngày đầu, kèm % thay đổi cả kỳ; tỷ lệ tài khoản long/short và funding quy năm, mỗi số kèm trung bình kỳ | `binance`, `yahoo` |
| Dòng tiền ETF bitcoin | `EtfFlowsBody` (`etfFlows` trong `lib/data/crypto.ts`): dòng tiền ròng phiên gần nhất và theo quỹ, tổng 5 phiên và cả kỳ, `ColumnBars` tối đa 40 phiên | `etfflows` |
| Chain: TVL và phí | `ChainsBody`: bảng 10 chain (kind `llama_chains`): TVL, 7d, 30d, phí 30 ngày, phí 7 ngày so với 7 ngày trước | `defillama` |
| ETH/BTC | `EthBtcBody`: `ratioSeries(yahoo:ETH-USD, yahoo:BTC-USD)` 1 năm (chỉ ngày cả hai có giá), số hiện tại, % trong năm, biên độ 1 năm | `yahoo` |
| Mạng Bitcoin | `NetworkBody`: ngày halving ước tính, meter tiến độ epoch, phí sat/vB, điều chỉnh độ khó, hashrate so với 30 ngày trước | `mempool` |
| Coin đang hot | `TrendingCoinsBody` | `coingecko` |
| Kèo crypto | `CryptoOddsBody` → `informativeEvents` → `PolyEvents` (cùng quy tắc lọc và thứ tự với panel Prediction) | `polymarket` |
| Tin crypto | `CryptoNewsBody` (`getCryptoNews`) | `rss`, `translate` |

Đơn vị `$B` (tỷ USD) hiển thị dạng rút gọn theo ngôn ngữ: `$2.59T` / `$2,59 NT`, khớp với `fmtCompact` trong các bảng.

## 3b. Trang Vĩ mô thế giới (`app/[lang]/macro/page.tsx`, `components/panels/MacroPanels.tsx`)

Cùng TopBar, Ticker, lưới và `AutoRefresh` với dashboard. Đọc qua `lib/queries-macro.ts` (`getScorecard`, `getCycleClock`, `getOecdLines`, `getPolicyLines`, `getReer`, `getConfidence`, `getDebtTable`, `getMacroNote`, `getWorldMap`, `getSurprise`) và `getTiles`, `getCalendar` có sẵn. Bảng sức khoẻ và đồng hồ chu kỳ tính trong `lib/data/macro.ts` (`scorecardRows`, `cycleRows`, không phụ thuộc Next), để worker viết nhận định tuần từ đúng các con số đó. 16 nước lấy từ `MACRO_COUNTRIES` (cờ `macro` trong `config/countries.ts`); trang tổng quan vẫn dùng 9 nước có cờ `overview`. Việt Nam là hàng cuối, để so sánh. Nó không có `oecd`, `bis`, `bisArea`, nên lấy số từ nơi khác: CPI tháng từ `imfcpi`, GDP quý từ `worldbank` (`gdp`), lãi suất điều hành từ `sbv` (`rate`), lợi suất 10 năm từ `ibrate` (`y10` = `vn:GB10Y`), thất nghiệp là số năm IMF; chỉ báo sớm, niềm tin, REER và khoảng trống tín dụng để "—" hoặc bỏ qua, và dòng `missing` dưới small multiples liệt kê nó. Chú thích `macro.vnNote` dưới bảng ghi nguồn của hàng này.

Chọn nguồn cho từng ô: lãi suất điều hành đọc qua `policyRateId(c)` (`bis:<bis>` hoặc `c.rate`). CPI, GDP quý và lợi suất 10 năm có nhiều ứng viên, lấy series có điểm mới nhất bằng `freshest()` (`lib/data/series.ts`): CPI giữa `oecd:CPI` và `imf:CPI_M`, GDP giữa `oecd:GDP` và `c.gdp`, lợi suất giữa `c.y10` (số ngày: FRED cho Mỹ, CNBC cho Indonesia) và `oecd:IRLT`. Số ngày cũ hơn 7 ngày thì ô hiện kèm ngày (`freq: "w"`).

```
Hàng 1  Nhịp kinh tế thế giới [xl:12]: 8 tile WORLD_PULSE
Hàng 2  Kinh tế thế giới tuần này [xl:12]: nhận định AI (tiêu đề, 4–6 ý 2 cột từ lg, mục cần theo dõi)
Hàng 3  Sức khoẻ các nền kinh tế [xl:12]: bảng 16 nước × 10 cột
Hàng 4  Đồng hồ chu kỳ [xl:12]: biểu đồ (3fr) │ danh sách nước theo pha (2fr)
        Tăng trưởng và lạm phát [xl:6]   │ Nợ công và ngân sách [xl:6]
Hàng 5  Bản đồ thế giới [xl:12]: tab Tăng trưởng GDP │ Lạm phát, bản đồ hoặc bảng, chú giải theo lớp
Hàng 6–10 Tăng trưởng · Lạm phát · Tiền tệ & thanh khoản · Việc làm & tiêu dùng · Nợ & ngân sách [xl:12 mỗi panel]:
          Mỹ: tile MACRO_US (2fr) │ Các nền kinh tế lớn: small multiples hoặc bảng (3fr)
Hàng 10b Bất ngờ kinh tế Mỹ [xl:12]: hai chỉ số + biểu đồ theo tuần (lg:7) │ công bố gần đây (lg:5)
Hàng 11 Tín hiệu suy thoái [xl:7] │ Lịch vĩ mô [xl:5]
```

- **Kinh tế thế giới tuần này** (`MacroNoteBody`, `sources: ["macronote"]`): đọc `kv` `macro:note` (LLDD 05 §3b). Chân panel ghi tuần, giờ viết, model và lời nhắc "AI viết chỉ từ số liệu trên trang". Chưa có nhận định thì hiện `macro.noteEmpty`, chưa có key thì `macro.noteNeedsKey`.
- **Bản đồ thế giới** (`WorldMapPanel` → `WorldChoropleth`, client, `sources: ["imf"]`): giá trị năm nay của `WORLD_MAP` cho mọi nền kinh tế (`getWorldMap`), hình nước từ `public/geo/countries-110m.json` (Natural Earth 1:110m, dựng bằng `scripts/build-countries-geojson.mjs`, 176 KB, 55 KB gzip, tải phía client). Màu theo lớp (`mapBin`): tăng trưởng là thang phân kỳ xanh/đỏ quanh lớp xám "≈ 0" (ngưỡng −5, −2,5, −0,5, 0,5, 2,5, 5); lạm phát là thang tuần tự cam (2, 3, 5, 10, 20). Ramp đỏ và cam dựng cùng bậc độ sáng OKLCH với ramp xanh; ở theme tối các lớp gần 0 lùi về phía nền tối. Lớp tô nằm dưới nhãn nền (`firstSymbolLayer`), viền nước màu nền, Việt Nam viền đậm. Rê chuột hiện tên nước và số; có chế độ bảng (sắp giảm dần) cho người đọc màn hình; cuộn chuột không zoom (dùng nút +/−) để không giữ cuộn trang.

| Panel | Component | `sources` |
|---|---|---|
| Nhịp kinh tế thế giới | `WorldPulse` → `DetailTile` (dùng lại của `MarketPanels`): tăng trưởng và lạm phát thế giới (IMF), giá hàng hoá IMF, GSCPI, USD rổ rộng, thanh khoản NHTW toàn cầu, xác suất suy thoái Mỹ, bất định chính sách toàn cầu | `imf`, `fred`, `gscpi` |
| Sức khoẻ các nền kinh tế | `ScorecardPanel` (`sources`: `oecd`, `imfcpi`, `ibge`, `mospi`, `imf`, `bis`, `sbv`, `worldbank`, `cnbc`, `yahoo`, `fred`): bảng HTML do server render, nhóm "Kinh tế phát triển" / "Kinh tế mới nổi", cột tên nước ghim khi cuộn ngang. Mỗi ô: số, kỳ dữ liệu (chữ nhỏ), chấm trạng thái + nền nhạt (`warning`/`critical` /10), nhãn trạng thái ẩn cho trình đọc màn hình, tooltip. Tiêu đề cột có tooltip giải thích cách tô màu (`SCORE_COLS` trong `config/macro.ts`) | `oecd`, `imf`, `bis`, `yahoo`, `fred` |
| Đồng hồ chu kỳ | `CycleClockPanel` → `CycleClock` (client, SVG tự vẽ) | `oecd` |
| Tăng trưởng và lạm phát | `GrowthInflationPanel` → `QuadrantScatter`: mỗi nước một chấm, x = GDP so cùng kỳ quý gần nhất − trung bình 2015–19 (IMF), y = CPI bình quân cùng quý − mục tiêu (`growthInflation` trong `lib/data/macro.ts`); 4 góc Đình lạm (tô `critical`/7%) · Quá nóng · Suy yếu · Ổn định; rê chuột một nước thì hiện đuôi 4 quý trước | `oecd`, `imfcpi`, `worldbank`, `imf` |
| Nợ công và ngân sách | `FiscalPanel` → `QuadrantScatter`: x = cân đối ngân sách năm nay, y = nợ chính phủ năm nay (IMF, từ `getDebtTable`); mốc thâm hụt 3% và nợ 90% GDP, góc trên trái là Rủi ro tài khoá | `imf` |
| Tăng trưởng | `GrowthPanel`: tile GDPNow, WEI, CFNAI, sản xuất công nghiệp, bán lẻ │ small multiples CLI 24 tháng (đường 100), dòng dưới mỗi ô là GDP quý mới nhất (lấy từ `getScorecard`) | `oecd`, `fred` |
| Lạm phát | `InflationPanel`: tile CPI, CPI lõi, PCE lõi, 5y5y, giá lương thực IMF; dưới tile là `UsCpiParts`: `LineChart` 24 tháng CPI so cùng kỳ theo 5 nhóm `US_CPI_PARTS` (`config/macro.ts`: năng lượng, thực phẩm, hàng hoá lõi, nhà ở, dịch vụ trừ nhà ở) và danh sách số tháng mới nhất kèm thay đổi 3 tháng (`usCpiParts` trong `lib/data/macro.ts`) │ small multiples CPI 24 tháng (OECD hoặc IMF, nguồn nào mới hơn), đường đứt = mục tiêu của từng NHTW, chấm = `cpiStatus` | `oecd`, `imfcpi`, `fred` |
| Tiền tệ & thanh khoản | `MoneyPanel`: tile lãi suất Fed, Fed được định giá 12 tháng (`fedPriced`, đơn vị `bp`), thanh khoản ròng, NFCI, lợi suất thực 10 năm │ small multiples lãi suất điều hành (`--s1`) và lãi suất thực (`--s2`) 36 tháng, mỗi NHTW một ô (Đức, Pháp, Ý gộp vào ECB; Việt Nam là NHNN), thang riêng; dưới là `ZeroBars` tỷ giá thực hiệu dụng so với trung bình 10 năm | `bis`, `sbv`, `oecd`, `imfcpi`, `fred` |
| Việc làm & tiêu dùng | `JobsPanel`: tile việc làm phi nông nghiệp, thất nghiệp, claims, UMich │ small multiples thất nghiệp 24 tháng (OECD, Brazil từ `ibge`, Ấn Độ từ `mospi`; thang riêng, chấm = `unemploymentStatus`, Brazil và Ấn Độ so cùng kỳ vì chưa điều chỉnh mùa vụ); dưới là bảng niềm tin người tiêu dùng / doanh nghiệp OECD tách đôi | `oecd`, `ibge`, `fred` |
| Nợ & ngân sách | `DebtPanel`: tile nợ liên bang/GDP, chi trả lãi, chênh lệch IG, HY, EM │ bảng 16 nước: nợ công năm nay, so với 2019, cân đối ngân sách, khoảng trống tín dụng BIS (tô màu theo `debtStatus`, `budgetStatus`, `creditGapStatus`) | `imf`, `bis`, `fred` |
| Bất ngờ kinh tế Mỹ | `SurprisePanel.tsx` (`SurpriseBody`): hai chỉ số tăng trưởng và lạm phát (số, câu đọc, số một tháng trước, hai lần công bố đang kéo chỉ số nhiều nhất), `LineChart` hai đường theo tuần với đường 0, và bảng 12 lần công bố gần nhất (ngày, chỉ số, thực tế, dự báo, bất ngờ theo σ; cột dự báo ẩn dưới `sm`) | `surprise` |
| Tín hiệu suy thoái | `RecessionPanel`: bảng `RECESSION_SIGNALS` (tên, số mới nhất + kỳ, sparkline, ngưỡng theo dõi · báo động, trạng thái chấm + chữ) cộng một dòng "số nền kinh tế có CLI ở pha Suy yếu" (⅓ = theo dõi, ½ = báo động); câu đầu đếm số tín hiệu đang bật | `fred`, `oecd` |
| Lịch vĩ mô | `CalendarBody` với `days=28`, `kinds=["econ","fomc","cb"]`: số liệu ForexFactory, FOMC, lịch họp các NHTW khác và ngày LPR của PBoC | `calendar` |

**Bất ngờ kinh tế Mỹ** (từ 2026-11-11, TODO P2; `lib/data/surprise.ts`, cấu hình ở `config/surprise.ts`, nguồn ở LLDD 02 §5.2b). Hai chỉ số tự dựng theo cách Citi làm chỉ số bất ngờ:
- **Tăng trưởng:** 27 chỉ số về việc làm, chi tiêu, sản xuất, khảo sát và nhà ở.
- **Lạm phát:** 11 chỉ số về giá, lương và kỳ vọng lạm phát.
- **Cách tính:**
  - Mỗi lần công bố: z = dấu × (thực tế − dự báo) / mức lệch thường gặp của chỉ số đó, kẹp trong ±3. Mức lệch thường gặp là căn bậc hai của trung bình bình phương các lần lệch, tính trên toàn bộ lịch sử từ 2023 và cần ít nhất 8 lần công bố. Dấu = −1 với thất nghiệp và đơn trợ cấp, vì cao hơn dự báo là xấu cho tăng trưởng.
  - Chỉ số = 100 × trung bình có trọng số của z trong 90 ngày. Trọng số = trọng số của chỉ số × 0,5^(tuổi / 30 ngày). Chỉ số ra hằng tuần tính 0,25; chỉ số ra hai lần một tháng (sơ bộ và chính thức) tính 0,5; khảo sát vùng tính 0,5.
  - 0 là sát dự báo; +100 là trung bình cao hơn dự báo một mức lệch thường gặp. Trong khoảng ±10 thì đọc là "Sát dự báo".
- **Màu:** tô theo tin tốt hay xấu cho nền kinh tế, cùng quy ước với lịch: tăng trưởng cao hơn dự báo là `text-up`, lạm phát cao hơn dự báo là `text-down`.
- **Tác động lớn nhất:** phần của từng lần công bố trong chỉ số hôm nay; tổng các phần bằng đúng chỉ số.
- Mức lệch thường gặp tính trên toàn bộ lịch sử, nên đường lịch sử có chút nhìn trước. Chỉ số không phải của Citi; chú thích dưới panel ghi rõ điều đó.

**Bảng sức khoẻ, cách chọn số:** OECD tháng hoặc quý nếu có; không có thì ước tính năm hiện tại của IMF, ghi kỳ là "IMF 2026" (`est`). Lãi suất thực = lãi suất điều hành − CPI của chính ô CPI. Lợi suất 10 năm của Mỹ lấy `fred:DGS10` (ngày). Tỷ giá từ đầu năm so với giá đóng cửa cuối năm trước (`currencyChange`, có xét chiều yết giá `perUsd`), ưu tiên quote trực tiếp; hàng Mỹ hiện DXY. Quy tắc tô màu ở `lib/signals/macro.ts` và BRD 04.

**`CycleClock`** (`components/charts/CycleClock.tsx`):
- Trục dọc CLI − 100, trục ngang thay đổi CLI 3 tháng; miền đối xứng quanh 0 nên hai đường 0 (màu `--axis`, 1,5px) chia mặt phẳng thành 4 pha, tên pha in ở 4 góc.
- Một màu `--s1` cho mọi chấm (vị trí mang ý nghĩa, nhãn mã nước mang danh tính); vệt 6 tháng `--axis` 1,25px. Chấm r=5 có viền `--surface` 2px, vùng hover r=12.
- Nhãn đặt tham lam: phải → trái → trên → dưới chấm, chọn chỗ đầu tiên không đè nhãn hay chấm khác.
- Hover/focus một nước: vệt chuyển `--s1` 2px kèm điểm từng tháng, các nước khác mờ đi, tooltip ghi tên, tháng, pha, CLI, thay đổi 3 tháng. Mỗi chấm `tabIndex=0` với `aria-label` đủ ý.
- Kích thước đo bằng `ResizeObserver`, chiều cao `clamp(280, 0.62 × rộng, 440)`. Tiêu đề trục nằm ở chú thích dưới biểu đồ.
- Bên phải: `PhaseList` nhóm nước theo pha (chip mã nước + CLI + mũi tên); hover chip làm sáng nước đó trong biểu đồ. Nút "Bảng" chuyển sang bảng số.

**`SmallMultiples`** (`components/charts/SmallMultiples.tsx`, client): mỗi nước một biểu đồ đường nhỏ, chung trục thời gian.
- Thang giá trị mặc định dùng chung cho mọi ô (chú thích ghi khoảng). `ownScale={n}` cho mỗi ô thang riêng rộng tối thiểu `n` đơn vị, dùng khi mức chênh nhau quá xa (lãi suất 0,75% đến 15%) và câu chuyện là hướng đi; chú thích khi đó ghi "Mỗi ô một thang đo".
- Đường tham chiếu đứt (`refValue` chung, hoặc `MultipleRow.refValue` riêng từng nước như mục tiêu lạm phát), tối đa 2 series (`points2`), chấm cuối màu series, chấm trạng thái trong tiêu đề ô kèm nhãn ẩn cho trình đọc màn hình.
- Rê chuột lên một ô thì một đường dọc chạy qua mọi ô và tiêu đề các ô đổi sang số của tháng đó. Nút "Bảng" chuyển sang bảng số cuối cùng của từng nước.
- Prop không được đặt tên `ref` (React 19 coi `ref` là ref thật). Điểm đưa xuống phải là object thường: dòng của `node:sqlite` có prototype null và React từ chối truyền sang client component, nên `getOecdLines` chép lại `{ ts, value }`.
- Nước không có số tháng trên OECD được liệt kê dưới biểu đồ (`missingNote`), không ẩn đi lặng lẽ.

**Series hiển thị dạng thay đổi:** `SeriesDef.transform` (`yoy` / `diff`) và `scale` khiến `getTile` và `getDetailPoints` đi qua `displayPoints()`: CPI, CPI lõi, PCE lõi, sản xuất công nghiệp, bán lẻ hiển thị so cùng kỳ; việc làm phi nông nghiệp hiển thị số việc làm tăng thêm (PAYEMS nghìn người × 1000, đơn vị `K`). Trường hợp riêng `CPI_YOY` / `defOf` cũ đã bỏ.

**Mốc so cùng kỳ bị thiếu (2026-12-01):** `yoyOf` cần điểm đúng một năm trước. Khi tháng đó không có mà hai tháng liền kề có (BLS không công bố CPI tháng 10/2025 vì chính phủ đóng cửa), mức gốc là trung bình nhân của hai tháng đó và điểm mang `est: true`; các khoảng trống khác vẫn bị bỏ. Ô KPI có điểm mới nhất mang `est` in "≈" trước giá trị (điểm trước nó ước tính thì không: số đó vẫn chính xác), tooltip `charts.estimated`; danh sách CPI theo nhóm cũng vậy. Trước đó các ô CPI, CPI lõi, phân rã lạm phát và chủ đề "Lạm phát Mỹ và Fed" đứng ở tháng 9 dù chỉ số tháng 10 đã lưu.

**Chuỗi lưu theo giờ (`intraday`, 2026-12-01):** vàng miếng SJC lưu mỗi giờ nhưng đọc như chuỗi ngày: `displayPoints` lấy giá cuối mỗi ngày Hà Nội (`lastPerDay`, `hanoiDay` trong `lib/data/series.ts`) trước mọi phép tính, nên mức đổi trên ô là so với hôm qua, sparkline 30 ngày, và "Điểm đáng chú ý" đo biến động ngày. Đọc theo giờ thì 94% bước bằng 0 và mỗi lần đổi giá thành "biến động bất thường" (z tới −7,3 trong tháng 11/2026), còn phép thử đỉnh/đáy 1 năm chạy trên 30 ngày dữ liệu. `gdpnow` khai `freq: "q"` (FRED lưu theo quý).

**Tile tần suất thấp:** `SeriesDef.freq` (`w`/`m`/`q`/`y`) làm `getTile` lấy N quan sát gần nhất thay vì 30 ngày (26 tuần, 24 tháng, 12 quý, 10 năm), bỏ qua điểm có `ts > now` (dự báo IMF), bỏ thanh biên độ 1 năm với chuỗi năm; `KpiTile` in kỳ dữ liệu cạnh delta (`fmtPeriod`: "T9/2026" / "Sep 2026", "Q2/2026", "2026"). Các tile tháng/tuần cũ ở trang tổng quan (CPI, Fed funds, Sahm, claims, STLFSI, bảng cân đối Fed, GSCPI) cũng hưởng cách hiển thị này.

## 3c. Trang Việt Nam (`app/[lang]/vietnam/page.tsx`, `components/panels/VietnamPanels.tsx`)

Cùng TopBar, Ticker, lưới và `AutoRefresh` với dashboard. Bảng vàng, bảng Vietcombank, độ rộng thị trường và danh sách tin là các khối `GoldTable`, `VcbTable`, `VnBreadth`, `VnNewsList` trong `ContentPanels.tsx`, dùng chung với `VietnamBody` (Góc Việt Nam ở trang tổng quan, có liên kết `vn.more` sang trang này). Đọc qua `getVietnam(lang, newsLimit)`, `getTiles` và `getVietnamOutlook` (`lib/queries-vietnam.ts`).

```
Hàng 1  Thị trường Việt Nam [xl:12]: 8 tile VIETNAM_MARKETS (4 chỉ số, 4 giá đô/vàng) + dòng độ rộng
Hàng 1b Cổ phiếu VN30 [xl:8]: treemap │ khối ngoại trong VN30      Khối ngoại [xl:4]
Hàng 2  Kinh tế Việt Nam [xl:12]: 4 tile VIETNAM_ECONOMY + lãi suất thực (2fr) │ bảng IMF (3fr)
Hàng 2a Số liệu tháng [xl:12]: 9 ô số (3fr) │ biểu đồ tăng trưởng so cùng kỳ + cột cán cân thương mại (2fr)
        Lạm phát và lãi suất NHNN [xl:7] │ VN-Index và khu vực [xl:5]
Hàng 3  Giá vàng [xl:6]: bảng │ biểu đồ chênh lệch      Tỷ giá [xl:6]: biểu đồ ba giá đô │ bảng Vietcombank
Hàng 4  Tin Việt Nam [xl:8] │ cột [xl:4]: Lịch thị trường Việt Nam + Giá xăng dầu + Thiên tai gần Việt Nam (cùng bố cục hàng tin của trang tổng quan)
Hàng 5  Người Việt đang tìm và đọc gì [xl:12]: Google │ VnExpress │ Wikipedia tiếng Việt (ba cột, md trở lên)
```

| Panel | Component | `sources` |
|---|---|---|
| Thị trường Việt Nam | `VnMarkets`: tile VN-Index, VN30, HNX-Index, UPCoM (`vnstocks`), P/E và P/B của VN-Index (`vnvalue`, từ 2026-12-01; dưới tile một dòng "Cao hơn N% số phiên từ 2017": `historyRank` trong `lib/data/vietnam.ts`, tỷ lệ phiên đã lưu có chỉ số thấp hơn hôm nay, vì thanh biên độ 1 năm không cho biết rẻ hay đắt so với lịch sử), USD/VND, USD Vietcombank (`vcbUsd`), USDT/VND, vàng SJC (`sjcGold`, lưu VND/lượng, hiện triệu qua `scale`), đều mở `TileDetail`; lưới 2 cột, 4 cột từ `sm`, 5 cột từ `xl`; dòng `VnBreadth` (độ rộng HOSE và giá trị khớp lệnh) | `vnindex`, `vnstocks`, `vnvalue`, `yahoo`, `vcb`, `binance`, `sjc` |
| Cổ phiếu VN30 | `Vn30Map`: `Treemap` 30 mã (kind `vn30`), diện tích = vốn hoá, màu = % hôm nay (bước 1/3/5%); cột phải là 5 mã khối ngoại mua ròng và 5 mã bán ròng nhiều nhất hôm nay | `vnstocks` |
| Khối ngoại | `VnForeign` (`foreignFlows` trong `lib/data/vietnam.ts`): mua/bán ròng phiên gần nhất, tổng ròng 5 phiên, 20 phiên và từ đầu năm; `ColumnBars` (cột xanh/đỏ quanh đường 0, HTML vẽ ở server) 40 phiên | `vnflows` |
| Kinh tế Việt Nam | `VnEconomy`: tile GDP quý (`vnGdp`, `wb:GDP:VNM`), CPI tháng (`vnCpi`, `imf:CPI_M:VNM`), tái cấp vốn (`vnRefi`, `sbv:REFI`), liên ngân hàng qua đêm (`vnIbOn`, `sbv:IB_ON`, cảnh báo trên 6%, nguy hiểm trên 10%; thứ Hai–Năm từ `ibrate`, thứ Sáu từ `ibfriday` sau một tuần, LLDD 02 §7.4e), lưới 2×2; lãi suất thực = tái cấp vốn − CPI; bảng `VN_OUTLOOK` (`config/vietnam.ts`) theo năm, năm nay nền `surface-2`, năm sau nghiêng và nhạt, cột cuối là nhóm `OEMDC` năm nay. Nút `vn.compare` sang `/macro` | `worldbank`, `imfcpi`, `sbv`, `ibrate`, `ibfriday`, `imf` |
| Số liệu tháng | `VnMonthly` (`vnMonthly` trong `lib/data/nso.ts`, đọc qua `getVnMonthly`): 9 ô (`Fig`, kiểu KPI không sparkline) xuất khẩu tháng (kèm so cùng kỳ), cán cân (xuất/nhập siêu, cộng dồn từ đầu năm khi đủ các tháng), xuất khẩu sang Mỹ trong tháng (lũy kế trừ lũy kế tháng trước; kèm lũy kế và so cùng kỳ lũy kế khi có năm trước), FDI giải ngân lũy kế (so cùng kỳ, vốn đăng ký), IIP, bán lẻ, CPI (so tháng trước), tín dụng, GDP quý, mỗi ô ghi kỳ của nó; `LineChart` tăng trưởng so cùng kỳ (xuất khẩu, IIP, bán lẻ, CPI) và `ColumnBars` cán cân theo tháng, từ tháng đầu tiên có số; chú thích có nhãn "AI trích", link bài báo cáo và ngày đăng, cách kiểm tra | `nso` |
| Lạm phát và lãi suất NHNN | `VnRates` → `LineChart` theo tháng (`vnRatesHistory` trong `lib/data/vietnam.ts`): CPI so cùng kỳ và lãi suất tái cấp vốn tại cuối mỗi tháng (đường bậc thang, `ChartSeries.step`), từ tháng CPI đầu tiên, tối đa 4 năm | `imfcpi`, `sbv` |
| VN-Index và khu vực | `VnRegion` → `BarList` (chế độ `highlight`): từ đầu năm của 9 chỉ số châu Á – Thái Bình Dương trong `getWorldMarkets`, VN-Index màu `s1`, còn lại xám; dòng trên ghi thứ hạng | `yahoo`, `vnindex` |
| Giá vàng | `VnGold` → `GoldTable` (dòng có `at` cũ hơn dòng mới nhất quá 30 phút, tức nguồn dự phòng không làm mới được, làm mờ và ghi giờ cạnh tên; chân bảng liệt kê các nguồn) và `LineChart` chênh lệch SJC − vàng thế giới theo ngày (`goldPremiumHistory` trong `lib/data/vietnam.ts`: giá SJC cuối mỗi ngày giờ Hà Nội so với `GC=F` × `USDVND=X` × `OZ_PER_LUONG` đang hiệu lực ngày đó, triệu ₫/lượng). Giá SJC chỉ có từ 31/10/2026 (vang.today không có lịch sử) nên biểu đồ dài dần | `sjc`, `yahoo` |
| Tỷ giá | `VnBank` → `LineChart` giá một đô ở ba nơi theo ngày (`dollarHistory`: Yahoo liên ngân hàng, Vietcombank bán ra, USDT P2P; bắt đầu từ ngày đầu tiên có giá Vietcombank hoặc P2P), đường đứt là trần biên độ (tỷ giá trung tâm × 1,05, `ChartSeries.dashed`), dòng tỷ giá trung tâm và biên độ kèm khoảng cách từ Vietcombank bán ra tới trần, dòng chênh P2P − Vietcombank, và `VcbTable` | `vcb`, `yahoo`, `binance`, `sbvrate` |
| Tin Việt Nam | `VnNews` → `NewsList` như trang tổng quan (3 thẻ ảnh lớn, chip chủ đề, ảnh nhỏ). `getVietnamNews`: tin 3 ngày có region `vietnam` từ mọi báo trừ báo chuyên mục (VnExpress trong nước và báo nước ngoài được AI gắn `vietnam`), tối đa 60 tin. Danh sách chỉ có một vùng nên `NewsList` ẩn hàng chip vùng và đưa chip "Tất cả" sang hàng chủ đề. Góc Việt Nam ở trang tổng quan vẫn dùng `VnNewsList` (6 tiêu đề, cùng điều kiện lọc) | `rss`, `translate` |
| Lịch thị trường Việt Nam | `CalendarBody` với `days=45`, `kinds=["vn","fomc"]`: ngày đáo hạn VN30F (thứ Năm thứ ba, `nthWeekday`; trùng ngày nghỉ thì `vnTradingDayOnOrBefore` lùi về phiên liền trước theo `VN_MARKET_HOLIDAYS` trong `config/vietnam.ts`, khai tay từng năm vì Chính phủ quyết định ngày nghỉ bù), ngày Cục Thống kê công bố số liệu tháng (`GSO_RELEASE_DAY`: ngày 3 từ báo cáo tháng 3/2026, trước đó ngày 6; tháng cuối quý ghi kèm GDP quý, không xét ngày lễ) và các đợt FTSE đưa Việt Nam vào nhóm mới nổi (`FTSE_VN_TRANCHES`, ngày hiệu lực theo FAQ của FTSE Russell v1.3, từ 2026-12-01) do `vnMarketDates` tính; cộng họp FOMC | `calendar` |
| Giá xăng dầu | `VnFuel`: bảng giá vùng 1, vùng 2 (kind `fuel_vn`), thời điểm điều chỉnh gần nhất, mũi tên mức đổi ở kỳ gần nhất (đỏ = tăng) | `petrolimex` |
| Thiên tai gần Việt Nam | `VnHazards` (`vnHazards`): sự kiện 14 ngày của bản đồ, bỏ GDELT; bão lấy trong khung 0–30°B, 100–135°Đ (`VN_STORM_BOX`), loại khác trong 5–25°B, 100–118°Đ (`VN_HAZARD_BOX`); xếp theo khoảng cách tới Hà Nội, Đà Nẵng hoặc TP.HCM gần nhất. Không có gì thì in một câu "không có", không phải ô trống | `gdacs`, `eonet`, `usgs` |
| Người Việt đang tìm và đọc gì | `VnTrending` (`vnTrending`): ba cột 12 dòng. Google: từ khoá (`gtrends_vn`), số lượt tìm Google công bố kèm `+`, dòng dưới là bài báo đầu tiên và tên báo. VnExpress: bài đọc nhiều 24 giờ (`vne_top`), chuyên mục và thời gian đăng. Wikipedia: `wiki_vi` đã lọc bài tăng đột biến (LLDD 02 §5.1). Mỗi cột có một dòng ghi chú cách xếp hạng | `gtrends`, `vnexpress`, `wikipedia` |

Các series Việt Nam mới nằm trong `SERIES` nên cũng vào bộ dò "chỉ số nổi bật" (`lib/signals/notable.ts`) của trang tổng quan, ví dụ CPI vượt 4,5%.

## 3d. Trang Công nghệ (`app/[lang]/tech/page.tsx`, `components/panels/TechPanels.tsx`)

Cùng TopBar, Ticker, lưới và `AutoRefresh` với dashboard. Bảng cổ phiếu đọc qua `getTechStocks()` (`lib/queries-tech.ts`, bọc `cache()`), phần tính toán ở `techStockRows` (`lib/data/tech.ts`, không phụ thuộc Next nên test được trên `:memory:`). Các panel còn lại đọc `getItems` theo `kind` và `getTechNews`. Danh sách HN (`HnList`, `WorldPanels.tsx`) và lưới tin có ảnh (`NewsGrid.tsx`) dùng chung với panel Trending và trang crypto.

```
Hàng 1  Cổ phiếu công nghệ [xl:8]        │ cột [xl:4]: Dịch vụ nào đang trục trặc? + Dân lập trình đang đọc gì
        Công nghệ tuần này [xl:12] (AI, mỗi tuần một lần)
        Quỹ lớn mua gì, bán gì [xl:12]: 4 ô số │ Mua nhiều nhất │ Bán nhiều nhất (2 cột từ lg)
Hàng 2  Model AI mới [xl:7]              │ Nghiên cứu AI [xl:5]
        Model AI: chất lượng so với giá [xl:8] │ Lượng tính toán huấn luyện [xl:4]
        Chuỗi phần cứng AI Đài Loan [xl:7] │ Tuyển dụng công nghệ [xl:5]
        Lượt tải thư viện [xl:7]           │ Phiên bản và hết hỗ trợ [xl:5]
Hàng 3  Lỗ hổng đang bị khai thác [xl:8] (2 cột từ md) │ Hãng nào đang bị nhắm [xl:4]
        Không gian [xl:12]: Kp │ lịch phóng
Hàng 4  Tin công nghệ [xl:12] (2 cột từ md)
```

| Panel | Component | `sources` |
|---|---|---|
| Cổ phiếu công nghệ | `TechMarkets`: tile Nasdaq và SOX (`TECH_SIGNS`, mở `TileDetail`); dòng tổng vốn hoá và số mã tăng của 8 Big Tech Mỹ; tab Bảng: 20 mã theo 4 nhóm (`TECH_GROUPS`: Big Tech Mỹ, chuỗi bán dẫn, châu Á, Việt Nam): giá theo đồng tiền của sàn, % hôm nay, 30 ngày, từ đầu năm, vốn hoá quy USD, sparkline 1 năm (dưới `sm` chỉ còn tên, giá, hôm nay); tab Bản đồ: `Treemap` diện tích theo vốn hoá USD, màu theo % phiên (bước 0,5/1,5/3%) | `yahoo` |
| Dịch vụ nào đang trục trặc? | `StatusBoard`: 8 ô (chấm màu trạng thái kèm nhãn chữ, mở trang trạng thái), dòng tổng "N/8 dịch vụ đang báo sự cố", tối đa 6 sự cố đang mở xếp theo mức độ (vùng, giai đoạn, "từ ngày"). Sự cố mở quá 14 ngày (`LONG_INCIDENT_DAYS`) được tách ra (`splitStatus` trong `lib/data/tech.ts`): không tính vào mức của ô và dòng tổng, ô ghi "+N sự cố kéo dài", danh sách nằm trong `<details>` cuối panel. Mức chỉ hạ khi sự cố kéo dài là thứ duy nhất giải thích nó; chỉ báo của trang trạng thái nặng hơn mọi sự cố thì vẫn giữ. Dịch vụ không đọc được hiện chấm xám và "Không đọc được trang trạng thái" | `cloudstatus` |
| Dân lập trình đang đọc gì | `TechHn` → `Tabs` Hacker News / Lobsters, mỗi tab một `HnList` 15 tin (Lobsters đổi sang cùng dạng: điểm, số bình luận, trang thảo luận). Danh sách đặt `absolute inset-0` trong một khung `flex-1`, nên không góp chiều cao: nó lấp phần bảng cổ phiếu bên cạnh để lại và tự cuộn (tối thiểu 320px khi xếp một cột) | `hackernews`, `lobsters` |
| Model AI mới | `NewModels`: dòng tổng (số model 30 ngày, số mở trọng số), bảng tên + hãng + nhãn "mở", ngày lên, giá vào/ra (USD/1 triệu token, "Miễn phí" khi cả hai bằng 0), ngữ cảnh (128K, 1M); cao tối đa 420px, cuộn | `openrouter` |
| Nghiên cứu AI | `AiResearch`: `Tabs` Bài nghiên cứu (tiêu đề đã dịch, tooltip là tiêu đề gốc, lượt bình chọn, tổ chức hoặc tác giả, GitHub) / Model đang hot (task, lượt thích, lượt tải) | `huggingface`, `translate` |
| Công nghệ tuần này | `TechNoteBody` → `WeeklyNote` (dùng chung với `MacroNoteBody`): nhận định tuần do `technote` viết; chưa có thì một câu giải thích (chưa đến lượt hoặc thiếu `AI_API_KEY`) | `technote` |
| Quỹ lớn mua gì, bán gì | `FundMovesBody` → `FundView` (một tab mỗi quỹ khi `FUNDS_13F` có nhiều quỹ): dòng đầu tên quỹ, quý, ngày danh mục, ngày nộp, link báo cáo trên SEC; 4 ô: danh mục (USD, số mã), mua vào (USD, số mã mới, số mã mua thêm), bán ra (USD, số mã bán hết, số mã bán bớt), vòng quay = min(mua, bán) / danh mục bình quân hai quý; hai bảng `MovesTable` 15 dòng Mua nhiều nhất / Bán nhiều nhất: mã (link Yahoo, tên nhỏ bên cạnh, nhãn Put/Call), số cổ phiếu thay đổi (nhãn "Mới"/"Bán hết", còn lại %; dưới −99% ghi một số lẻ để không đọc nhầm thành bán hết; dấu * khi đã điều chỉnh chia tách), giá trị (thay đổi × giá cuối quý), tỷ trọng hiện tại, % giá từ cuối quý đến nay (trống với mã đã bán hết); dòng 10 mã nắm giữ lớn nhất; chú thích: kiểu quỹ (`style` trong config), giới hạn của 13F, hạn nộp báo cáo quý tới (cuối quý sau + 45 ngày) | `sec13f` |
| Model AI: chất lượng so với giá | `AiValueBody` → `QuadrantScatter` với trục x logarit (`AxisSpec.log`, `logAxis`: hai đầu là mốc 1 hoặc 3 × 10ⁿ gần nhất): tối đa 60 model điểm cao nhất (kind `ai_value`, mỗi dòng model một bản mới nhất), x = giá gộp $/triệu token, y = điểm Arena, chia bốn góc tại trung vị, góc "đắt so với điểm" tô đỏ nhạt; xanh = đóng trọng số, cam = mở; dòng trên ghi 3 model rẻ nhất trong nửa điểm cao; dòng dưới hình nêu tối đa 6 model mới lên OpenRouter mà LMArena chưa chấm (kind `ai_value_new`) | `arena` |
| Lượng tính toán huấn luyện | `ComputeBody`: dòng tốc độ tăng của các lần huấn luyện tiên phong, 12 lần lớn nhất (model, tổ chức, tháng, FLOP dạng "9,4 × 10²⁶") với thanh tuyến tính so với lần lớn nhất | `epoch` |
| Chuỗi phần cứng AI Đài Loan | `TwRevenueBody`: bảng 7 công ty (`TW_REVENUE`, kèm vai trò), doanh thu tháng (tỷ Đài tệ), so tháng trước, so cùng kỳ, luỹ kế năm; công ty chưa có tháng mới nhất ghi kèm tháng của nó | `twse` |
| Tuyển dụng công nghệ | `TechJobsBody`: tile `TECH_JOBS` (tin tuyển lập trình viên Indeed, sản lượng bán dẫn Mỹ so cùng kỳ, tin tuyển "Who is hiring?" của HN theo tháng đã kết thúc), dòng so tin tuyển lập trình viên với mọi ngành (`getAllPostings`, FRED `IHLIDXUS`) | `fred`, `hnhiring` |
| Lượt tải thư viện | `PackagesBody` (`packageRows` trong `lib/data/tech.ts`): ba nhóm (framework web, SDK AI npm, thư viện AI PyPI), lượt tải tuần trọn gần nhất, % so với 4 và 12 tuần trước, sparkline 26 tuần | `pkgtrends` |
| Phiên bản và hết hỗ trợ | `EolBody`: mỗi sản phẩm một dòng: bản mới nhất và ngày phát hành, dòng còn hỗ trợ sắp hết hạn sớm nhất và số ngày còn lại (đỏ đậm khi ≤ 30 ngày) | `eol` |
| Lỗ hổng đang bị khai thác | `ExploitedVulns`: dòng tổng (số lỗ hổng 30 ngày, số dùng trong ransomware); mỗi dòng: ngày thêm, hãng + sản phẩm, nhãn Ransomware, tên lỗi (bỏ phần hãng/sản phẩm lặp lại), CVE (link NVD), hạn vá | `kev` |
| Hãng nào đang bị nhắm | `KevVendorsBody`: `Tabs` 90 ngày / 1 năm, mỗi tab một `BarList` (chế độ `single`) 12 hãng có nhiều lỗ hổng được thêm nhất (`items` `kev_vendors`), dòng trên ghi tổng và tỷ trọng ba hãng đầu; title mỗi thanh ghi số dùng trong ransomware | `kev` |
| Không gian | `SpaceBody`: Kp hiện tại và cao nhất 3 ngày tới (yên tĩnh, hoạt động, G1–G5), cột Kp mỗi 3 giờ của 4 ngày qua và dự báo (cột dự báo nhạt; xanh dưới Kp 5, vàng G1–G2, đỏ từ G3; vạch đứt ở Kp 5 và 7); bên phải 6 vụ phóng sắp tới (kind `launch`, dùng chung với lịch trang chủ) | `spaceweather`, `launches` |
| Tin công nghệ | `TechNewsBody` → `NewsGrid` (`getTechNews`, 30 tin) | `rss`, `translate` |

Màu trạng thái dịch vụ: bình thường `good`, bảo trì `s1`, gián đoạn nhẹ hoặc chưa rõ mức `warning`, gián đoạn lớn `serious`, sự cố nghiêm trọng `critical`; chữ nhãn luôn đi kèm nên không chỉ dựa vào màu.

## 4. Mẫu Panel (`components/ui/Panel.tsx`)

```tsx
<Panel lang title subtitle sources={["fred"]} className actions?>
  <YieldCurveContent lang={lang} />   {/* async server component */}
</Panel>
```

- **Khung tĩnh** (thuộc static shell): `<section>` bo góc, viền `border-line`, nền `bg-surface`, tiêu đề `h2` và subtitle.
- **Dòng trạng thái** (`PanelStatusLine`, nằm trong `<Suspense fallback={null}>`) gọi `getPanelStatus(sources)`:
  - Thiếu key và chưa từng chạy được → hiện chip "Cần API key", tooltip liệt kê các env còn thiếu. Với nguồn `needsAi`, tooltip là `AI_ENV_HINT` = "AI_API_KEY (Gemini or Claude)", tính từ `aiStatus()`.
  - Có `lastOk` → hiện "Cập nhật HH:MM" (giờ Asia/Ho_Chi_Minh), trước đó là chấm `bg-good` khi dữ liệu còn mới; khi cũ hoặc lỗi thì chấm này thay bằng nhãn "Dữ liệu cũ"/"Lỗi nguồn" có chấm `bg-warning`.
  - Panel stale khi có nguồn mà `now − last_ok > 3 × intervalMs`, **hoặc** lần chạy gần nhất lỗi (`ok = 0`). Khi đó hiện chip gồm chấm `bg-warning` và nhãn "Lỗi nguồn" hoặc "Dữ liệu cũ", tooltip liệt kê `source: error`. Trạng thái không bao giờ chỉ thể hiện bằng màu.
  - Không stale nhưng có nguồn chạy được một phần (`partial`: `ok = 1` mà `error` có ghi chú, LLDD 03 §2.2, từ 2026-12-01) → chấm `bg-warning` thay cho chấm xanh, `aria-label` "Thiếu một phần" (`common.partial`), tooltip `source (thiếu một phần): ghi chú`. Không thành chip có chữ: thiếu một trong 62 series FRED thường không nằm trên panel đang xem.
- **Thân panel** nằm trong `<Suspense fallback={<PanelSkeleton/>}>`. `EmptyState` hiện khi không có dữ liệu.
- **Lỗi trong thân panel** dừng ở panel đó: `Panel` bọc `Suspense` bằng `PanelBoundary` (`components/ui/PanelBoundary.tsx`, client, tạo bằng `catchError` của `next/error`), hiện `common.panelError` và nút `common.retry`. Trước 2026-11-30 ứng dụng không có error boundary nào: một panel đọc phải blob JSON sai hình (worker cũ, dòng sửa tay) là cả trang thành màn hình lỗi của Next.

## 5. Query layer (`lib/queries.ts`, `lib/data/series.ts`)

- Mọi hàm đọc đều `async` và **gọi `await connection()` trước** truy vấn SQL đồng bộ. Lý do: bật Cache Components thì truy vấn đồng bộ sẽ bị đóng băng vào static shell (xem [HLDD ADR-05](../HLDD/HLDD.md#adr-05--cache-components-connection-và-suspense)).
- `lib/data/series.ts` chứa các hàm SQL thuần dùng chung cho UI và worker: `getPoints`, `getLastPoints`, `getTile` (quote trực tiếp được ưu tiên hơn điểm quan sát cuối), `getDetailPoints`, `getWatchlistKeys`.
- Các hàm trong `lib/queries.ts`:

| Hàm | Trả về |
|---|---|
| `getPanelStatus(ids)` | `{ lastOk, stale, failing[], missingKey[] }` |
| `getTiles(keys)` | KPI tile: giá trị, thay đổi, sparkline 30 ngày, biên độ 1 năm (`range`, có thể vắng). **CPI** được đổi sang lạm phát so cùng kỳ (YoY) |
| `getYieldCurve()` | 11 kỳ hạn × (mới nhất, 1 tháng trước, 1 năm trước) |
| `getCountryMacro(lang)` | Lạm phát/tăng trưởng IMF năm hiện tại + lãi suất BIS mới nhất, cho 9 nước có cờ `overview` |
| `getHistory(ids, days)` | Lịch sử cho small multiples |
| `getRegime()` | Kết quả Risk Regime ([LLDD 06](06-risk-regime.md)), qua `regimeFromDb` (`lib/data/regime.ts`). Giữ trong bộ nhớ tối đa 1 phút khi chưa series nào được ghi (`memoView`: so `MAX(series.updated_at)`); `getThemes` cũng vậy. Mỗi lần tính mất khoảng 20 ms và 25 ms, trước đây ở mọi lần tải của cả 5 trang |
| `getTicker()` | Mọi quote cho dải ticker |
| `getMapEvents(lang)` | Sự kiện 14 ngày, gán nhóm `quake` / `hazard` / `news`. Đọc hai lần: mọi nguồn trừ GDELT (tối đa 600) và GDELT (500 mới nhất); chung một `LIMIT 600` thì riêng GDELT (674 điểm trong một ngày, 30/11/2026) đã đẩy hết cháy rừng và 68/93 trận động đất ra ngoài |
| `getNews(lang, limit)` | Tin 3 ngày, gộp theo `title_key` (kèm danh sách "cùng tin"); 120 chuyện mới nhất. Đọc và gộp một lần mỗi request (`cache`) từ 600 bài mới nhất, dùng chung với `getNewsDay(lang)` |
| `getNewsDay(lang)` | Cùng danh sách, không cắt 120, cho tab "Tin nổi bật" xếp theo số báo đưa tin trong 24 giờ: 120 chuyện chỉ lùi được 14 giờ ngày 30/11/2026 (173 chuyện trong 24 giờ) |
| `getLatestBrief(lang)` | Brief mới nhất, có key hay không, thời điểm đã yêu cầu viết lại |
| `getVietnam(lang)` | Dữ liệu panel Việt Nam |
| `getItems(kind, lang)` | Snapshot list theo `kind`, ưu tiên `title_vi` khi locale `vi` |
| `getCalendar(lang, days)` | Lịch đã gộp (xem §3) |
| `getEnv(lang)` | CO₂, GISTEMP, AQI, WHO |
| `getWatchlist()` | Danh sách `SeriesKey` đã ghim (lọc qua `isSeriesKey`) |
| `requestNow()` | `Date.now()` theo từng request, dùng cho nhãn "x phút trước" (tránh gọi hàm không thuần trong lúc render) |

- Đơn vị hiển thị: Claims dùng số thô (ngưỡng 260 000 / 300 000); bảng cân đối Fed hiển thị theo nghìn tỷ USD (`$T`, FRED đơn vị triệu ÷ 1e6).

### 5.1 Route handlers (ghi/đọc nhỏ từ client)

| Route | Hành vi |
|---|---|
| `POST /api/brief` | Chỉ ghi cờ `kv['brief:force']`. Worker thấy cờ ở tick kế tiếp và viết brief (tối đa một lần mỗi 10 phút); web không gọi AI |
| `GET /api/series/[key]?days=` | Lịch sử một `SeriesKey` (7–3650 ngày, mặc định 730) cho hộp thoại chi tiết; khóa lạ → 404. Khóa kiểm bằng `isSeriesKey` (`config/series.ts`: chuỗi và là khóa riêng của `SERIES`); `key in SERIES` từng nhận cả `constructor`, ghim qua API thì trang Tổng quan lỗi ở mọi lần tải |
| `POST /api/watchlist` `{ key, on }` | Ghim/bỏ ghim một `SeriesKey` vào bảng `watchlist` (cột `series_id` lưu `SeriesKey`) |

Hai route `POST` trả 403 cho request mà trình duyệt đánh dấu là từ origin khác (`Sec-Fetch-Site` khác `same-origin`/`none`, hoặc `Origin` khác host), xem `lib/same-origin.ts`. Next.js không chống CSRF cho route handler và ứng dụng không có đăng nhập, nên nếu thiếu bước này thì bất kỳ trang nào đang mở cũng gửi được `POST` tới localhost. Request không có hai header đó (curl, script trên máy) vẫn được nhận.

Kiểu dữ liệu brief dùng chung nằm ở `lib/ai/brief-shared.ts`, cấu hình AI ở `lib/ai/config.ts`. Cả hai không import SDK, nên bundle web không kéo theo `@google/genai` hay `@anthropic-ai/sdk`. `getLatestBrief` trả `hasKey = isAiConfigured()`. Khi chưa cấu hình, panel Brief hiện hướng dẫn đặt `AI_API_KEY` (Gemini hoặc Claude). Chân panel Brief ghi tên model thật mà provider trả về, ví dụ `gemini-3.8-flash`.

## 6. Client components

| Component | Hành vi |
|---|---|
| `MarketClocks` | Giờ địa phương của LA (America/Los_Angeles, chỉ hiện giờ vì bờ Tây Mỹ không có sàn lớn) và trạng thái `open` / `break` / `closed` của NY (America/New_York 09:30–16:00), LDN (Europe/London 08:00–16:30), HCM (Asia/Ho_Chi_Minh 09:00–11:30, 13:00–14:45), SHA (Asia/Shanghai 09:30–11:30, 13:00–15:00), SEL (Asia/Seoul, KRX 09:00–15:30, không nghỉ trưa; cùng UTC+9 với Tokyo nên đứng trước vì ở phía tây), TYO (Asia/Tokyo 09:00–11:30, 12:30–15:30), MEL (Australia/Melbourne, chung múi giờ với Sydney nên dùng giờ ASX 10:00–16:00). Xếp từ trái sang phải theo UTC offset tăng dần; thứ tự này giữ nguyên quanh năm dù có giờ mùa hè. Chỉ Thứ 2–Thứ 6, chưa tính ngày lễ. Rê chuột vào mã hiện tên thành phố và sàn. Đồng hồ là một external store 30 giây đọc qua `useSyncExternalStore`; snapshot phía server là `null` nên khung tĩnh hiện `--:--`. Không có `setState` trong effect |
| `ThemeToggle` | Một nút icon hiện theme đang dùng; mỗi lần bấm chuyển vòng sáng → tối → Anthropic. Đọc theme qua `useThemeName()` (`lib/use-theme.ts`: `useSyncExternalStore` + `MutationObserver` trên `<html data-theme>`); click thì đổi `data-theme` và lưu `localStorage.theme`. `aria-label` ghi theme hiện tại, `title` ghi theme kế tiếp |
| `LangSwitch` | Một link hiện mã ngôn ngữ đang dùng (`VI`/`EN`), trỏ sang ngôn ngữ còn lại và giữ nguyên trang; khi click ghi cookie `lang` (1 năm) để proxy nhớ lựa chọn; nhãn `topbar.switchLang` |
| `AutoRefresh` | Gọi `router.refresh()` mỗi 60 giây khi tab đang hiện, và gọi ngay khi tab hiện lại |
| `WhatsNewList` | Lọc nhật ký thay đổi theo mốc lần xem trước trong `localStorage['wh:visit']` (§3, Hàng 0). External store đọc qua `useSyncExternalStore`, nghe `visibilitychange` để ghi lúc tab bị ẩn và dời mốc khi quay lại sau hơn 30 phút; snapshot phía server là `null`. Thời gian tương đối tính theo giờ server của lần render (trang tự làm mới mỗi phút), không gọi `Date.now()` khi render |
| `Ticker` (server) | Hai bản sao danh sách trượt ngang với CSS `@keyframes ticker` 90 giây; dừng khi rê chuột; tắt khi `prefers-reduced-motion` |
| `RegimeBadge` (server) | `<details>` hiện nhãn regime, thêm dấu "!" khi có cảnh báo phân kỳ tín dụng; mở ra thấy cảnh báo, điểm và ngày bắt đầu trạng thái, giá trị gốc · ngày · z của từng thành phần, quy tắc (LLDD 06 §6) |
| `Tabs` | Tab phía client bọc các pane đã render ở server (dùng cho Trending) |
| `NewsList` | Lọc theo region rồi topic (chip có `aria-pressed`), hiện tối đa 40 tin, "x phút trước" tính từ `now` do server truyền vào. Trên cùng là tối đa 3 thẻ ảnh lớn (`pickFeatured`): trong 15 tin đầu, lấy tin có ảnh được nhiều báo đưa nhất (`alsoIn`), hòa thì lấy tin mới hơn. Các tin còn lại có ảnh nhỏ bên phải. Khi gộp cùng câu chuyện, tin thiếu ảnh mượn ảnh của bản ở báo khác. Tin crypto (`CryptoNewsBody`) cũng có ảnh nhỏ. Gộp hai bước trong `readNews`: tiêu đề trùng hệt (`title_key`) rồi `clusterStories` (`lib/data/news.ts`) gộp tiêu đề khác chữ cùng chuyện, so trên tiêu đề đã dịch sang ngôn ngữ đang xem: ít nhất 2 từ chung (bỏ stopword en/vi) và tổng trọng số hiếm (idf) của từ chung ≥ 35% trọng số của tiêu đề ngắn hơn (`SAME_STORY`). Tin giữ lại là tin mới nhất của cụm; các tiêu đề bị gộp nằm sau nút "+N bài cùng chuyện" (`Related`, dùng cả ở `NewsGrid`) vì cách so từ vẫn có thể gộp nhầm hai sự kiện giống nhau |
| `MapView` | Xem §9 |
| `BriefRefresh` | POST `/api/brief`, rồi `router.refresh()`; hiện "Đã yêu cầu…" khi đang chờ |
| `TileDetail` | Bọc KPI tile thành nút; mở `<dialog>` với lịch sử 3T/1N/2N/5N tải từ `/api/series/[key]`, và nút ghim/bỏ ghim (POST `/api/watchlist`). Series đã ghim hiện ở hàng "Bạn đã ghim" dưới Vital Signs |
| `LineChart` | Recharts, nhận dữ liệu đã serialize; có nút chuyển sang **chế độ xem bảng**. `area` tô mờ dưới series đầu; `zones` vẽ dải "Lưu ý"/"Nguy hiểm" theo `Threshold` của series |
| `DumbbellChart` | HTML/CSS thuần (client): mỗi thực thể một hàng, hai chấm trên cùng trục, đường nối giữa hai chấm; cột phải ghi hiệu b − a. Rê chuột hoặc focus bàn phím hiện tooltip, có chế độ xem bảng |
| `Sparkline` (server) | SVG thuần: đường màu `--muted` trên lớp tô gradient, điểm cuối chấm `--s1`. Với chart giá (`trend`: series có `price: true` trong `config/series.ts`, và cột 7 ngày của Top coin) thì đường, lớp tô và chấm cuối lấy màu xu hướng: cuối khung cao hơn đầu khung là `--up` (xanh), thấp hơn là `--down` (đỏ), đi ngang giữ màu mặc định. `TileDetail` dùng cùng quy tắc (`trendColor`) cho biểu đồ lịch sử theo khung thời gian đang chọn. `fluid` giãn theo bề rộng thẻ (`preserveAspectRatio="none"` + `vector-effect: non-scaling-stroke`), chấm cuối là phần tử HTML để luôn tròn |

## 7. Đặc tả biểu đồ (Recharts, theo phương pháp dataviz)

- **Chọn dạng biểu đồ:**
  - Một con số quan trọng → KPI tile, không vẽ chart.
  - Diễn biến theo thời gian → line chart.
  - So sánh hai thước đo cùng đơn vị giữa các quốc gia → dumbbell (lạm phát vs lãi suất): độ dài đường nối chính là lãi suất thực, hàng xếp theo lãi suất thực giảm dần, cột phải ghi số. Việt Nam (BIS không công bố lãi suất) chỉ có một chấm, nằm cuối.
  - Nhiều thước đo khác đơn vị → small multiples (panel Căng thẳng), không gộp trục.
  - Xếp hạng một thước đo giữa nhiều thực thể → `BarList` (`components/charts/BarList.tsx`): HTML render ở server, thanh mọc từ 0 (âm sang trái), đầu thanh phía dữ liệu bo 4px, số in ở cột phải; ba chế độ màu `sign` (xanh/đỏ theo dấu), `highlight` (thực thể đang nói tới màu `s1`, còn lại xám), `single` (đếm). Nhãn trục dùng `fmtAxisPct` (dấu trừ thật, không dấu cộng).
  - Phần của tổng thể kèm biến động → `Treemap` (`components/charts/Treemap.tsx`, bố cục squarified ở `lib/treemap.ts`, tính ở server cho một tỷ lệ khung cố định): diện tích theo vốn hoá, nền phân kỳ `up`/`down` 3 bước (20/40/65%) quanh xám `surface-2`, viền 1px màu surface làm khe 2px; nhãn chỉ hiện khi ô đủ rộng; chú giải 7 ô dưới bản đồ, ngưỡng từng bước ghi trong chú thích.
  - Hai thước đo của cùng thực thể, cần đọc theo vùng → `QuadrantScatter` (`components/charts/QuadrantScatter.tsx`, client): chấm và nhãn là HTML đặt theo % của khung nên chữ giữ cỡ thật ở mọi bề rộng; 4 góc có tên, một góc rủi ro tô `critical` 7%; nhãn đặt tham lam phải → trái → trên → dưới theo bề rộng đo bằng `ResizeObserver` (`placeLabels`), không chỗ thì bỏ nhãn (chấm vẫn có `aria-label` và tooltip); đuôi lịch sử chỉ vẽ cho nước đang rê chuột. Hai nhóm màu `s1`/`s2` (phát triển / mới nổi) có legend.
- **Nét vẽ:**
  - Line 2px, đầu và chỗ nối bo tròn.
  - Area fill khoảng 10% opacity.
  - Grid và trục là hairline 1px, nét liền, màu `--grid` / `--axis`.
  - Marker tối thiểu 8px, có viền 2px màu surface.
- **Tương tác:**
  - Line/area có crosshair dọc và một tooltip liệt kê **mọi series** tại điểm X đó; giá trị in đậm trước tên series.
  - Dumbbell có tooltip riêng cho từng hàng (cả khi focus bằng bàn phím).
- **Nhận diện:**
  - Từ 2 series trở lên luôn có legend; nếu ≤ 4 series thì thêm nhãn trực tiếp ở cuối đường.
  - Màu series cố định theo thực thể, không theo thứ hạng.
- **Không dùng biểu đồ hai trục tung.** Hai đơn vị khác nhau thì tách 2 chart hoặc quy về cùng gốc (index).
- **Chữ** dùng token ink (`text-ink`, `text-ink-2`, `text-muted`), không dùng màu series.
- **KPI tile** gồm `label` · `value` và `delta` cùng một dòng (delta có dấu, giá: %, lợi suất/spread: bp; màu = hướng × "tăng là tốt hay xấu", ví dụ VIX tăng = `--down`) · sparkline 30 ngày giãn hết bề rộng thẻ · **thanh biên độ 1 năm** (`RangeBar`: nhãn "1N"/"1Y", thấp và cao 1 năm, chấm `--s1` ở vị trí hiện tại) · trạng thái ngưỡng (chấm + nhãn "Lưu ý"/"Nguy hiểm", viền `warning`/`critical`). Thanh biên độ chỉ hiện khi lịch sử dài ≥ 300 ngày (`yearRange` trong `lib/data/series.ts`); CPI dùng 12 tháng YoY gần nhất.
- **Dải ngưỡng** (panel Căng thẳng): `ReferenceArea` màu `--warning` (từ `warn` tới `crit`) và `--critical` (vượt `crit`), 10% opacity, `ifOverflow="hidden"`; dải mở được cho cạnh xa tính từ dữ liệu, vì Recharts hiểu cạnh bỏ trống là đáy trục. Đường `warn` màu `--warning`. Chú thích dưới panel ghi tên hai dải bằng chữ.
- **Chế độ xem bảng:** mọi `LineChart`/`DumbbellChart`/`QuadrantScatter` có nút "Bảng"/"Biểu đồ". `BarList` in sẵn số cạnh từng thanh; `Treemap` có bảng tương ứng ở tab hoặc panel bên cạnh (Top coin, bảng cổ phiếu).
- **Đường bậc thang:** `ChartSeries.step` vẽ `stepAfter` cho lãi suất do quyết định đặt ra (không nội suy cong giữa hai lần điều chỉnh).

## 8. Token màu (`app/globals.css`)

| Token | Sáng | Tối | Dùng cho |
|---|---|---|---|
| `--page` / `--surface` / `--surface-2` | `#f2f1ed` / `#ffffff` / `#f3f2ee` | `#0d0d0d` / `#1a1a19` / `#232321` | Nền trang, nền panel, nền phụ. Nền trang sáng thấp hơn panel một bậc để panel tách khỏi nền; màu series đã chạy lại validator trên mặt `#ffffff` (kết quả như trên `#fcfcfb`) |
| `--ink` / `--ink-2` / `--muted` | `#0b0b0b` / `#52514e` / `#898781` | `#ffffff` / `#c3c2b7` / `#898781` | Chữ chính, chữ phụ, nhãn trục |
| `--grid` / `--axis` / `--border` | `#e1e0d9` / `#c3c2b7` / `rgba(11,11,11,.1)` | `#2c2c2a` / `#383835` / `rgba(255,255,255,.1)` | Lưới, trục, viền |
| `--up` / `--down` | `#006300` / `#c0302f` | `#0ca30c` / `#ef6b6b` | Chữ delta, màu xu hướng của chart giá |
| `--s1`…`--s8` | `#2a78d6 #eb6834 #1baf7a #eda100 #e87ba4 #008300 #4a3aa7 #e34948` | `#3987e5 #d95926 #199e70 #c98500 #d55181 #008300 #9085e9 #e66767` | Màu series theo **thứ tự cố định** |
| `--seq-0`…`--seq-5` | `#e8e7e1` rồi `#f5c4b2 #eb9c7f #df7249 #c94908 #752600` | `#2c2c2a` rồi `#752600 #9f3600 #c94908 #df7249 #f5c4b2` | Dải tuần tự một màu cho heatmap (rủi ro địa chính trị theo nước): bậc 0 xám trung tính cho "bằng hoặc dưới mức thường", 5 bậc cam lấy từ dải lạm phát đã kiểm định của bản đồ tô màu trang Vĩ mô. Chế độ tối chọn bậc riêng: giá trị thấp lùi về nền tối, giá trị cao sáng lên |
| `--good` / `--warning` / `--serious` / `--critical` | `#0ca30c` / `#fab219` / `#ec835a` / `#d03b3b` | giống bên sáng | Trạng thái, luôn kèm biểu tượng và nhãn |
| `--accent` / `--on-accent` | `var(--ink)` / `var(--surface)` | như bên sáng (theo `--ink` tối) | Nút đang chọn: tab điều hướng, ngôn ngữ, theme, tab, bộ lọc tin, khoảng thời gian |
| `--display` | font sans như thân bài | như bên sáng | Logo, tiêu đề panel, tiêu đề Brief (`font-display`) |
| `--elev-1` / `--elev-2` (Tailwind `shadow-card` / `shadow-lift`) | bóng mờ 1–3px / bóng nổi 8–24px | viền sáng `inset` 1px / viền sáng + bóng đen | `shadow-card`: panel, khung tab điều hướng, nút ở thanh trên. `shadow-lift`: ô KPI khi rê chuột, hộp thoại lịch sử, popover Risk Regime |

**Theme thứ ba `anthropic`** (`[data-theme="anthropic"]`): nền giấy ngà ấm (`--page #f0eee6`, `--surface #faf9f5`, `--surface-2 #e8e6dc`), chữ `#141413` / `#3d3d3a` / `#73726c`, accent đất nung `#b4532f` (chữ trắng đạt 4,98:1), tiêu đề serif (`ui-serif, Georgia…`). Màu series và màu trạng thái giữ nguyên bảng sáng đã kiểm định. Đây là theme sáng: `useTheme()` trả `light` (bản đồ dùng `positron`), còn `useThemeName()` trả tên đầy đủ. `ThemeToggle` là một nút chuyển vòng qua ba theme, lưu vào `localStorage.theme`.

- Token được map sang Tailwind qua `@theme inline` (`bg-surface`, `text-ink-2`, `bg-s1`…).
- Biến thể `dark:` dùng `[data-theme="dark"]`. Media query `prefers-color-scheme` là phương án dự phòng khi không có JS, và bỏ qua cả `light` lẫn `anthropic`.
- Font: `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`. Lớp `.tabular` dùng cho cột số và trục.

## 9. Bản đồ (`components/panels/MapView.tsx`)

Style nền, khung thế giới và `tuneLabels` nằm trong `components/panels/map-style.ts`, dùng chung với bản đồ tô màu của trang Vĩ mô (§3b).

- MapLibre GL qua `react-map-gl/maplibre`, tile vector OpenFreeMap (không cần key): style `positron` khi sáng, `dark` khi tối, theo `useMountedTheme()`. `styleDiffing={false}` để đổi theme là tải lại style đầy đủ (phát `style.load`).
- **Chỉ tạo bản đồ sau hydrate** (2026-12-01): lúc hydrate, `useSyncExternalStore` trả giá trị của server ("light", "globe"), nên bản đồ tạo lúc đó tải nền sáng rồi tải lại toàn bộ style ở chế độ tối. `useMountedTheme()` trả `null` cho tới khi hydrate xong; `MapView` và `WorldChoropleth` chỉ render `<Map>` khi đã có giá trị (khung giữ nguyên kích thước).
- **Hai phép chiếu**, nút "Quả cầu | Phẳng" (lưu `localStorage["map-projection"]`, đọc qua `useSyncExternalStore`, server luôn render quả cầu). Phép chiếu **không** truyền qua prop `projection` của react-map-gl: prop này gọi `setProjection` ngay khi đổi, và MapLibre ném "Style is not done loading" nếu style chưa tải xong (xảy ra ngay sau hydrate khi đã lưu "Phẳng", hoặc khi bấm nút lúc đang đổi theme). `trySetProjection` áp nó trong `onLoad`, sau mỗi `style.load` (đổi theme làm mất phép chiếu), và khi nút được bấm; nếu style chưa sẵn sàng thì đợi `style.load`.
  - **Quả cầu** (mặc định): `projection="globe"`, khí quyển qua `sky.atmosphere-blend` (tắt dần từ zoom 4 tới 6), nền ngoài quả cầu là lớp CSS `.wh-space` (bầu trời nhạt ở theme sáng, nền sâu có sao ở theme tối; canvas trong suốt ngoài quả cầu). Mở ở Đông Nam Á (kinh độ 105), zoom tính theo chiều thấp của khung (`globeZoom`). **Tự xoay** 2°/giây theo chiều Trái Đất thật (kinh độ tâm giảm) bằng `requestAnimationFrame` + `jumpTo`; dừng khi con trỏ trong bản đồ (chạy lại sau 3 giây kể từ khi rời), khi đang chọn một sự kiện, khi zoom > 3, khi panel ra khỏi màn hình (`IntersectionObserver`), khi tab ẩn, và không bao giờ chạy khi `prefers-reduced-motion`.
  - **Phẳng**: Mercator, `renderWorldCopies={false}`. Chỉ tắt world copies ở chế độ phẳng: lúc khởi tạo nó kẹp tâm vào một bề rộng thế giới, làm quả cầu mở sai kinh độ.
- **Nhãn nền gọn:** khi style tải xong (`tuneLabels`), mọi lớp chữ chỉ hiện một ngôn ngữ (`name:vi` → `name:en` → `name` ở trang vi; `name:en` → `name` ở trang en) thay vì "Latin\nchữ bản địa", và chỉ tên quốc gia hiện ở mọi mức zoom; thành phố, biển, đường chỉ hiện từ zoom 3.
- **Worker của MapLibre:** MapLibre 6 tìm file worker qua `import.meta.url`, cách này hỏng khi bundle bằng Turbopack ("Worker failed to load"). `scripts/copy-maplibre-worker.mjs` (chạy qua hook `predev`/`prebuild`) chép `maplibre-gl-worker.mjs` vào `public/vendor/`, và `MapView` gọi `setWorkerUrl("/vendor/maplibre-gl-worker.mjs")`. Xem [HLDD ADR-09](../HLDD/HLDD.md#adr-09--tự-phục-vụ-worker-của-maplibre).
- **Tối đa 3 màu phân loại** (bản đồ là ngữ cảnh "all-pairs" nên chỉ 3 slot đầu đạt chuẩn):
  - `quake` (`--s1`): `type = earthquake` (USGS, GDACS EQ, EONET);
  - `hazard` (`--s2`): cyclone, flood, drought, volcano, wildfire, storm, tsunami, landslide, heat;
  - `news` (`--s3`): điểm nóng GDELT (conflict, protest).
- **Hai source GeoJSON:**
  - `news`: điểm nóng GDELT. Ở zoom thấp là các **đốm sáng**, **một hue `--s3`**: quầng `circle-blur: 1` cỡ theo `severity` (số lần GDELT nhắc tới) và một lõi nhỏ là bậc sáng hơn (theme tối) hoặc đậm hơn (theme sáng) của cùng hue. Chỗ nhiều điểm thì quầng chồng lên nhau sáng hơn, nên mật độ vẫn đọc là độ lớn. Không dùng lớp `heatmap`: trên quả cầu, điểm mạnh bị bão hoà thành ô vuông. Từ zoom 3,5 (`NEWS_POINTS_ZOOM`) đốm sáng mờ dần và hiện chấm rê chuột được.
  - `events`: động đất và thiên tai luôn là chấm. `circle-sort-key` đưa cảnh báo đỏ/cam và trận động đất mạnh lên trên, để chúng không bị các chấm yếu che.
- Bán kính: động đất theo độ lớn (4,5 → 4px, 8 → 13px), các loại khác theo `level`. **Mức cảnh báo là vòng viền** màu trạng thái (`red` → `--critical`, `orange` → `--serious`), có chú giải "Cảnh báo cam/đỏ".
- **Độ cũ:** `age` (giờ, tính từ sự kiện mới nhất nên không cần đồng hồ) làm mờ động đất/thiên tai: 0,95 → 0,85 sau 24 giờ → 0,5 sau 7 ngày → 0,3 sau 14 ngày. Cảnh báo đỏ/cam không mờ. Chú giải ghi "Càng mờ càng cũ".
- **Quầng nhấp nháy:** các sự kiện trong `topAlerts` có thêm `Marker` HTML với hai vòng CSS (`.map-pulse`) nở ra lệch pha, màu theo mức cảnh báo (hoặc màu nhóm cho động đất M6+). `opacityWhenCovered={0}` ẩn chúng ở mặt khuất của quả cầu; `pointer-events: none` để rê chuột vẫn trúng lớp chấm. Khi `prefers-reduced-motion` thì là một vòng tĩnh.
- **Khung nhìn ban đầu (phẳng):** `bounds` kinh độ −170…180, vĩ độ −50…72, tự khớp theo kích thước panel. Có nút +/− (`NavigationControl`).
- **Cột "Cảnh báo & động đất lớn"** (`topAlerts`, tối đa 6): cảnh báo đỏ, rồi cam, rồi động đất từ M6 trở lên, mạnh trước. Điểm nóng GDELT không vào danh sách, vì số lần nhắc quá nhiễu để xếp hạng. Mỗi dòng ghi nhãn mức cảnh báo bằng chữ, không chỉ dựa vào màu viền. Bấm vào thì bản đồ `flyTo` tới vị trí đó (zoom ≥ 4,5) và giữ popup. "Toàn cầu" quay về khung nhìn ban đầu của phép chiếu đang dùng và cho quả cầu xoay lại. Khi bật `prefers-reduced-motion` thì chuyển ngay, không có hiệu ứng bay. Ở `lg` cột nằm bên phải bản đồ, nhỏ hơn thì nằm bên dưới.
- Hàng chip lọc theo nhóm (kèm số lượng) phía trên bản đồ, áp dụng cho cả cột cảnh báo. Nút "Danh sách" chuyển sang bảng sự kiện (tương đương chế độ xem bảng).
- Rê chuột hiện popup (chấm màu nhóm, tiêu đề theo locale, mức cảnh báo, thời gian); click mở link nguồn, click chỗ trống thì bỏ chọn. Popup, nút +/− và dòng bản quyền dùng token của dashboard (`.wh-map …` trong `globals.css`), nên theme tối không còn hộp trắng.

## 10. i18n và định dạng

- `messages/en.json` là hình mẫu kiểu (`Dict`). `messages/vi.json` được gán kiểu `Dict`, nên thiếu khóa là lỗi TypeScript.
- Mọi chuỗi giao diện (kể cả `aria-label`, nhãn sản phẩm vàng, tên thành phần Risk Regime, tiêu đề FOMC trong `getCalendar`) lấy từ `getDict(lang)`. Không viết `lang === "vi" ? … : …` hay bảng `{ en, vi }` trong component. Component client nhận chuỗi qua props từ server component.
- `lib/locale.ts` (không import catalog, an toàn cho bundle client; `lib/format.ts` và component client import từ đây) và `lib/i18n.ts` (catalog + `getDict`, `Dict`; export lại mọi thứ của `lib/locale.ts`). Trước 2026-11-30 `lib/format.ts` import `lib/i18n.ts` nên mọi trang gửi cả hai catalog (121 KB) xuống trình duyệt:
  - `locales = ["vi", "en"]`, `defaultLocale = "vi"`;
  - `hasLocale`, `getDict`;
  - `Bi = { en, vi }` + `pick(text, locale)` cho chuỗi song ngữ khai báo trong config;
  - `intlLocale(locale)` trả về `vi-VN` hoặc `en-US`.
- `lib/format.ts` dùng `Intl`: `fmtNumber`, `fmtCompact`, `fmtSigned`, `fmtPct`, `fmtTime` (mặc định Asia/Ho_Chi_Minh), `fmtDate`, `fmtDateTime`, `fmtRelative`.
- Nội dung động: hiện `title_vi` / `title_en` theo locale, không có thì hiện `title` gốc.
