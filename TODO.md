# TODO

Việc đã chốt nhưng để làm sau. Thiết kế chung của trang Vĩ mô ở BRD-21 (`BRD/02-business-requirements.md`) và LLDD 04 §3b.

## Review toàn bộ web (2026-12-01)

Xem cả 5 trang trên dữ liệu thật lúc 13:45 ngày 1/12 (bản sáng, tối, Anthropic, tiếng Anh và màn hình rộng 390px), rồi đối chiếu các chỗ nghi vấn với code và DB. Lượt này chỉ ghi nhận, chưa sửa gì. Không thấy lỗi console, không trang nào tràn ngang, bản tiếng Anh không sót chuỗi tiếng Việt. Thứ tự đề xuất: nhóm A, rồi B, rồi C và D; nhóm E là ý tưởng mới để làm dần.

### A. Số sai hoặc lệch nhau giữa các panel

- [ ] **Chữ "T" mang hai nghĩa trong bản tiếng Việt.** `fmtValue` (`lib/format.ts`) in đơn vị `$T` thành "$6,73T" (nghìn tỷ: bảng cân đối Fed; "$17,1T" thanh khoản NHTW), còn `$B` đi qua `Intl` compact thành "$282 T" (tỷ: stablecoin) và "$5,83 NT". Hai ô cách nhau vài panel đọc lệch nhau 1.000 lần. Hướng: cho `$T` đi cùng đường compact với `$B`. Liên quan: một trang đang có ba kiểu viết tắt, N/Tr/T/NT của `Intl` (lượt xem, khối lượng kèo, vốn hoá), K/M ở COT và đơn xin trợ cấp ("189K", "+3,33M"), và số thô của ForexFactory ("7.44M"). **Cần quyết định** một kiểu cho bản tiếng Việt; đề xuất viết chữ ("282 tỷ $", "2,1 nghìn tỷ $", "291 nghìn") vì ít người đọc quen "N" và "NT".
- [ ] **Dòng AI trên ô chỉ số cũ hơn con số của chính ô đó.** Ô lợi suất thực 10 năm in "2,79% ▲ +6 bp", dòng AI bên dưới viết "giảm xuống 2,73% nhưng vẫn cao". Ghi chú lưu theo (key, basis) (`needsNote`, `lib/ai/insights.ts`); basis vẫn là `crit` nên số mới của FRED (ngày 27/11, về lúc 09:53) không làm ghi chú viết lại, lần chạy 13:46 cũng giữ nguyên. Hướng: lưu `ts` của quan sát lúc viết, có quan sát mới hơn thì viết lại hoặc ẩn dòng; hoặc cấm dòng một câu nhắc mức và hướng, vì ô đã in sẵn. Dòng AI còn dùng dấu chấm thập phân ("+0.19") trong bản tiếng Việt.
- [ ] **EPU theo ngày là nhiễu nhưng được tính là biến động bất thường.** `fred:USEPUINDXD`: 28/11 = 69, 29/11 = 541. Ô in "▲ +683,26%", vào nhóm "Nổi bật" và bảng `changes`, dòng AI tự thêm nguyên nhân ("khi căng thẳng thương mại và địa chính trị bao trùm tin tức"). Hướng: dùng trung bình 7 ngày (thêm tuỳ chọn làm mượt trong `SeriesDef`), hoặc bỏ EPU ngày khỏi quy tắc biến động.
- [ ] **Ô CPI và GDP Việt Nam chậm hơn số Cục Thống kê ngay trên cùng trang.** Ô `vnCpi` (`imf:CPI_M:VNM`) in 5,1% T9/2026, `vnGdp` (`wb:GDP:VNM`) in 8,3% Q2/2026; panel "Số liệu tháng" bên dưới và bảng sức khoẻ trang Vĩ mô đã có 5,09% T10 và 9,95% Q3 (`nso:CPI_YOY`, `nso:GDP_YOY`, qua `office` trong `config/countries.ts`). Thẻ chủ đề Năng lượng và dòng lãi suất thực cũng dùng số cũ. Hướng: ô và biểu đồ lấy số mới hơn giữa hai nguồn, như `freshest` của bảng sức khoẻ.
- [ ] **CPI Mỹ: 3,7% (T9) ở bảng, ≈3,9% (T10) ở ô.** Bảng sức khoẻ, small multiples lạm phát và nhận định tuần dùng OECD/IMF; ô KPI dùng FRED với mốc gốc nội suy. Hướng: đưa số FRED ước tính vào `cpiIds` của Mỹ (`lib/data/macro.ts`) kèm dấu "≈".
- [ ] **Một lần chạy lỗi là panel báo "Lỗi nguồn".** `getPanelStatus` (`lib/queries.ts`) đặt `stale` khi có nguồn `ok = 0`, kể cả khi `last_ok` mới 20 phút: lúc 13:45 Polymarket và Kalshi lỗi ECONNRESET xen kẽ, dữ liệu 0,3 giờ tuổi, hai panel kèo vẫn mang nhãn lỗi. Hướng: chỉ báo khi dữ liệu cũ quá 3 chu kỳ; lỗi lẻ thành chấm vàng như "chạy được một phần". Cùng chỗ: "Cập nhật 16:49" không ghi ngày khi lần cập nhật không phải hôm nay (GPR theo nước, xem lúc 13:45).
- [ ] **Kèo Polymarket: lựa chọn giữ chỗ và nhãn chưa dịch.** "Tổng Bí thư tiếp theo…" hiện "Person A/B/C 50%"; nhãn kết quả để nguyên tiếng Anh ("25 bps increase", "December 31", "Yes"), mức giá viết kiểu Anh ("↓ 1,600") trong bản tiếng Việt. Hướng: `openOutcomes` (`lib/data/prediction.ts`) bỏ nhãn `Person X`; ngày và Yes/No dựng từ dữ liệu như đã làm với Kalshi (`prediction.above`), số qua `fmtNumber`.
- [ ] **Dải "Có gì mới" nhận cả dòng do dữ liệu lỗi.** "Lợi suất Mỹ 10 năm −485 bp (gấp 109,4 lần mức thường gặp)" vẫn hiện với người xem lần đầu. Nguồn đã sửa, nhưng nên chặn thêm ở tầng đọc: |z| trên 25 coi là lỗi dữ liệu, không hiện và không gửi Telegram.
- [ ] Nhỏ: "▼ −0,00 pp" (CPI năng lượng Mỹ ở thẻ chủ đề) nên là "±0,00"; ticker in mức đổi lợi suất bằng % ("US10Y ▼ −0,26%") trong khi ô in bp; COT ghi "Gần đỉnh 3 năm" cho vị thế đang bán ròng (S&P −232K, Bitcoin −0,9K), nên ghi "ít bán ròng nhất 3 năm".

### B. Chất lượng thông tin

- [ ] **Bản tin AI: ý về thị trường đứng thứ 6 và bị ẩn.** Bản 1/12 có 6 ý; ba ý hiện ra đều là địa chính trị, ý thị trường nằm sau "Xem thêm 3 ý". "Cần theo dõi" chỉ nhìn tới hết ngày mai nên không có bảng lương Mỹ thứ Sáu 4/12 hay FOMC 8–9/12; trong ngày cũng thiếu CPI sơ bộ khu vực euro, ISM và JOLTS vì ForexFactory không gắn "tác động cao". Hướng: ý thị trường luôn hiện (ghim sau ý đầu); thêm một dòng "sự kiện lớn nhất tuần"; khai danh sách sự kiện luôn tính là quan trọng trong `config/calendar.ts`.
- [ ] **Tin của thẻ "Chu kỳ AI và bán dẫn" khớp quá rộng.** 69 bài trong 24 giờ; ba tin hiện ra là Canada nghi bị tấn công mạng có AI, chip của Xpeng, Anthropic tìm điểm yếu an ninh mạng. Regex `\b(ai|…)\b` trong `config/themes.ts` bắt mọi tin có chữ AI. Hướng: đòi thêm một từ về chip, capex, trung tâm dữ liệu, doanh thu hoặc tên hãng; ưu tiên báo tài chính.
- [ ] **"Nóng lên / hạ nhiệt" mang nghĩa khác nhau ở mỗi thẻ.** Thẻ AI: nóng = cổ phiếu chip tăng. Thẻ Vốn ngoại: nóng = áp lực tăng (bán ròng, tiền đồng yếu), nên "Đi ngang +0,4" đứng cạnh −11.118 tỷ ₫ bán ròng 20 phiên. Định nghĩa chỉ nằm trong tooltip. Hướng: nhãn riêng theo thẻ ("Áp lực tăng/giảm", "Cơn sốt tăng tốc/nguội đi") hoặc in câu `heat` dưới tên thẻ.
- [ ] **Lịch: tên sự kiện và số để nguyên dạng ForexFactory.** "EUR · Core CPI Flash Estimate y/y", "Dự báo 2.6%" (dấu chấm) nằm cạnh sự kiện Mỹ đã dịch ("Lạm phát CPI"). Lịch phóng tàu chen vào lịch kinh tế (5/30 mục) và lặp lại ở panel Không gian trang Công nghệ. Hướng: bảng dịch tên cho khoảng 40 sự kiện hay gặp, số qua `fmtNumber`; chip lọc loại sự kiện, phóng tàu mặc định tắt ở trang Tổng quan.
- [ ] **Danh sách cảnh báo cạnh bản đồ bị bốn đợt hạn hán chiếm chỗ.** Sau khi `ts` của GDACS đổi sang `todate`, 4 cảnh báo hạn hán (mỗi dòng liệt kê 7–10 nước) đứng trên trận động đất 7,4 kèm cảnh báo sóng thần ngày 30/11. Hướng: sự kiện kéo dài gom thành một dòng "4 đợt hạn hán đang diễn ra", sự kiện mới đứng trước. Tiêu đề động đất dịch không đều ("Động đất 7.4 — … về phía Đông Đông Nam", "Động đất M6.8 — 4 km ĐTĐ của…"): dựng từ số liệu USGS (độ lớn, khoảng cách, hướng) thay vì dịch cả câu.
- [ ] **Số quá cũ đứng ở hàng đầu.** "Bất định chính sách toàn cầu" (T7/2026, chậm 4 tháng) nằm trong 8 ô "Nhịp kinh tế thế giới" của trang Vĩ mô. Hướng: ô có kỳ cũ hơn 3 chu kỳ thì làm mờ kèm nhãn "số cũ", hoặc thay chỉ số khác.
- [ ] **Tin Việt Nam chủ yếu là tin xã hội.** Tab "Tất cả": Xã hội 27, Doanh nghiệp 14, Kinh tế 7, Chính trị 4, Thị trường 3; có cả bài quảng cáo ("TOTO đưa tiện nghi nghỉ dưỡng…"). Chỉ một nguồn là VnExpress. Hướng: mặc định mở Kinh tế, Doanh nghiệp, Thị trường, Chính trị; thêm RSS kinh doanh (CafeF, VnEconomy, Vietstock, chưa thử); lọc mục quảng cáo.
- [ ] **Google Trends Việt Nam phần lớn là xổ số, thời tiết, bóng đá.** 9/12 dòng ngày 1/12 thuộc ba nhóm này; "shark thuỷ" và "shark thủy" là hai dòng riêng. Hướng: danh sách từ bỏ qua, gộp biến thể dấu.

### C. Tổ chức thông tin

- [ ] **Trang Tổng quan quá dài và không có mục lục.** 21 panel, 8.400px (18.700px trên điện thoại); trang Vĩ mô 15 panel, 8.700px. **Cần quyết định**, ba hướng có thể làm cùng nhau: (1) thanh mục lục dính dưới TopBar, neo tới từng nhóm (đã có `id="vitals"` và `scroll-mt-32`), cho cả 5 trang; (2) tách nhóm địa chính trị (bản đồ, eo biển, GPR theo nước, trừng phạt, thị trường dự đoán, bầu cử) thành trang thứ sáu, trang Tổng quan giữ một hàng tóm tắt; (3) bỏ khỏi trang Tổng quan các panel trùng trang Vĩ mô ("Nhịp đập kinh tế Mỹ": gần như mọi ô đã có ở Vĩ mô; "Lạm phát và lãi suất điều hành"), thay bằng liên kết.
- [ ] **Panel 13F nằm ở trang Công nghệ.** "Quỹ lớn mua gì, bán gì" (Renaissance) là vị thế nhà đầu tư, cùng loại với "Vị thế trên thị trường tương lai" (COT) ở trang Tổng quan. Hướng: đặt cạnh COT; trang Công nghệ giữ một dòng tóm tắt các mã công nghệ.
- [ ] **"Góc Việt Nam" nằm cuối trang Tổng quan**, sau Wikipedia và chất lượng không khí, trong khi người đọc chính là nhà đầu tư Việt. Hướng: rút thành một hàng 4 ô (VN-Index, USD Vietcombank, vàng SJC và chênh lệch, khối ngoại) ngay dưới "Chỉ số sống còn"; phần còn lại để trang Việt Nam.
- [ ] Lịch kinh tế lặp nguyên văn ở trang Tổng quan và cuối trang Vĩ mô (dưới 8.000px). Cân nhắc một ngăn Lịch chung mở từ TopBar.

### D. Giao diện và thân thiện người dùng

- [ ] **Điện thoại: TopBar dính cao 202px** (logo, 5 tab, regime, 8 đồng hồ trên hai dòng, ticker), khoảng một phần tư màn hình 844px. Hướng: dưới `sm` chỉ dính hàng tab; đồng hồ và ticker cuộn theo trang.
- [ ] **Vùng cuộn trong panel cắt giữa dòng, không có dấu hiệu cuộn được.** 14 chỗ dùng `max-h-[…] overflow-auto`. Lịch "Sắp diễn ra" (`max-h-[560px]`, `components/panels/WorldPanels.tsx`) nằm trong panel cao 768px: danh sách cắt ở "Thứ 6, 4 thg 12" rồi để trống khoảng 130px bên dưới. Hướng: danh sách lấp đầy chiều cao panel (kiểu `absolute inset-0` đã dùng ở `TechPanels.tsx`), thêm dải mờ ở mép dưới hoặc nút "Xem thêm".
- [ ] **Thẻ chủ đề cao thấp không đều, nhãn bị cắt dù còn chỗ.** Thẻ "Vốn ngoại và tỷ giá" trống hơn 300px; nhãn "Khối ngoại ròn…", "Liên ngân hàng qua đ…", "CPI năng lượng Mỹ · …" bị cắt. Hướng: cột nhãn co giãn theo thẻ; phần Tin không ghim đáy, hoặc thẻ ít nội dung hiện thêm tin.
- [ ] **Ô "Chỉ số sống còn" cùng hàng cao theo ô có dòng AI**, hai ô đầu hàng trống nửa dưới. Hướng: với 12 ô chính, dòng AI và nhãn lý do chỉ nằm trong ngăn chi tiết; chỉ in ra ở nhóm "Nổi bật".
- [ ] **Sparkline đỏ cạnh mức tăng xanh.** Ô S&P 500 in "▲ +0,65%" (phiên) trên đường 30 ngày màu đỏ; cửa sổ 30 ngày chỉ ghi trong `aria-label`. Hướng: in "30 ngày" cạnh đường, hoặc đường màu trung tính và chỉ chấm cuối mang màu.
- [ ] **Giải thích chỉ hiện khi rê chuột** (`title` trên ô, tên cột bảng sức khoẻ, trạng thái chủ đề): không dùng được trên điện thoại. Hướng: nút "ⓘ" mở popover, dùng lại kiểu popover của badge regime.
- [ ] **`ColumnBars`: nhãn trục chồng nhau** khi cột dương rất nhỏ so với cột âm ("562" đè "0" ở Khối ngoại, "58" đè "0" ở ETF bitcoin). Hướng: ẩn nhãn 0 khi cách nhãn đầu dưới 12px.
- [ ] **Ngăn chi tiết của ô chỉ có biểu đồ.** Thiếu giá trị hiện tại, mức đổi phiên/tuần/tháng/từ đầu năm, khoảng cách tới đỉnh 1 năm, ngưỡng lưu ý. Hướng: một hàng số phía trên biểu đồ.
- [ ] Khoảng trống: các panel theo chủ đề ở trang Vĩ mô (Việc làm, Nợ) để trống cột trái 300–400px dưới các ô Mỹ; "Lạm phát và lãi suất điều hành", "Các lớp tài sản", "Giá vàng" trống nửa dưới vì bị kéo cao theo panel bên cạnh.
- [ ] Giao diện Anthropic: TopBar xuống hai hàng ở 1440px (tên serif rộng hơn), cao 122px thay vì 82px. Bảng "Chain: TVL và phí" chật ở cột 4/12: các cột số dính nhau.

### E. Ý tưởng mới

- [ ] **Tìm nhanh (⌘K).** Gõ tên chỉ số, mã cổ phiếu hay tên panel để nhảy tới hoặc mở ngăn chi tiết. Đang có 76 chỉ số khai trong `config/series.ts` và hơn 1.000 chuỗi trong DB, muốn xem một chuỗi phải nhớ nó nằm ở panel nào.
- [ ] **So sánh hai chỉ số trong ngăn chi tiết** (chồng đường, cùng đưa về 100 hoặc hai trục): DXY với USD/VND, Brent với RON 95, lợi suất thực với vàng. Kèm mốc sự kiện trên trục thời gian (họp FOMC, ngày regime đổi lấy từ bảng `changes`).
- [ ] **"Việt Nam tuần này" và "Crypto tuần này" do AI viết**, cùng khung với `macronote` và `technote`, dùng chung ngân sách lượt gọi. Hai trang này chưa có câu nào nối các số lại.
- [ ] **Xem lại bản tin cũ.** Bảng `briefs` đã lưu 18 ngày nhưng web chỉ hiện bản mới nhất. Thêm nút lùi ngày cho bản tin và nhận định tuần, để đối chiếu "tuần trước AI nói gì".
- [ ] **Bản tin sáng qua Telegram** (07:00): tiêu đề bản tin, 3 ý, sự kiện hôm nay, các mục "Có gì mới" qua đêm. Dùng lại nguồn `telegram`, hiện chỉ gửi cảnh báo.
- [ ] **Cảnh báo theo ngưỡng tự đặt.** Từ ngăn chi tiết: "báo khi USD Vietcombank trên 26.500", ghi vào `kv`, nguồn `telegram` đọc. Hiện ngưỡng chỉ khai trong `config/alerts.ts`.
- [ ] **Danh mục cá nhân tính bằng VND.** Nhập số lượng (cổ phiếu Việt Nam, vàng SJC, USD, crypto, tiền gửi), panel in lãi lỗ trong ngày và từ đầu năm, so với lãi tiền gửi 12 tháng; nối tiếp tab "Quy ra VND". **Cần quyết định** vì là dữ liệu riêng tư lưu trong DB.
- [ ] **Lịch kết quả kinh doanh** của Nvidia, TSMC, 8 Big Tech và nhóm VN30: loại sự kiện thị trường lớn còn thiếu trong lịch. Nguồn có thể là lịch earnings của Nasdaq (cùng host với nguồn `surprise`), chưa thử.
- [ ] **Ngành Mỹ và phong cách đầu tư.** 11 ETF ngành SPDR (XLK, XLF, XLE…) cùng cặp tăng trưởng/giá trị, vốn hoá lớn/nhỏ, bảng phiên/tuần/tháng/từ đầu năm như "Thị trường thế giới": cho biết tiền đang xoay sang đâu. Lấy từ Yahoo, không cần nguồn mới.
- [ ] **Ngành và cổ phiếu đột biến trên HOSE.** Mức tăng giảm theo ngành, top tăng/giảm, mã có khối lượng gấp nhiều lần trung bình 20 phiên; tự doanh mua bán ròng cạnh khối ngoại. Cần dò endpoint (SSI iBoard, VNDirect finfo).
- [ ] **Trang "Nguồn dữ liệu"** (`/status`): 74 nguồn với lần chạy cuối, số bản ghi, ghi chú và tỷ lệ lỗi 7 ngày từ `fetch_log`. Hiện chỉ xem được qua tooltip của chấm trạng thái hoặc `data/worker.log`.

## Review code (2026-11-30): việc còn lại

Rà toàn bộ code cùng `fetch_log` 7 ngày. Phần đã sửa ghi trong các LLDD 01–05 và 07. Dưới đây là những gì đã xác minh nhưng chưa sửa, vì cần quyết định hoặc chưa đủ bằng chứng.

Cần quyết định:

- [x] **Bản tin AI khi model `brief` quá tải.** Từ 23/11 đến 29/11 không bản tin nào được viết (`gemini-flash-latest`: 503 "high demand", rồi hết 20 lượt/ngày); bản 30/11 là backfill tay. Đã sửa cách đếm lượt, bỏ retry ngầm của SDK, thêm timeout và không khởi động lúc máy vừa thức, nhưng nếu model vẫn quá tải thì vẫn không có bản tin. Hai hướng: cho `brief` lùi về model `fast` khi 503 hai lần liên tiếp (chân panel đã ghi tên model), hoặc dùng gói trả phí. `themes` đã có sẵn kiểu lùi này (`pickTier`).

  Xong 2026-12-01 (LLDD 05 §0.1, §0.2, §4.1, §6.1), không cần gói trả phí: gói miễn phí tính hạn mức riêng cho từng model, nên mỗi tier giờ là một chuỗi model (`brief`: `gemini-flash-latest` → `gemini-3.6-flash` → `gemini-3-flash-preview`; `fast`: `gemini-flash-lite-latest` → `gemini-3.1-flash-lite`). Model hết lượt, quá tải, bị gỡ hoặc im lặng quá 4 phút thì model kế nhận ngay trong cùng lần chạy; bản tin, điểm đáng chú ý và ghi chú chủ đề đi tiếp xuống model `fast` khi cả chuỗi `brief` không nhận được, nhận định tuần thì chờ. Phần dự trữ 6 lượt tính theo từng model. Chạy thật ngày 1/12 lúc 3.8 đã hết lượt: bản tin do `gemini-3.6-flash` viết trong 20 giây. Còn lại nếu vẫn thiếu: bật thanh toán cho project Gemini, hoặc thêm provider thứ hai (cần adapter kiểu OpenAI cho Groq, Cerebras, OpenRouter).
- [x] **Giá vàng khi `vang.today` bị chặn** (`lib/sources/sjc.ts`): bản dự phòng PNJ thay danh sách 4 dòng bằng 2 dòng và vẫn báo ok; ngày 30/11, 15/18 lần chạy dùng dự phòng, ba series SJ9999/DOHNL/BTSJC đứng từ 08:00. Nên ghi đè lên danh sách cũ thay vì thay cả danh sách, và báo trạng thái "đang dùng dự phòng".

  Xong 2026-12-01 (LLDD 02 §7.2, LLDD 03 §2.2): khi dùng PNJ, hai dòng của PNJ được đặt lên danh sách cũ (`mergeGold`); dòng PNJ không có giữ giá và giờ của lần đọc cuối, tối đa một ngày, panel làm mờ và ghi giờ cạnh tên. Nguồn vẫn ok nhưng ghi chú `vang.today unavailable, PNJ fallback; … as of …` vào `source_status.error`; panel hiện chấm vàng thay chấm xanh, tooltip là ghi chú (cơ chế chung "chạy được một phần", LLDD 03 §2.2). Ngày 1/12 vang.today vẫn `ECONNRESET` từ máy này.
- [x] **`arena` khi thiếu trang `/rows`** (`lib/sources/arena.ts`): đang ghi log và chạy tiếp theo thiết kế, nhưng khi đó `ai_value` mất model hạng 101–300 và `ai_value_new` liệt kê model đã có điểm là "chưa chấm". 7 ngày qua chưa xảy ra. Hướng: thiếu trang thì giữ nguyên snapshot cũ.

  Xong 2026-12-01 (LLDD 02 §8b.x): thiếu một trang mà đã có snapshot thì nguồn FAIL và giữ nguyên `ai_value`, `ai_value_new`; chưa có snapshot nào thì ghi phần đã đọc.
- [x] **CPI Mỹ so cùng kỳ của tháng 10/2026.** FRED không có số tháng 10/2025 (BLS bỏ kỳ đó), nên `yoyOf` (`lib/data/series.ts`) bỏ luôn tháng 10/2026: tile CPI, CPI lõi, phân rã lạm phát và hai chỉ số của chủ đề "Lạm phát Mỹ và Fed" vẫn đứng ở tháng 9 dù chỉ số tháng 10 đã lưu. Khi tháng 11 về, "thay đổi so với kỳ trước" sẽ là chênh lệch hai tháng. Hướng: nội suy mức gốc từ tháng 9 và 11/2025 rồi đánh dấu "≈", hoặc ít nhất ghi rõ kỳ mới nhất chưa tính được. `actualValue` trong `lib/sources/calendar.ts` dùng cùng phép khớp tháng.

  Xong 2026-12-01 (LLDD 04 §5): `yoyOf` lấy trung bình nhân tháng 9 và 11/2025 làm mốc gốc, điểm mang `est`; ô KPI và danh sách CPI theo nhóm in "≈" kèm tooltip giải thích. Ngày 1/12: CPI ≈3,95% và CPI lõi ≈2,77% cho tháng 10. `actualValue` của lịch giữ nguyên, tức không đưa số ước tính ra so với dự báo.
- [x] **Quote VIX sai lúc 12:30 trưa.** Bảng `changes` có 7 dòng `vix:day:-` từ −44% đến −53% (12–27/11, 05:23–05:43 UTC, trước giờ giao dịch). Bộ lọc giá 0 thêm ngày 30/11 xử lý được lợi suất 10 năm (7 dòng z khoảng −110) nhưng không bắt được ca này vì giá khác 0. Hướng: chỉ tin `change` của quote khi `price − change` khớp một mức đóng cửa gần đây, hoặc chỉ ghi biến động khi nó còn nguyên ở lần chạy sau.

  Xong 2026-12-01 (LLDD 02 §2.1): dò quote mỗi 90 giây quanh giờ đó bắt được ca này lúc 05:20–05:25 UTC: giá 21,96 và giá đóng cửa trước 23,81 đúng, nhưng change −23,81 (bằng giá đóng cửa trước) và −52%. `sessionChange` (`lib/sources/yahoo.ts`) chỉ giữ change khi giá − change khớp `regularMarketPreviousClose`, không khớp thì tính lại từ giá đóng cửa trước; crypto không kiểm vì change của Yahoo tính từ mốc khác. Thử trên 74 quote thật ngày 1/12: không mã nào bị đổi. 7 dòng cũ trong `changes` để nguyên.
- [x] **Giá vàng SJC lưu theo giờ nhưng khai là chuỗi ngày** (`config/series.ts`, `sjcGold`): mức đổi trên tile là so với giờ trước; 94% bước theo giờ bằng 0 nên mỗi lần đổi giá thành "biến động bất thường" (6 dòng trong `changes`, z tới −7,3); phép thử đỉnh/đáy 1 năm chạy trên 30 ngày dữ liệu. Hướng: gom về giá cuối mỗi ngày Hà Nội (`dailyLast` có sẵn) trước khi tính tile và điểm đáng chú ý. `gdpnow` cũng khai ngày trong khi lưu theo quý.

  Xong 2026-12-01 (LLDD 04 §5): `intraday` trong `SeriesDef`, `displayPoints` lấy giá cuối mỗi ngày Hà Nội (`lastPerDay`) trước khi tính ô, drawer và "Điểm đáng chú ý"; ngày 1/12 ô SJC −0,59% so với hôm qua, không còn nằm trong điểm đáng chú ý. Đỉnh/đáy 1 năm chỉ xét khi đủ 120 ngày. `gdpnow` khai `freq: "q"`.
- [x] **Trạng thái chủ đề chưa có vùng đệm** (`lib/data/themes.ts`, `statusOf`): năng lượng đổi hạ nhiệt → đi ngang ở −0,4998 rồi về lại hạ nhiệt ở −0,5033 trong 75 phút ngày 18/11. Hướng: bật ở ±0,5, tắt ở ±0,35. Liên quan: nhật ký bỏ lặp theo đích đến, nên A → B → A → B trong 24 giờ để lại dòng cuối trái với trạng thái thật.

  Xong 2026-12-01 (LLDD 04 §3): bật ở ±0,5, tắt ở ±0,35 (`HEAT_OFF`); trạng thái trước là trạng thái worker lưu ở `kv['changes:state']`, nên web, worker và ghi chú AI thấy cùng một trạng thái. Nhật ký so một chủ đề (và regime) với dòng mới nhất của chính nó thay vì bỏ mọi lần lặp cùng đích trong 24 giờ, nên A → B → A → B kết thúc ở B.
- [x] **Ngày công bố của Cục Thống kê**: `GSO_RELEASE_DAY = 6` (`config/vietnam.ts`) nhưng 8 báo cáo gần nhất đăng ngày 3–4; lịch và bản tin đang đặt kỳ tới vào Chủ nhật 6/12/2026.

  Xong 2026-12-01: `GSO_RELEASE_DAY = 3`. Ngày đăng `nso` lưu: báo cáo tháng 2/2026 ra 6/3, quý I ra 4/4, mọi báo cáo sau ra ngày 3. Kỳ tới là thứ Năm 3/12/2026.
- [x] **Trọng số theo tuổi dữ liệu của Risk Regime tính bằng ngày lịch**: qua cuối tuần `BAA10Y` (số mới nhất 24/11) tụt còn nửa trọng số, điểm tăng 0,34 → 0,45 (28 → 29/11) dù không có số mới. Hướng: tính tuổi theo ngày làm việc; cần chạy lại phép kiểm lịch sử của LLDD 06 trước khi đổi.

  Xong 2026-12-01 (LLDD 06 §3, §7): tuổi tính bằng ngày làm việc (`weekdaysBetween`), `fsi` 10 ngày làm việc thay cho 14 ngày lịch. Chạy lại phép kiểm lịch sử trước và sau khi đổi: 8 ngày lịch sử giữ nguyên trạng thái và điểm; chỉ 29/11–1/12/2026 đổi (29/11: 0,50 → 0,39, `credit` đủ trọng số). Phần còn lại của bước tăng ngày 29/11 là nến Chủ nhật "ma" của DXY, cũng đã bỏ (mục Yahoo bên dưới). Ngày lễ Mỹ chưa được trừ.
- [x] **Lãi suất liên ngân hàng thứ Sáu**: chỉ có trong bản tin tuần của Thời báo Ngân hàng, mà số ở đó lệch với bản tin ngày (LLDD 02 §7.4d), nên thứ Sáu chưa có điểm. Cần nguồn khác nếu muốn đủ 5 phiên.

  Xong 2026-12-01 (LLDD 02 §7.4d, §7.4e, LLDD 05 §3f): nguồn mới `ibfriday` đọc bài tuần "Thị trường tiền tệ tuần …" của Thời báo Tài chính Việt Nam; bài cho mức thứ Năm và mức thay đổi so với cuối tuần trước, nên thứ Sáu = mức − thay đổi, model `fast` chỉ chỗ, code kiểm tra. Lần chạy đầu nạp 9 thứ Sáu (25/9–20/11) đủ 4 kỳ hạn, 36/36 số khớp đúng số NHNN. Hai điểm trừ: thứ Sáu có sau một tuần, và đó là số bình quân của NHNN trong khi thứ Hai–Năm là số của bản tin (qua đêm lệch khoảng 0,1 điểm, kỳ hạn dài có ngày lệch hơn 2 điểm). Đã thử và loại: API của NHNN (tường lửa F5 chặn Node, không lách), suy từ bản tin thứ Hai (chỉ có khoảng thay đổi chung nhiều kỳ hạn), VnEconomy, Tin nhanh chứng khoán, Báo Lâm Đồng (có số VIRA nhưng 2/27 bài), VietnamPlus, các tạp chí của ngành.

Nhỏ hơn, chưa làm:

- [x] Lịch khai tay sắp hết: Bank Indonesia đến 16/12/2026, Banxico 17/12/2026, RBI 5/2/2027; ngày nghỉ Việt Nam chưa có 2028. Hết danh sách thì mục đó lặng lẽ biến khỏi lịch (không lỗi, không ngày sai). Nên có một dòng kiểm tra báo khi danh sách còn dưới N ngày.

  Xong 2026-12-01 (LLDD 02 §5.2): `calendarRunway` chạy trong nguồn `calendar`; danh sách nào hết trong 60 ngày thì nguồn ghi chú (LLDD 03 §2.2) và các panel lịch hiện chấm vàng, tooltip nêu file cần sửa. Ngày 1/12 báo Bank Indonesia (16/12) và Banxico (17/12); tìm 1/12, cả hai chưa công bố lịch 2027.
- [x] Cảnh báo Telegram (chưa bật): chênh lệch SJC so với hôm qua dùng giá vàng thế giới còn chạy tới hết ngày New York, nên biến động giữa nửa đêm và trưa Hà Nội bị bỏ sót hoặc báo ngược; khoá sự cố đám mây là hash của tiêu đề và vùng, đổi vùng là báo lại. Lãi suất NHNN dùng cho trần biên độ chưa có giới hạn độ cũ.

  Xong 2026-12-01 (LLDD 03 §9): `sjc` ghi `calc:SJC_PREMIUM` mỗi giờ (giá SJC trừ giá thế giới tính từ quote cùng lúc), cảnh báo so với điểm cách 24 giờ (± 3 giờ). Khoá sự cố đám mây là hash của tiêu đề và giờ bắt đầu. Tỷ giá trung tâm cũ hơn 7 ngày thì không tính trần.
- [x] Yahoo giữ nến Chủ nhật "ma" cho `GC=F`, `BZ=F`, `DX-Y.NYB`, `USDVND=X` (ví dụ vàng 22/11 = 3610,7 giữa 3515,4 và 3651,4); chúng thành mốc tính 1 tuần vào Chủ nhật và được đếm là phiên của thước đo DXY.

  Xong 2026-12-01 (LLDD 02 §2.1): `sessionBars` bỏ nến thứ Bảy, Chủ nhật trừ crypto, và mỗi lần lấy lịch sử xoá nến cuối tuần đã lưu của mã không phải crypto.
- [x] `changes`: trạng thái "unknown" ghi đè trạng thái đã biết, nên trung tính → unknown → né rủi ro không được ghi. `oecd:CLI:EA20` không có dữ liệu và không có nguồn thay, ô đó luôn trống.

  Xong 2026-12-01: `stateOf` giữ trạng thái đã biết khi lần đọc là "unknown", nên trung tính → unknown → né rủi ro được ghi là trung tính → né rủi ro. `oecd:CLI:EA20`: không đổi, OECD không có CLI cho khu vực euro (đã nằm trong `skip`), ô vẫn trống.
- [x] Nguồn chạy được một phần vẫn báo ok (`fred`, `imf`, `oecd`, `bis`, `pkgtrends`): một series lỗi mọi lần chạy chỉ hiện ở log. 7/26 lần chạy `fred` ok trong tuần thiếu 5–8 series (tạm thời). Hướng: ghi chú "thiếu N" vào `source_status.error` trong khi vẫn ok.

  Xong 2026-12-01 (LLDD 03 §2.2): `SourceContext.note()`; lần chạy tốt có ghi chú lưu vào `source_status.error` với `ok = 1`, panel hiện chấm vàng. Dùng ở `fred`, `imf`, `oecd`, `bis`, `pkgtrends`, `imfcpi`, `sjc`, `calendar`. `oecd` thêm Nhật vào `skip` của CPI (log "nothing for JPN" mỗi lần chạy).
- [x] Danh sách rỗng thay danh sách cũ mà không báo lỗi ở `hackernews`, `who`, `launches`, `wikipedia`, `kalshi`, `polymarket` và `replaceEvents` của `usgs`, `eonet`, `gdacs`. Chưa xảy ra trong 7 ngày.

  Xong 2026-12-01 (LLDD 03 §6): `nonEmpty` ở cả 9 nguồn; danh sách rỗng thì FAIL và giữ danh sách cũ. `wikipedia` vi chỉ kiểm danh sách thô, vì bộ lọc tăng đột biến có thể không còn bài nào vào ngày yên ắng; `gdacs` chỉ FAIL khi cả hai truy vấn cùng rỗng.
- [x] `scripts/apply-backfill.mjs`: không biết worker đang chạy dở nguồn nào (lần chạy thành công sau đó sẽ ghi đè bản tay); file undo chỉ ghi ở lần áp đầu; undo bản tin dựa vào `payload.model` mà bước kiểm tra không bắt buộc; `checkedWeek`, `watch[]`, `sources[]` chưa được kiểm.

  Xong 2026-12-01: cảnh báo khi worker đang chạy (DB không ghi lần chạy đang dở, nên chỉ cảnh báo được); file undo được gộp qua các lần áp (giữ trạng thái gốc, thêm phần mới thay lần đầu, mỗi dòng `source_status` mang `appliedAt` của lần áp đó); undo bản tin so `model` của từng ngôn ngữ (bước kiểm tra bắt buộc có) thay cho `payload.model`; kiểm `checkedWeek` (đúng dạng, không trước `week`), `watch[]` là chuỗi, `sources[]` có `title`, `url`, `source`.
- [x] Sự kiện GDACS kéo dài (hạn hán bắt đầu từ nhiều tháng trước) không lên bản đồ: `ts` là ngày bắt đầu, bản đồ chỉ lấy 14 ngày.

  Xong 2026-12-01 (LLDD 02 §4.2): `ts` là `todate` (đợt cập nhật mới nhất, bỏ qua nếu ở tương lai). Ngày 1/12 bốn đợt hạn hán mức cam (từ 2022, 12/2025, 4/2026, 5/2026; cập nhật 25–28/11) lên bản đồ.
- [x] Yahoo: quote `KC=F` (cà phê) cũ 115 giờ trong khi lịch sử ngày có 27/11; `INR=X` thiếu quote 158 lần từ 17/11.

  Xong 2026-12-01 (LLDD 02 §2.1): nguyên nhân của `INR=X` (và `JPY=X`, `CAD=X`… thỉnh thoảng) là Yahoo trả quote dưới tên `USDINR=X`; `requestedSymbol` đưa về mã đã hỏi và mỗi lần chạy xoá dòng `quotes` không còn trong cấu hình (11 dòng `yahoo:USD…=X`). Quote cũ hơn một ngày và cũ hơn nến ngày mới nhất được thay bằng quote dựng từ hai nến cuối (`quoteFromBars`).
- [x] `gpr` (bản ngày) chưa có kiểm tra độ trễ như `gprc`, `cot`, `mospi`; số mới nhất 23/11.

  Xong 2026-12-01 (LLDD 02 §2.5): ngày mới nhất cũ hơn 14 ngày thì vẫn ghi số nhưng FAIL. Ngày 1/12 số mới nhất là 30/11.
- [x] Giao diện tối: hai bản đồ tải nền sáng trước rồi mới đổi sang nền tối (`lib/use-theme.ts` trả "light" lúc hydrate).

  Xong 2026-12-01 (LLDD 04 §6): `useMountedTheme()` trả `null` cho tới khi hydrate xong; `MapView` và `WorldChoropleth` chỉ tạo bản đồ khi đã biết theme (và phép chiếu) thật.
- [x] `getRegime` tính lại z-score 10 năm ở mọi lần tải của cả 5 trang (20 ms); `getThemes` 25 ms. Có thể để worker ghi sẵn vào `kv`.

  Xong 2026-12-01 (LLDD 04 §5): không ghi vào `kv` mà giữ kết quả trong bộ nhớ của web tối đa 1 phút khi chưa series nào được ghi (`memoView`), cho cả `getRegime` và `getThemes`.
- [x] Chuỗi còn viết thẳng trong component: `" tỷ $"`/`"B"` ở `TileDetail.tsx`, ngày dạng `2026-11-22` ở ghi chú bảng model AI (`TechPanels.tsx`); nhãn Kalshi "Above 4.00%" chưa dịch.

  Xong 2026-12-01: `detail.billionUsd`, ngày bảng xếp hạng qua `fmtDate`, nhãn mức Kalshi dựng từ `strike` (`prediction.above`: "Trên 4,00%").

Dữ liệu trong DB hiện tại (không tự sửa):

- `source_status` của `brief` và `technote` đang ghi lỗi 503 từ lần chạy dở lúc backfill ngày 30/11, nên panel báo "Lỗi nguồn" cạnh nội dung backfill. `brief` tự hết khi lần chạy sau thành công; `technote` chỉ chạy lại vào tuần sau.
- Bảng `changes` còn một dòng sai lúc 14:01 ngày 30/11 (`us10y:day:-`, lợi suất 10 năm "giảm 485 bp") sinh ra khi Yahoo trả giá 0. Xoá bằng `DELETE FROM changes WHERE kind = 'move' AND key = 'us10y:day:-' AND at BETWEEN 1796022000000 AND 1796022120000;` nếu không muốn thấy nó trong dải "Có gì mới".

## Review sản phẩm (2026-11-10)

Đọc cả 5 trang trên dữ liệu thật ngày 2026-11-10, dưới góc nhìn đầu tư, vĩ mô và địa chính trị. Dữ liệu đã đủ rộng (60 nguồn). Chỗ hở là phần tổng hợp: dashboard có đủ mảnh ghép nhưng chưa nói ra câu chuyện chính, đúng vấn đề số 2 mà BRD 01 §1 đặt ra. Ngày hôm đó câu chuyện lớn nhất là cú sốc năng lượng vùng Vịnh: Brent +48% từ đầu năm nhưng −13% trong tuần, khí TTF +192%, CPI năng lượng Mỹ +20,4%, Fed được định giá tăng 45 bp, lợi suất thực 10 năm 2,63%. Bản tin AI, nhận định vĩ mô tuần và "Điểm đáng chú ý" đều không nhắc tới.

Thứ tự làm: P0, rồi "Chủ đề chi phối" và "Có gì mới từ lần trước", rồi cảnh báo Telegram. Chưa thêm nguồn hay panel theo chiều rộng trước khi xong P0 và P1.

### P0: độ tin cậy

- [x] **Worker tự báo khi chạy code cũ.** Worker không có chế độ watch và chỉ nạp danh sách nguồn lúc khởi động. Ngày 2026-11-10 worker chạy từ 08:54, trước 3 commit trong ngày, nên:
  - `technote` chưa chạy lần nào, panel "Công nghệ tuần này" trống;
  - `vnstocks` và `vnflows` không được lên lịch, trang Việt Nam báo "Dữ liệu cũ";
  - bộ lọc token neo giá trong `coingecko.ts` chưa có hiệu lực, Figure Heloc vẫn đứng #9 top coin.

  Hướng làm: lúc khởi động, worker ghi git hash, giờ khởi động và danh sách id nguồn vào `kv`. Web so với `SOURCE_META` của bản đang chạy và hiện dải cảnh báo khi lệch (có nguồn worker không biết, hoặc hash khác). `dev:all` chạy worker bằng `tsx watch`. Việc trước mắt: khởi động lại worker.

  Xong 2026-11-11 (LLDD 03 §3): worker ghi `kv['worker:info']` (pid, giờ khởi động, id nguồn, danh sách file code lấy theo import từ `worker/index.ts`) và mỗi tick tự so mtime các file đó; web hiện dải cảnh báo dưới TopBar khi worker dừng quá 2 phút, khởi động trước khi có phần tự báo, thiếu nguồn so với `SOURCE_META`, hoặc có file đã sửa. Không so git hash như dự kiến: với `tsx watch` hash lệch sau mỗi commit dù code đã nạp mới, còn sửa chưa commit thì hash không bắt được. `npm run worker:watch` mới, `dev:all` dùng nó. Worker đã khởi động lại lúc 09:59 ngày 11/11.
- [x] **Risk Regime v2.** Ngày 2026-11-10 badge báo "Né rủi ro" (điểm 0,88, ngưỡng 0,75) trong khi 20/20 thị trường tăng, S&P +2,3%, SOX +6,9%, VIX 20. Điểm chủ yếu đến từ hai thành phần:
  - HY OAS z +2,5, số của ngày 6/11. Z-score trên cửa sổ 1 năm biến mức 3,42% thành tín hiệu nguy hiểm, dù so với lịch sử đây là mức thấp (căng thẳng thật thường từ 5% trở lên).
  - 2s10s z +1,4: mức 0,32 bị tính là căng thẳng, trong khi panel Đường cong lợi suất ghi "Bình thường".

  Việc cần làm:
  - tính z-score trên 5–10 năm, hoặc kết hợp với mức tuyệt đối (kiểm tra nguồn `fred` đang lưu lịch sử bao xa);
  - tách mức khỏi tốc độ: HY tăng từ khoảng 2,6% lên 3,42% trong vài tháng là tín hiệu thật, nên hiện thành cảnh báo phân kỳ "tín dụng xấu đi trong khi cổ phiếu tăng" thay vì gộp vào badge;
  - thêm xu hướng cổ phiếu: S&P so với MA200, số thị trường nằm trên MA50 (có sẵn từ Thị trường thế giới);
  - giảm trọng số cho đầu vào đã cũ; chỉ đổi trạng thái khi tín hiệu giữ đủ 2 phiên;
  - popover hiện giá trị gốc và ngày của từng thành phần (BR-06 còn thiếu).

  Cập nhật LLDD 06 khi đổi thuật toán.

  Xong 2026-11-11 (LLDD 06 v0.3): z so với tối đa 10 năm (`fred` lấy 10 năm cho `VIXCLS`, `SP500`, `BAA10Y`, `T10Y2Y`, `STLFSI4`), kẹp ±3; STLFSI dùng thẳng vì đã chuẩn hoá. FRED chỉ còn 3 năm HY OAS (ICE), nên điểm dùng chênh lệch Baa − 10 năm (`BAA10Y`, z 10 năm −1,24 ngày 10/11) và HY chuyển sang cảnh báo phân kỳ: HY cao hơn đáy 3 tháng ≥ 50 bp trong khi S&P còn trên MA200 (đang bật: 3,34% so với 2,60% ngày 28/8). Thêm S&P so với MA200 (z 10 năm) và số trong 20 thị trường nằm trên MA50; số trễ nửa trọng số; đổi trạng thái khi giữ 2 phiên (VIX > 35 đổi ngay); popover có giá trị gốc, ngày, "từ ngày", dấu "!" khi có phân kỳ. Ngày 10/11 ra "Trung tính" (−0,18). Kiểm lại trên lịch sử: 3/2020, 6 và 10/2022, 4/2025 ra né rủi ro; 6/2021, 11/2024 ra ưa rủi ro. `regimeFromDb` nằm ở `lib/data/regime.ts` để worker dùng được cho bản tin.
- [x] **Bản tin AI đọc thêm lịch và thị trường.** Bản tin ngày 2026-11-10 gồm G7, vụ xả súng ở Krakow và chính sách nhập cư. Mục "Cần theo dõi" không có CPI Mỹ lúc 20:30 (tác động cao), vì `lib/ai/brief.ts` chỉ nhận tiêu đề 24 giờ và ảnh chụp Vital Signs. Cần thêm:
  - sự kiện tác động cao của hôm nay và ngày mai, theo giờ Việt Nam;
  - các biến động lớn nhất trong ngày và trong tuần;
  - trạng thái regime.

  Prompt xếp hạng tin theo hệ quả với thị trường và vĩ mô, không theo độ "nóng" của tin. Cập nhật LLDD 05 §3.

  Xong 2026-11-11 (LLDD 05 §3): `briefInput` thêm `moves` (8 biến động lớn nhất của phiên và của 7 ngày qua trong 20 chỉ số, 11 hàng hoá, DXY, Bitcoin), `bigMoves` (≥ 3% trong phiên hoặc ≥ 5% trong tuần, prompt buộc phải nhắc hết, vì lần thử đầu model bỏ qua khí Henry Hub +11,8%, Bitcoin −8,3%, KOSPI −6,5%), `regime` (trạng thái, từ ngày, nghiêng về đâu, cảnh báo phân kỳ, từng thành phần) và `calendar` (sự kiện tác động cao từ giờ đến hết ngày mai theo giờ Việt Nam, kể cả FOMC theo giờ Hà Nội, NHTW khác, VN30F, ngày Cục Thống kê; số vừa công bố so với dự báo). Snapshot thị trường dùng bp cho lợi suất thay cho % tương đối. Hai lần chạy thật ngày 11/11 (`gemini-3.8-flash`): "Cần theo dõi" mở đầu bằng "GDP m/m của Anh, 14:00 thứ Năm 12/11", có bullet lợi suất 10 năm +12 bp kèm cảnh báo phân kỳ tín dụng và các biến động lớn trong tuần.
- [x] **"Điểm đáng chú ý" ưu tiên cái mới.** `lib/signals/notable.ts` chỉ xét biến động một phiên và cho 2–3 điểm cho ngưỡng đã vượt từ lâu. Vì vậy CPI và PCE lõi Mỹ ngày nào cũng nằm trên panel, còn Brent −13% trong tuần thì không lên. Cần thêm:
  - ngưỡng vừa vượt trong vài ngày gần đây;
  - biến động 5 phiên tính theo z;
  - giảm điểm cho mục đã nằm trên panel nhiều ngày liên tiếp.

  Xong 2026-11-11 (LLDD 05 §3a): lý do ngưỡng có `since` và `fresh` (≤ 5 phiên với series ngày, kỳ mới nhất với series tháng); vừa vượt được 4/3 điểm, vượt đã lâu 2/1,5 và giảm một nửa mỗi 30 ngày (mức nguy hiểm cũ giữ sàn 0,75 để vẫn hiện, xếp cuối); lý do mới `week` là biến động 7 ngày lịch tính theo z; điểm dưới 0,5 không hiện. "Nằm lâu trên panel" suy từ tuổi của chuỗi vượt ngưỡng, không lưu trạng thái. Ngày 11/11 CPI, PCE lõi, GSCPI, CPI Việt Nam rời panel. Brent: quy tắc tuần bật ngày 4–6/11 (z −2,6 đến −2,3) nhưng đến 10/11 tuần −10,8% chỉ còn −1,5σ vì Brent năm nay biến động rất mạnh; bản tin vẫn nhắc qua `bigMoves`.

### P1: nối các chấm

- [x] **Chủ đề chi phối**, đặt ở đầu trang Tổng quan. `config/themes.ts` khai 4–6 chủ đề (tên kiểu `Bi`). Mỗi chủ đề gắn series, từ khoá tin, kèo Polymarket và kênh truyền dẫn sang Việt Nam. Ví dụ theo dữ liệu ngày 2026-11-10:

  | Chủ đề | Gắn với |
  |---|---|
  | Năng lượng vùng Vịnh | Brent, TTF, CPI năng lượng, 5y5y, giá xăng Petrolimex, kèo phong tỏa Iran |
  | Lạm phát Mỹ và Fed | CPI lõi, mức Fed được định giá, lợi suất thực, DXY → USD/VND |
  | Chu kỳ AI và bán dẫn | SOX, doanh thu TSMC, tin về Nvidia |
  | Dòng vốn ngoại vào Việt Nam | khối ngoại, FTSE nâng hạng, khoảng cách tới trần tỷ giá |

  Mỗi thẻ có trạng thái leo thang hay hạ nhiệt (tính từ số liệu), 3 tin mới nhất và xác suất trên Polymarket. AI viết 2–3 câu cho mỗi chủ đề, chỉ từ dữ liệu gắn với chủ đề đó, dùng chung ngân sách lượt gọi với `macronote`. Đưa luôn các chủ đề vào đầu vào của `macronote`: nhận định tuần 46 không có chữ "dầu" vì AI chỉ đọc bảng số của trang Vĩ mô.

  Xong 2026-11-11 (BR-24, LLDD 04 §3 Hàng 0, LLDD 05 §3d): `config/themes.ts` khai 4 chủ đề như bảng trên, panel đầu trang Tổng quan giữ thứ tự khai báo. Trạng thái tính từ số liệu: biến động khoảng một tháng của mỗi chỉ số chia cho mức thường gặp trong 2 năm (khối ngoại dùng tổng 20 phiên), trung bình các chỉ số, ±0,5 là nóng lên/hạ nhiệt. Ngày 11/11: Năng lượng đi ngang (−0,4: Brent −13% trong tháng nhưng CPI năng lượng Mỹ +4,3 điểm %), Fed đi ngang (−0,4), AI hạ nhiệt (−2,0: Nvidia −26%, SOX −20%), Vốn ngoại hạ nhiệt (−0,9: USD/VND −1,1%). Kênh sang Việt Nam chỉ để xem (xăng RON 95, CPI, USD/VND, liên ngân hàng, FPT, Vietcombank cách trần). Tin khớp theo từ khoá trên tiêu đề tiếng Anh, 3 câu chuyện mới nhất trong 2 ngày; kèo Polymarket bỏ kèo ≥ 97% hoặc ≤ 3%. Nguồn AI `themes` viết 2–3 câu mỗi chủ đề mỗi ngày sau 06:00 và khi trạng thái đổi (tối đa 6 giờ một lần); chạy thật với `gemini-3.8-flash`: 4/4 chủ đề, 2,2K token vào. `BRIEF_RESERVE` lên 6. Chưa lưu lịch sử trạng thái theo ngày (cần cho mục dưới).
- [x] **Lớp địa chính trị.** Hiện chỉ có chấm GDELT trên bản đồ (482 điểm ngày 2026-11-10, phần lớn là nhiễu) và một con số GPR toàn cầu. Cần thêm (chưa thử endpoint nào):
  - lưu lượng tàu qua Hormuz, Bab el-Mandeb, Suez, Malacca và eo biển Đài Loan: IMF PortWatch;
  - trừng phạt, kiểm soát xuất khẩu, thuế quan: Federal Register API (`federalregister.gov/api/v1`, không cần key);
  - GPR theo quốc gia: bản tháng của Caldara–Iacoviello (nguồn `gpr` đang đọc bản ngày, chỉ có chỉ số toàn cầu);
  - lịch bầu cử khai báo tay trong `config/` (BR-10 còn thiếu).

  Xong 2026-11-11 (BR-27, BR-10, LLDD 02 §4b, LLDD 04 §3 Hàng 1b): ba panel dưới bản đồ, cấu hình trong `config/geopolitics.ts`.
  - **Eo biển và kênh đào** (nguồn `portwatch`, ArcGIS của IMF PortWatch, cập nhật hằng tuần): 7 eo biển, thêm Mũi Hảo Vọng (đường vòng khi tránh Biển Đỏ) và Panama. Trung bình 7 ngày, so với cùng tuần năm trước, sparkline từ 2023. Ngày 11/11 (số đến 8/11): Hormuz 4 tàu/ngày, −95% (2025 khoảng 85, gần như đóng từ 3/2026), Bab el-Mandeb 26 (−35%, giảm từ 8/2026), Malacca ít tàu dầu hơn từ 3/2026. Số tàu qua Hormuz cũng là một dòng "sự kiện" trên thẻ chủ đề Năng lượng vùng Vịnh, nên ghi chú AI của chủ đề đọc được.
  - **Rủi ro địa chính trị theo nước** (nguồn `gprc`): heatmap 16 nước × 24 tháng, mỗi nước chia cho trung bình 1985–2019 của chính nó. Bộ số không có Iran; nước nhỏ dao động mạnh (Việt Nam 60–626). Cột 3/2026 đậm ở gần như mọi nước.
  - **Trừng phạt và thương mại của Mỹ** (nguồn `uspolicy`): trang Recent Actions của OFAC (tiêu đề trên Federal Register chỉ là "Notice of OFAC Sanctions Action", toàn văn bị chặn bot) cùng Federal Register cho BIS, USTR và văn bản thuế quan, trừng phạt của Tổng thống, đã lọc thủ tục. Tiêu đề được AI dịch; mục nhắc Việt Nam được đánh dấu (10/11: USTR gia hạn điều tra Section 301 với Việt Nam).
  - **Bầu cử** (`config/elections.ts`, khai tay, mỗi mục có nguồn): Đài Loan 28/11, Tây Ban Nha bầu sớm 29/11/2026, Nigeria 16/1, Pháp 18/4 và 2/5, Mexico 6/6, Kenya 10/8, Argentina 24/10 (vòng 2 dự kiến 21/11), Ý chậm nhất 22/12/2027. Hiện trong lịch trang Tổng quan và Vĩ mô (cuộc bầu cử kế tiếp luôn hiện) và trong lịch của bản tin AI. **Thêm cuộc bầu cử khi có ngày** (Ba Lan, Hy Lạp 2027 chưa có).
  - Chưa làm: lớp mất Internet (IODA, xem mục Công nghệ Phase 3); trừng phạt của EU, Anh.
- [x] **"Có gì mới từ lần trước"**: một dải ở đầu trang Tổng quan, phục vụ KPI-1 (nắm tình hình dưới 2 phút). Liệt kê:
  - regime đổi trạng thái;
  - ngưỡng mới vượt;
  - số thực tế lệch dự báo;
  - biến động trên 2σ;
  - lỗ hổng KEV mới của các hãng đang theo dõi.

  Mốc "lần trước" lưu ở `localStorage` (tiện ích riêng của người xem). Cần lưu thêm lịch sử regime theo ngày.

  Xong 2026-11-11 (BR-25, LLDD 04 §3 Hàng 0, LLDD 01 §3.13): worker có nguồn `changes` (15 phút, chỉ đọc DB) so trạng thái với lần trước và ghi cái mới vào bảng `changes` kèm giờ nhận ra; thêm cả trạng thái chủ đề chi phối đổi. Bỏ lặp theo cửa sổ từng loại (ngưỡng 3 ngày, biến động 20 giờ…). "Hãng đang theo dõi" của KEV là `KEV_WATCH` trong `config/tech.ts` (hãng đứng sau cổ phiếu, đám mây, dịch vụ AI và công cụ trên trang Công nghệ). Lịch sử regime: điểm mỗi ngày vào `calc:REGIME_SCORE`, mỗi lần đổi trạng thái vào bảng `changes`. Lần chạy đầu ngày 11/11 chỉ lưu trạng thái (regime trung tính; 6 chỉ số đang vượt ngưỡng; 4 biến động; 2 số liệu đã công bố; 3 lỗ hổng KEV của hãng theo dõi), nên dải chỉ bắt đầu có mục từ thay đổi sau đó. Cảnh báo Telegram có thể đọc chung bảng này.
- [x] **Cảnh báo qua Telegram**, do worker gửi. BRD 01 §5.2 đang để push ngoài phạm vi, nên cần cập nhật BRD. Bot token và chat id đặt trong `.env.local`. Các trường hợp cần báo:
  - số thực tế lệch dự báo;
  - Vietcombank bán ra cách trần dưới 2%;
  - chênh lệch SJC đổi mạnh;
  - xác suất một kèo Polymarket đổi hơn 15 điểm;
  - sự cố ở đám mây đang dùng;
  - regime đổi trạng thái.

  Mỗi cảnh báo chỉ gửi một lần cho tới khi điều kiện hết.

  Xong 2026-11-11 (BR-26, LLDD 03 §9), chưa chạy thật vì chưa có bot token: đặt `TELEGRAM_BOT_TOKEN` và `TELEGRAM_CHAT_ID` theo `.env.example`, khởi động lại worker, thử bằng `npm run fetch -- telegram`. Nguồn `telegram` chạy 5 phút một lần. Regime đổi và số liệu lệch dự báo đọc từ bảng `changes` theo con trỏ (bỏ sự kiện quá 12 giờ). Bốn điều kiện còn lại tính lại mỗi lần, có mức bật và mức tắt riêng để giá trị lơ lửng quanh ngưỡng không gửi lặp, ngưỡng trong `config/alerts.ts`: Vietcombank cách trần < 2% (tắt từ 2,5%; ngày 11/11 đang cách 4,0%); chênh lệch SJC đổi ≥ 3 triệu ₫/lượng so với ngày có giá trước (tắt dưới 1,5; nửa đầu 11/2026 đổi tối đa 2,4 một ngày); kèo Polymarket đổi ≥ 15 điểm trong 24 giờ (tắt dưới 10), chỉ kèo địa chính trị/kinh tế vì kèo giá BTC/ETH ngày nào cũng đổi 20–40 điểm; sự cố đám mây từ mức "gián đoạn lớn" trở lên ở cả 8 dịch vụ trên trang Công nghệ (Azure không ghi mức nên mọi mục của Azure đều tính). "Đám mây đang dùng" chưa biết nên để cả 8, sửa `statusServices` trong `config/alerts.ts` cho đúng. Lần chạy đầu gửi tin "Đã bật cảnh báo" kèm quy tắc và điều kiện đang có; ngày 11/11 sẽ có 2 sự cố AWS (vùng Bahrain và UAE, mở từ 3/2026). Polymarket đang bị chặn mạng nên điều kiện này chưa có dữ liệu mới.

### P2: chiều sâu cho nhà đầu tư

- [ ] **Định giá và vị thế.** Phần vị thế đã xong, còn phần định giá của Việt Nam.
  - [x] Vị thế trên thị trường tương lai theo báo cáo COT của CFTC (dầu, vàng, USD, trái phiếu Mỹ, BTC). Xong 2026-11-11: API Socrata `publicreporting.cftc.gov` trả 403, nên nguồn `cot` đọc file năm trên `www.cftc.gov` (lịch sử từ 2023, LLDD 02 §2.12). Panel "Vị thế trên thị trường tương lai" ở Hàng 3c trang Tổng quan: 11 thị trường, vị thế ròng theo % hợp đồng mở, hạng so với 3 năm. Báo cáo ngày 3/11/2026: khí tự nhiên và euro ở đáy 3 năm; quỹ quản lý tài sản mua ròng trái phiếu Mỹ 10 năm nhiều nhất 3 năm; managed money ở dầu WTI gần đáy dù đang có cú sốc năng lượng vùng Vịnh. Bản tin AI và "Điểm đáng chú ý" chưa đọc số liệu này.
  - [x] P/E, P/B của VN-Index. Xong 2026-12-01 (LLDD 02 §7.1d): nguồn `vnvalue` (VNDirect finfo `ratios`, theo ngày từ 12/2017), hai tile ở panel Thị trường Việt Nam kèm dòng "Cao hơn N% số phiên từ 2017". Ngày 30/11: P/E 10,39 (cao hơn 1% số phiên), P/B 1,77 (27%).
  - [ ] Dư nợ margin; số tài khoản mở mới (VSDC). Chưa dò nguồn.
- [x] **Góc nhìn nhà đầu tư Việt.** Bảng "Các lớp tài sản" có chế độ quy ra VND, kèm mốc lãi tiết kiệm 12 tháng, để trả lời "năm nay cái gì thắng tiền gửi". Cần dò nguồn lãi suất niêm yết của các ngân hàng lớn.

  Xong 2026-12-01 (LLDD 04 §3 Hàng 3, LLDD 02 §7.3): `vcb` đọc thêm lãi suất niêm yết của Vietcombank (JSON của trang lãi suất, 12 tháng: 5,4%/năm), panel có tab "Quy ra VND" với dòng tiền gửi 12 tháng mở ngày 1/1 và câu "Năm nay thắng tiền gửi ngân hàng: …". Chỉ Vietcombank (bốn ngân hàng quốc doanh niêm yết gần như nhau); trang không có lịch sử nên năm 2026 dùng lãi hôm nay cho cả năm, từ 2027 dùng lãi đã lưu ngày 1/1. Ngày 1/12: tiền gửi +4,9%; Brent, cổ phiếu mới nổi, S&P 500 và ACWI thắng, VN-Index −6,6%, vàng thế giới −17,3% tính bằng VND.
- [x] **Số liệu tháng của Việt Nam:** xuất khẩu (nhất là sang Mỹ), FDI giải ngân, tăng trưởng tín dụng, sản xuất công nghiệp. **Cần người dùng chọn** một trong hai cách:
  - form nhập tay ghi vào `kv`;
  - AI trích từ thông cáo của Cục Thống kê ngày mùng 6, có kiểm tra khoảng giá trị và gắn nhãn "AI trích".

  BR-22 đang để số của Cục Thống kê ngoài phạm vi, vì không có API và scrape dễ hỏng.

  Xong 2026-11-12: người dùng chọn AI trích. Nguồn `nso` (LLDD 02 §7.6, LLDD 05 §3e) đọc báo cáo tháng qua API WordPress của `nso.gov.vn`, model `fast` chỉ ra 12–14 số kèm đoạn trích, code giữ số khi đoạn trích có nguyên văn trong báo cáo, câu nêu đúng chỉ số và tháng, phép so sánh đúng và xuất − nhập = cán cân. Panel "Số liệu tháng" trên trang Việt Nam (Hàng 2a); CPI và GDP quý của Cục Thống kê cũng vào bảng sức khoẻ trang Vĩ mô khi mới hơn IMF/World Bank (tháng 10: CPI 5,09%; quý III: GDP 9,95%). Tăng trưởng tín dụng chỉ có trong báo cáo quý (9/2026: 10,89% so với cuối 2025). Lịch sử từ 1/2025 nạp dần, 3 báo cáo mỗi 10 phút.
- [x] **Chỉ số bất ngờ kinh tế Mỹ tự dựng.** Nguồn `calendar` thay toàn bộ danh sách mỗi lần chạy (`replaceItems`), nên số thực tế so với dự báo không được giữ lại. Cần lưu lịch sử này để tính chỉ số theo kiểu Citi Economic Surprise Index. Xong 2026-11-11 (LLDD 02 §5.2b, LLDD 04 §3b Hàng 10b): không sửa `calendar` mà lấy lịch kinh tế của Nasdaq (thực tế và dự báo đồng thuận từ 2023), nguồn `surprise`, hai chỉ số tăng trưởng và lạm phát trên trang Vĩ mô, cũng đưa vào nhận định vĩ mô tuần.

### P3: bố cục

- [x] **Sắp lại trang Tổng quan.** Trang dài khoảng 7.000px với 17 panel (23 panel từ 2026-11-11: thêm hai dải đầu trang, hàng địa chính trị dưới bản đồ và panel vị thế COT), và màn hình đầu là quả địa cầu, ít thông tin cho người đọc buổi sáng. Thứ tự đề xuất:
  - đầu trang: regime, "Có gì mới từ lần trước", Chủ đề chi phối, sự kiện hôm nay;
  - kế tiếp: bản tin;
  - bản đồ chuyển xuống dưới.

  Thẻ "Điểm đáng chú ý" ngày nào cũng giảng lại định nghĩa chỉ số; nên thu về một dòng "đổi gì, vì sao quan trọng", phần giải thích để ở chế độ mở rộng.

  Xong 2026-11-12 (LLDD 04 §3): đầu trang là "Có gì mới", "Chủ đề chi phối", rồi bản tin [xl:8] cạnh lịch "Sắp diễn ra" [xl:4] (bắt đầu bằng "Hôm nay"), rồi "Điểm đáng chú ý" toàn chiều ngang (3 cột); bản đồ và hàng địa chính trị xuống sau tin tức, Prediction lên cạnh tin tức. Thẻ "Điểm đáng chú ý" chỉ in một dòng do AI viết riêng (`line_en`/`line_vi` trong ghi chú `insights`, LLDD 05 §3a), ghi chú đầy đủ và phần giải thích nằm trong ngăn chi tiết khi bấm thẻ; ghi chú cũ hiện câu đầu cho tới lần viết lại (tối đa 12 giờ).
- [x] **Lọc kèo Polymarket** khi nguồn chạy lại. Bỏ các kèo từ 97% trở lên hoặc từ 3% trở xuống, vì không cho thêm thông tin (ví dụ kèo ngừng bắn Israel–Iran đang 100%). Xếp theo mức đổi xác suất trong 24 giờ. Xong 2026-11-12 (`lib/data/prediction.ts`, LLDD 04): lọc ở tầng đọc nên áp cả cho dữ liệu đang lưu; ẩn từng kết quả hiện ra (làm tròn) từ 97% trở lên hoặc từ 3% trở xuống (sự kiện bậc thang ngày như "ngừng bắn kéo dài tới…" giữ các mốc còn mở), bỏ sự kiện không còn gì, xếp theo mức đổi 24 giờ lớn nhất. Áp cho panel Prediction, kèo crypto và kèo của các chủ đề chi phối. Snapshot 12/11: còn 11/12 sự kiện ("Trung Quốc tấn công Đài Loan 1,35%" bị ẩn; ngừng bắn Israel–Iran chỉ còn các mốc từ 18/11, dưới 97%), thỏa thuận ngừng bắn năng lượng Nga–Ukraine (mốc 30/11 giảm 34 điểm trong 24 giờ) lên đầu.

## Review nội dung từng trang (2026-11-10)

Đọc lại 5 trang trên dữ liệu thật, tìm thông tin giá trị còn thiếu và chỗ một biểu đồ nói được nhiều hơn bảng hay số đơn lẻ. "Có sẵn" = dữ liệu đã nằm trong DB, chỉ cần query và giao diện. Endpoint ghi "thử 2026-11-10" là đã gọi thật, không cần key.

Đã làm trong lượt review:

- [x] **Thị trường thế giới** trên trang Tổng quan: 20 chỉ số chứng khoán chính (Mỹ, Canada, Brazil, Mexico, khu vực euro, Đức, Pháp, Ý, Anh, Nhật, Hàn, Đài Loan, Trung Quốc, Hồng Kông, Ấn Độ, Úc, Indonesia, Việt Nam), % phiên, 1 tuần, 1 tháng, từ đầu năm tô nền theo mức, sparkline 1 năm. Trước đó trang chủ chỉ có chỉ số Mỹ và VN-Index.
- [x] **Lạm phát và lãi suất điều hành** (trang chủ) dùng CPI tháng mới nhất thay cho ước tính năm của IMF. Trước đó lãi suất thực ở trang chủ lệch so với trang Vĩ mô (khu vực euro −0,6% so với −1,3%, Việt Nam −0,2% so với −0,6%).
- [x] **Giá trị khớp lệnh HOSE** cạnh dòng độ rộng (SSI đã trả `totalValue` nhưng chưa hiện).
- [x] **Top đồng coin** bỏ token neo giá quanh $1 như Figure Heloc (đứng #9, giá $1,04, gần như không biến động).

### Tổng quan

- [x] **Lịch: số thực tế và độ lệch so với dự báo.** Panel chỉ có dự báo và kỳ trước vì JSON của ForexFactory không có trường actual. Ý chính của lịch kinh tế là "cao hay thấp hơn dự báo". Cách rẻ: map các sự kiện Mỹ (CPI, Core CPI, NFP, thất nghiệp, Claims, GDP, PCE) sang series FRED đã có, sau giờ công bố thì hiện số thực tế và tô màu theo độ lệch. Xong 2026-11-10: 15 sự kiện Mỹ trong `config/calendar.ts` (thêm PPI, bán lẻ, lương giờ), nguồn `calendar` chạy mỗi giờ để có số sớm; mục có kết quả còn hiện 18 giờ.
- [x] **Bảng Hàng hoá** cạnh Thị trường thế giới: dầu WTI `CL=F`, khí Henry Hub `NG=F`, khí châu Âu `TTF=F`, bạc `SI=F`, lúa mì `ZW=F`, ngô `ZC=F` (Yahoo, thử 2026-11-10), cùng kiểu cột phiên / tuần / tháng / từ đầu năm. Năng lượng và lương thực là kênh lạm phát chính của các nước mới nổi, kể cả Việt Nam. Xong 2026-11-10: 11 mặt hàng, thêm gạo `ZR=F` và cà phê `KC=F` vì Việt Nam xuất khẩu nhiều.
- [x] **Biểu đồ lịch sử 2s10s và 10Y−3M (2 năm)** dưới đường cong lợi suất. Panel chỉ cho thấy hình dạng hôm nay, trong khi tín hiệu nằm ở quá trình đảo ngược rồi hết đảo ngược (suy thoái thường bắt đầu sau khi hết đảo ngược). Có sẵn: `fred:T10Y2Y`, `fred:T10Y3M`. Xong 2026-11-10, kèm dòng "dương/đảo ngược từ ngày X" cho từng chênh lệch.
- [x] **Biểu đồ hiệu suất các lớp tài sản từ đầu năm**: cột ngang cho cổ phiếu Mỹ, cổ phiếu thế giới, trái phiếu 10 năm, vàng, dầu, đồng, USD, Bitcoin, VN-Index. Trả lời câu "năm nay cái gì thắng". Có sẵn. Xong 2026-11-10; cổ phiếu thế giới, mới nổi và trái phiếu dùng ETF `ACWI`, `EEM`, `IEF` (chỉ tính giá).

### Vĩ mô thế giới

- [x] **Biểu đồ tăng trưởng – lạm phát bốn góc phần tư** (scatter): trục x là GDP so cùng kỳ so với mức bình thường của nước đó, trục y là CPI trừ mục tiêu, mỗi nền kinh tế một chấm, kèm đuôi 4 quý. Các góc lần lượt là ổn định, quá nóng, đình lạm và suy yếu, nên đọc được nhanh hơn hai cột tương ứng trong bảng sức khoẻ. Có sẵn (dữ liệu của bảng sức khoẻ). Xong 2026-11-10; đuôi 4 quý chỉ hiện khi rê chuột, vẽ hết một lúc thì rối thành búi.
- [x] **Biểu đồ nợ công so với cân đối ngân sách** (scatter, IMF 2026): góc nợ cao và thâm hụt lớn là vùng rủi ro tài khoá (Mỹ, Pháp, Brazil, Trung Quốc). Hiện bảng có hai cột tách rời. Có sẵn; muốn vẽ kích thước bong bóng theo GDP thì thêm IMF `NGDPD`. Xong 2026-11-10, chưa có kích thước bong bóng.
- [x] **Thị trường đang định giá Fed cắt hay tăng bao nhiêu**: lợi suất 1 năm hoặc 2 năm trừ lãi suất Fed hiệu dụng ra số bp kỳ vọng trong 12 tháng (cần thêm FRED `DFF` theo ngày), hoặc lấy đường đi theo từng cuộc họp từ Kalshi khi nguồn này chạy lại. Đây là con số giới đầu tư nhìn trước tiên sau mỗi lần CPI. Xong 2026-11-10: tile `fedPriced` (`calc:FEDPRICED_US` = DGS1 − DFF, bp) trong panel Tiền tệ; hôm nay +45 bp, tức thị trường nghiêng về tăng. Đường đi theo từng cuộc họp vẫn chờ Kalshi.
- [x] **Phân rã lạm phát Mỹ**: CPI so cùng kỳ theo nhóm năng lượng, thực phẩm, hàng hoá lõi, nhà ở, dịch vụ trừ nhà ở (FRED `CPIENGSL`, `CPIUFDSL`, `CUSR0000SACL1E`, `CUSR0000SAH1`, `CUSR0000SASLE`), vẽ small multiples hoặc cột. Cho biết lạm phát dai dẳng nằm ở đâu. Xong 2026-11-10: biểu đồ đường 24 tháng dưới tile Mỹ của panel Lạm phát; dịch vụ trừ nhà ở dùng `CUSR0000SASL2RS` (trừ tiền thuê nhà) thay cho `SASLE` (vẫn gồm nhà ở).
- [x] **Lịch vĩ mô quá ngắn:** panel mở 28 ngày nhưng ngoài tuần này chỉ còn lịch NHTW, vì ForexFactory chỉ có `ff_calendar_thisweek.json` (`nextweek` trả 404, thử 2026-11-10) và lịch ICS của BLS trả 403. Hướng thay: API lịch công bố của FRED (cần key miễn phí) hoặc tự khai ngày CPI/NFP/GDP/PCE trong `config/` giống `config/central-banks.ts`. Xong 2026-11-10: trang HTML lịch của FRED không cần key (`/releases/calendar?rid=&vs=&ve=`), nguồn `releases` lấy 7 bản tin Mỹ khoảng 1–2 tháng tới, hiện sau tuần của ForexFactory ở cả lịch trang chủ và trang Vĩ mô.
- [x] Chưa xem được Đồng hồ chu kỳ và Bản đồ thế giới bằng ảnh chụp headless (hai biểu đồ chỉ vẽ sau khi đo kích thước ở client), nên lượt review này chưa đánh giá phần hình của chúng. Xong 2026-11-10: `scripts/screenshot.mjs` (DevTools protocol, WebGL phần mềm) chụp được cả hai. Hai biểu đồ hiển thị đúng; bản đồ thiếu lớp `wh-map` nên nút zoom và dòng nguồn trắng ở chế độ tối, đã sửa.

### Việt Nam

Trang mỏng nhất: 5 panel, phần lớn là bảng tĩnh và không có biểu đồ lịch sử.

- [x] **Khối ngoại mua/bán ròng HOSE**, chỉ số giới đầu tư Việt Nam xem hằng ngày. Response SSI hiện dùng đã có `totalBuyForeignQtty` / `totalSellForeignQtty` nhưng chỉ là khối lượng cổ phiếu. Cần dò endpoint có giá trị VND (SSI iBoard, VNDirect `api-finfo.vndirect.com.vn`, DNSE) và lịch sử theo ngày. Xong 2026-11-10: nguồn `vnflows` (VNDirect `api-finfo.vndirect.com.vn/v4/foreigns`, giá trị VND, lịch sử từ 2018), panel Khối ngoại với cột 40 phiên và tổng 5/20 phiên, từ đầu năm.
- [x] **Biểu đồ chênh lệch vàng SJC so với thế giới theo thời gian.** Đây là câu chuyện chính của giá vàng trong nước (hôm nay +13,8 triệu, +10,9%), nhưng panel chỉ có con số hôm nay. Vàng thế giới và USD/VND có 1 năm; giá SJC chỉ có từ 2026-10-31 vì vang.today không có lịch sử. Biểu đồ sẽ dài dần, hoặc tìm thêm nguồn lịch sử SJC. Xong 2026-11-10: biểu đồ trong panel Giá vàng, từ 31/10 (17,7 triệu) đến hôm nay (13,9 triệu). vang.today không truy cập được từ 9/11 (nguồn đang dùng PNJ dự phòng), nên chưa có nguồn lịch sử SJC.
- [x] **Ba giá đô trên một biểu đồ**: Yahoo/liên ngân hàng, Vietcombank bán ra, USDT P2P, kèm đường chênh lệch P2P so với Vietcombank (cho thấy áp lực tỷ giá ngoài hệ thống). Vietcombank và P2P chỉ có lịch sử từ 31/10 và 3/11, nên cần đợi vài tuần dữ liệu. Xong 2026-11-10: biểu đồ trong panel Tỷ giá, kèm dòng chênh P2P − Vietcombank; dài dần theo ngày.
- [x] **Tỷ giá trung tâm NHNN và trần biên độ ±5%**: Vietcombank bán ra còn cách trần bao nhiêu là thước đo áp lực tỷ giá rõ nhất. `sbv.gov.vn` redirect 302 (thử 2026-11-10), cần dò trang hoặc API thật. Xong 2026-11-10: nguồn `sbvrate` đọc bản Techcombank đăng lại (JSON theo ngày, lịch sử từ 2023), đường trần biên độ trên biểu đồ giá đô và dòng "Vietcombank bán ra cách trần". Hôm nay 1.120 ₫ (4,2%).
- [x] **Lãi suất liên ngân hàng qua đêm** (NHNN công bố hằng ngày): tín hiệu thanh khoản hệ thống, từng vọt lên trên 10% trong các đợt căng thẳng. Chung hướng dò với tỷ giá trung tâm. Xong 2026-11-10: nguồn `ibrate` đọc câu cố định trong bản tin hằng ngày của Thời báo Ngân hàng (NHNN chặn Node), tile qua đêm ở panel Kinh tế Việt Nam; lịch sử từ 15/10/2026 và dài dần. Là văn xuôi nên dễ vỡ, nguồn sẽ báo lỗi khi câu đổi.
- [x] **Giá xăng dầu Petrolimex** (RON 95-V, E10, E5 RON 92, DO) và kỳ điều hành hằng tuần: ảnh hưởng trực tiếp đến CPI và chi phí sinh hoạt. Trang chủ `petrolimex.com.vn` trả 200 nhưng giá nạp bằng script, cần tìm API phía sau. Xong 2026-11-10: nguồn `petrolimex` (API cổng `portals.petrolimex.com.vn`, 6 mặt hàng, RON 95 nay là E10), panel Giá xăng dầu; API không có lịch sử nên mức đổi chỉ hiện từ kỳ điều hành sau.
- [x] **VN-Index so với khu vực**: cột ngang từ đầu năm của các chỉ số châu Á, tô nổi VN-Index, còn lại màu xám. Có sẵn sau khi thêm Thị trường thế giới (`getWorldMarkets`). Xong 2026-11-10.
- [x] **Lạm phát và lãi suất tái cấp vốn theo thời gian** (hai đường, lãi suất thực là khoảng giữa). Hiện chỉ có tile riêng lẻ và một dòng chữ. Có sẵn: `imf:CPI_M:VNM` từ 2023, `sbv:REFI` từ 2022. Xong 2026-11-10.
- [x] **Thiên tai gần Việt Nam**: lọc GDACS, EONET, USGS trong khung khoảng 5–25°B, 100–118°Đ (bão, lũ miền Trung) thành một danh sách trên trang này. Có sẵn từ dữ liệu bản đồ. Xong 2026-11-10; bão lấy khung rộng hơn (tới 135°Đ) vì đi từ biển Philippines vào.
- [x] **Lịch thị trường Việt Nam** (2026-11-10): ngày đáo hạn VN30F (thứ Năm thứ ba) và ngày Cục Thống kê công bố số liệu tháng (ngày 6), cùng họp FOMC.
- [x] Ngày đáo hạn VN30F lùi về phiên liền trước khi trùng ngày nghỉ. Xong 2026-11-10: `VN_MARKET_HOLIDAYS` trong `config/vietnam.ts` (2026 theo thông báo của HOSE; 2027 theo Thông báo 11483/TB-BNV ngày 9/10/2026: Tết 4–10/2, Quốc khánh 2–5/9, cộng Giỗ Tổ 16/4 và nghỉ bù 1/5 vào thứ Hai 3/5). Đến hết 2027 không kỳ đáo hạn nào trùng ngày nghỉ (2/2026 đã lùi về 13/2). **Mỗi tháng 12 thêm năm sau** khi HOSE công bố lịch nghỉ; HOSE chưa ra lịch 2027 riêng, có thì đối chiếu lại. Ngày 24/11 (Ngày Văn hoá Việt Nam) đến 26/10/2026 vẫn chưa có thông báo nghỉ giao dịch.
- [ ] Lịch thị trường Việt Nam, phần còn lại: kỳ review FTSE/MSCI và ngày ETF cơ cấu danh mục (cần ngày công bố chính thức, không tự suy). **FTSE xong 2026-12-01:** FAQ chính thức của FTSE Russell (v1.3, 8/2026) ghi ngày hiệu lực từng đợt: mở cửa thứ Hai 21/9/2026 (+10%), 22/3/2027 (+20%, tổng 30%), 21/6/2027 (+35%, 65%), 20/9/2027 (+35%, 100%); khai trong `FTSE_VN_TRANCHES` (`config/vietnam.ts`), hiện trong lịch thị trường Việt Nam và lịch của bản tin AI. Còn MSCI và MarketVector (quỹ VNM). Tìm ngày 2026-11-10: FTSE nâng hạng Việt Nam lên thị trường mới nổi thứ cấp từ 21/9/2026, đưa vào chỉ số qua 4 đợt (9/2026, 3/2027, 6/2027, 9/2027; báo chí ghi tỷ trọng 10/20/35/35%). Chưa tìm được lịch review chính thức của FTSE Russell (GEIS) và MarketVector (quỹ VNM) cho từng đợt, mới có báo chí; cần đọc lịch trên trang FTSE Russell rồi khai trong `config/`.
- [x] VN30, HNX-Index, UPCoM và heatmap VN30 (treemap theo vốn hoá, màu theo % ngày): cần dò endpoint SSI cho từng mã. Xong 2026-11-10: nguồn `vnstocks` (giá SSI, lịch sử chỉ số và số cổ phiếu lưu hành từ VNDirect vì lịch sử HNX/UPCoM của SSI bị chia 1000), 3 tile mới và panel Cổ phiếu VN30 kèm mã khối ngoại mua/bán ròng nhiều nhất.

### Crypto

- [x] **Lịch sử hợp đồng mở và tỷ lệ long/short trên Binance**: `fapi.binance.com/futures/data/openInterestHist` và `globalLongShortAccountRatio` (`period=1d`, tối đa 30 ngày; thử 2026-11-10). Biểu đồ OI so với giá cho thấy đòn bẩy đang tích tụ; hiện panel chỉ có một con số OI. Thêm lịch sử funding (`fapi/v1/fundingRate`). Xong 2026-11-10: panel Đòn bẩy BTC (hợp đồng mở tính bằng BTC so với giá, cùng đưa về 100; long/short; funding quy năm), series dài dần vì Binance chỉ trả 30 ngày.
- [x] **Dòng tiền ETF Bitcoin giao ngay** theo ngày, chỉ báo dòng tiền tổ chức được theo dõi nhiều nhất. Farside trả 403 Cloudflare (thử 2026-11-10); cần dò SoSoValue hoặc nguồn khác. Xong 2026-11-10: SoSoValue cũng 403; dùng bảng HTML của bitbo.io (nguồn `etfflows`, khoảng 10 phiên theo quỹ), panel Dòng tiền ETF bitcoin, lịch sử dài dần.
- [x] **Treemap top coin** theo vốn hoá, tô màu theo % 24 giờ hoặc 7 ngày: nhìn một lần biết thị trường đỏ hay xanh và tiền đang vào đâu. Có sẵn. Xong 2026-11-10.
- [x] **Biểu đồ ETH/BTC 1 năm**: thước đo quen thuộc cho mùa altcoin. Có sẵn (`yahoo:ETH-USD`, `yahoo:BTC-USD`). Xong 2026-11-10.
- [x] **TVL và phí theo chain** từ DefiLlama (`api.llama.fi/v2/chains`, thử 2026-11-10): hoạt động on-chain đang dồn về đâu. Xong 2026-11-10: panel Chain: TVL và phí (10 chain, thay đổi 7/30 ngày, phí 30 ngày và tuần so tuần).

### Công nghệ

- [x] **Trạng thái dịch vụ: tách sự cố kéo dài.** AWS hiện "Gián đoạn lớn" liên tục vì hai sự cố vùng Bahrain và UAE mở từ 1–2/3/2026. Bảng vì thế không trả lời được câu "hôm nay có gì hỏng". Đề xuất: sự cố mở quá 14 ngày xếp vào nhóm "ngừng dài hạn", vẫn liệt kê nhưng không tính vào mức tổng và dòng "N/8 dịch vụ đang báo sự cố". Xong 2026-11-10 (`splitStatus`).
- [x] **Gom tin trùng** ở các panel tin: tin công nghệ hôm nay có khoảng 10 bài về cùng vụ Jensen Huang. Gom theo cụm (tiêu đề gần giống hoặc cùng thực thể) thành một dòng "N bài", để chỗ cho tin khác. Xong 2026-11-10: `clusterStories` (từ chung có trọng số idf, ngưỡng 0,35) áp cho mọi panel tin; vụ Jensen Huang còn 1 dòng "+13 bài cùng chuyện" ở trang Công nghệ. Vẫn có thể gộp nhầm hai sự kiện na ná (hai tàu mắc cạn cùng ngày), nên các tiêu đề bị gộp luôn mở xem được.
- [x] **Model AI: chất lượng so với giá** (scatter giá đầu vào/ra so với điểm benchmark). Bảng OpenRouter hiện chỉ có giá, không cho biết model nào đáng tiền. Cần nguồn điểm: bảng xếp hạng LMArena hoặc API Artificial Analysis (cần key miễn phí), chưa thử. Xong 2026-11-10: LMArena công bố bảng xếp hạng thành dataset trên Hugging Face (lmarena.ai bị Cloudflare chặn); nguồn `arena` nối điểm với giá OpenRouter (69/100 model), panel scatter trục giá logarit trên trang Công nghệ.
- [x] **Treemap cổ phiếu công nghệ** theo vốn hoá, màu theo % ngày. Có sẵn từ bảng hiện tại. Xong 2026-11-10, là tab Bản đồ trong panel cổ phiếu.
- [x] **Lỗ hổng KEV theo hãng** (cột ngang 90 ngày: Microsoft, Ivanti, Cisco…): cho thấy sản phẩm nào đang bị nhắm nhiều nhất, thay vì chỉ một danh sách theo ngày. Xong 2026-11-10: nguồn `kev` lưu thêm `kev_vendors` (90 ngày và 1 năm).

## Trang Vĩ mô thế giới: chỗ còn thiếu sau Phase 2

Phase 2 (sáu panel theo chủ đề và Lịch vĩ mô) xong ngày 2026-11-09. Còn lại:

- [x] **CPI tháng cho khu vực euro, Pháp, Ý, Mexico, Nhật** (2026-11-09): nguồn `imfcpi` (IMF CPI dataset, không cần key) có cả 16 nước đến 9/2026; trang lấy số mới hơn giữa OECD và IMF. Lợi suất 10 năm của Indonesia lấy từ CNBC (`cnbc`) vì OECD dừng ở 12/2024.
- [x] **Lợi suất 10 năm của Việt Nam:** HNX có đường cong lợi suất theo ngày (LLDD 02 §7.5) nhưng `hnx.vn` thiếu chứng chỉ trung gian nên Node không kết nối được. Cần quyết định cách bổ sung chứng chỉ trước khi tích hợp. Xong 2026-11-10 mà không cần HNX: bản tin hằng ngày của Thời báo Ngân hàng có lợi suất TPCP thứ cấp (10 năm 4,47%), nguồn `ibrate` lưu `vn:GB10Y`, bảng sức khoẻ dùng làm `y10` của Việt Nam. Đường cong đầy đủ của HNX vẫn cần xử lý chứng chỉ nếu muốn.
- [x] **Thất nghiệp tháng của Brazil** (2026-11-10): nguồn `ibge` (API SIDRA của IBGE, không cần key, bình quân trượt 3 tháng, đến 9/2026: 5,2%), ở cột thất nghiệp của bảng sức khoẻ và small multiples. Số chưa điều chỉnh mùa vụ nên màu so cùng tháng năm trước (`uneNsa`); nếu dùng quy tắc Sahm thì quý I nào cũng báo động nhầm (3/2026 là +1,0 điểm % so với đáy dù giảm so cùng kỳ).
- [x] **Thất nghiệp tháng của Ấn Độ:** PLFS hằng tháng của MoSPI có sẵn và không cần key (`api.mospi.gov.in`, từ 4/2025, 9/2026: 5,0%), nhưng server không hỗ trợ secure renegotiation nên Node báo `ERR_SSL_UNSAFE_LEGACY_RENEGOTIATION_DISABLED` (curl thì chạy). **Cần người dùng quyết** có bật `SSL_OP_LEGACY_SERVER_CONNECT` riêng cho host này không (nới TLS, giống ca chứng chỉ của `hnx.vn`). URL và bộ lọc đã chốt (LLDD 02 §2.11); quyết xong thì nguồn chỉ khoảng 50 dòng, cùng kiểu `ibge`, khai `une: "mospi:UNE:IND"` cho Ấn Độ. Xong 2026-11-12: người dùng chọn nới TLS riêng cho host này; nguồn `mospi` (LLDD 02 §2.11b) gọi qua một `https.Agent` riêng, 17 tháng (4/2025–9/2026, thiếu 3/2026), Ấn Độ có `uneNsa` như Brazil.
- [ ] **Thất nghiệp tháng của Trung Quốc, Indonesia, Việt Nam:** không có nguồn. NBS chặn (403 WAF), DBnomics NBS dừng ở 6/2026, ILOSTAT không có từ 2025; Indonesia chỉ công bố tháng 2 và 8, Việt Nam theo quý. Đang dùng ước tính năm của IMF.
- [ ] **Lịch NHTW:** thêm ngày 2027 của Bank Indonesia và Banxico (thường công bố tháng 12) và của RBI từ tháng 4/2027 (thường công bố tháng 3) vào `config/central-banks.ts`. Kiểm tra 2026-11-10: cả BI lẫn Banxico chưa công bố lịch 2027 (lịch 2026 của BI ra ngày 23/12/2025). Kiểm tra lại 2026-12-01: vẫn chưa; từ nay panel lịch hiện chấm vàng khi lịch của một ngân hàng còn dưới 60 ngày (`calendarRunway`). Ngày LPR đang chỉ lùi qua cuối tuần, chưa tính ngày lễ Trung Quốc; đến hết 2027 không có ngày 20 nào rơi vào kỳ nghỉ lễ (kiểm tra 2026-11-09), nên chưa cần làm trước khi Trung Quốc công bố lịch nghỉ 2028.

## Trang Vĩ mô thế giới: Phase 3

- [x] AI viết nhận định vĩ mô hằng tuần từ các con số trên trang (nguồn `macronote`, LLDD 05 §3b), kèm ngân sách lượt gọi cho gói Gemini miễn phí (LLDD 05 §4.1). Xong 2026-11-09.
- [x] Bản đồ thế giới tô màu theo tăng trưởng GDP hoặc lạm phát (IMF, khoảng 220 nền kinh tế; LLDD 04 §3b). Xong 2026-11-09.

## Trang Công nghệ

Phase 1 xong ngày 2026-11-09 (BR-23, LLDD 04 §3d, nguồn ở LLDD 02 §8b): cổ phiếu công nghệ, trạng thái dịch vụ, model AI mới, nghiên cứu AI, lỗ hổng CISA KEV, Hacker News, tin công nghệ.

Phase 2, phần "insight" (đã thử endpoint ngày 2026-11-09, đều chạy không cần key):

- [ ] **Capex AI của 4 hyperscaler** (MSFT, GOOGL, AMZN, META) theo quý từ SEC EDGAR XBRL (`data.sec.gov/api/xbrl/companyconcept/<CIK>/us-gaap/PaymentsToAcquirePropertyPlantAndEquipment.json`). SEC yêu cầu User-Agent có tên và email liên hệ: cần người dùng chọn email trước khi tích hợp.
- [x] **Doanh thu tháng của TSMC** từ TWSE OpenAPI (`openapi.twse.com.tw/v1/opendata/t187ap05_L`, mã 2330), có khoảng ngày 10 hằng tháng. Xong 2026-11-10: nguồn `twse` cho TSMC và 6 hãng chuỗi máy chủ AI (Hồng Hải, Quanta, Wistron, MediaTek, ASE, Delta), panel Chuỗi phần cứng AI Đài Loan. TSMC tháng 9: +54,6% so cùng kỳ.
- [x] **Việc làm công nghệ:** chỉ số tin tuyển lập trình viên của Indeed (FRED `IHLIDXUSTPSOFTDEVE`), sản lượng bán dẫn Mỹ (FRED `IPG3344S`), số tin trong luồng "Who is hiring" hằng tháng của HN (Algolia, `author_whoishiring`). Xong 2026-11-10: panel Tuyển dụng công nghệ (tile Indeed, sản lượng bán dẫn, HN "Who is hiring?" theo tháng đã kết thúc, nguồn `hnhiring`).
- [x] **Phiên bản và ngày hết hỗ trợ** của công cụ đang dùng (Next.js, React, Node, TypeScript…): GitHub `releases.atom`, endoflife.date; ngày EOL đưa vào panel Lịch. Xong 2026-11-10: nguồn `eol` (endoflife.date + npm cho TypeScript), panel Phiên bản và hết hỗ trợ. Trang Công nghệ chưa có panel Lịch nên hạn EOL nằm trong panel này. PostgreSQL 14 hết hỗ trợ 12/11/2026.
- [x] **Nhận định công nghệ tuần do AI viết** từ tin, model mới, lỗ hổng mới (cùng ngân sách lượt gọi với `macronote`). Xong 2026-11-10: nguồn `technote` (LLDD 05 §3c), panel "Công nghệ tuần này"; cần còn 3 lượt model `brief` trong ngày, `BRIEF_RESERVE` của `insights` tăng lên 5. Máy này chưa có `AI_API_KEY` nên chưa chạy thật với model, mới kiểm tra đầu vào.

Phase 3:

- [x] Xu hướng lượt tải npm và PyPI (`api.npmjs.org/downloads`, `pypistats.org`). Xong 2026-11-10: nguồn `pkgtrends` (14 gói, tổng theo tuần trọn), panel Lượt tải thư viện trên trang Công nghệ.
- [x] Lượng tính toán huấn luyện của các model hàng đầu (Epoch AI, CSV `notable_ai_models`). Xong 2026-11-10: nguồn `epoch`, panel Lượng tính toán huấn luyện (12 lần lớn nhất, tiên phong tăng khoảng 4,8× mỗi năm từ 2018).
- [ ] Mất Internet theo quốc gia (IODA) làm một lớp trên bản đồ trang chủ. Đã thử 2026-11-10, chưa làm vì tín hiệu quá nhiễu để đưa thẳng lên bản đồ: `api.ioda.inetintel.cc.gatech.edu/v2/outages/events?entityType=country` (không cần key) trả 159 sự kiện trong 2 ngày, phần lớn là nhiễu BGP 1 giờ ở hàng chục đảo nhỏ cùng một phút (lỗi đo), còn "sự cố" lớn nhất là Trung Quốc theo tín hiệu Google (gtr), tức kiểm duyệt chứ không phải mất mạng. Nếu làm: chỉ lấy `bgp`, điểm ≥ 1000, dài ≥ 2 giờ, bỏ các sự kiện bắt đầu cùng 10 phút ở ≥ 5 nước; cần thêm bảng toạ độ tâm nước theo mã ISO2 (file `countries-110m.json` chỉ có ISO3, không có điểm đặt nhãn). Ngày thử, bộ lọc này còn Ethiopia 20 giờ, Namibia, Réunion, Venezuela 29 giờ, Gibraltar 118 giờ, chưa đối chiếu được với tin tức.
- [x] Lobsters bên cạnh Hacker News; bão từ Kp (NOAA SWPC) và lịch phóng tên lửa trên trang này. Xong 2026-11-10: tab Lobsters trong panel "Dân lập trình đang đọc gì", panel Không gian (Kp theo NOAA SWPC, lịch phóng).

## Trang Việt Nam

Trang `/vi/vietnam` xong ngày 2026-11-09 (BR-22, LLDD 04 §3c). Việt Nam cũng là hàng cuối trên trang Vĩ mô thế giới để so với các nước khác.

- [x] Gom những gì đã có: VN-Index và độ rộng thị trường, USD/VND (Yahoo, Vietcombank), USDT/VND P2P, vàng SJC và chênh lệch với giá thế giới, tin VnExpress.
- [x] Vĩ mô năm từ IMF: bảng 5 năm trước đến 2 năm sau, kèm trung bình nhóm mới nổi. World Bank WDI không thêm gì so với IMF nên bỏ.
- [x] Lãi suất điều hành NHNN: khai báo tay trong `config/policy-rates.ts`, nguồn `sbv` ghi thành series `sbv:REFI` và báo lỗi khi quá 180 ngày chưa kiểm tra lại (2026-11-09).
- [x] CPI tháng: IMF CPI dataset có Việt Nam đến 9/2026 (`imf:CPI_M:VNM`). GDP quý: World Bank GEM (`wb:GDP:VNM`), chậm khoảng một quý so với Tổng cục Thống kê.
- [ ] Không có nguồn miễn phí: PMI Việt Nam (S&P Global).
