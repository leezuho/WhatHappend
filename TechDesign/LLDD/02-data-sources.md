# LLDD 02 — Data sources

> Phiên bản 0.3 · Ngày 2026-10-31 · Trạng thái: Đã triển khai
> Liên quan: [HLDD](../HLDD/HLDD.md) · [01 Database schema](01-database-schema.md) · [03 Worker và framework nguồn](03-worker-and-sources-framework.md) · [05 AI pipeline](05-ai-pipeline.md)
> Mã nguồn: `lib/sources/<id>.ts`, `lib/ai/{translate,brief}.ts`, `config/{sources,series,feeds,countries,macro,cities,fomc}.ts`

Mọi endpoint dưới đây đã được kiểm chứng thực tế ngày 2026-10-31 từ máy phát triển. Tất cả đều **không cần API key**, trừ hai nguồn AI cần `AI_API_KEY` (Gemini hoặc Claude, xem [LLDD 05](05-ai-pipeline.md)). Phản hồi JSON luôn được kiểm bằng zod (`fetchJson`); sai định dạng thì lần chạy thất bại và ghi vào `source_status`, không ghi dữ liệu rác.

Từ 2026-12-01: nguồn thay cả danh sách mà bình thường luôn có mục (`hackernews`, `who`, `launches`, `wikipedia`, `kalshi`, `polymarket`, `usgs`, `eonet`, `gdacs`) FAIL khi nhận danh sách rỗng và giữ danh sách cũ (`nonEmpty`, LLDD 03 §6), thay vì làm trống panel mà không báo. Nguồn chạy được một phần (`fred`, `imf`, `oecd`, `bis`, `pkgtrends`, `imfcpi`, `sjc` khi dùng dự phòng, `calendar` khi lịch khai tay sắp hết) vẫn ok nhưng ghi chú phần thiếu vào `source_status.error` (LLDD 03 §2.2), panel hiện chấm vàng.

## 1. Tổng quan

| Id | Nhóm | Endpoint chính | Chu kỳ | Đích lưu |
|---|---|---|---|---|
| `yahoo` | Thị trường | `yahoo-finance2` (`quote`, `chart`) | 3 phút (lịch sử: 1 giờ) | `quotes`, `observations` `yahoo:<symbol>`, `items` `tech_caps` |
| `fred` | Vĩ mô Mỹ | `fred.stlouisfed.org/graph/fredgraph.csv` | 6 giờ | `observations` `fred:<code>`, chuỗi dẫn xuất `calc:GLOBAL_LIQ`, `calc:NETLIQ_US`, `calc:RECPROB_US`, `calc:FEDPRICED_US` |
| `imf` | Vĩ mô thế giới | IMF DataMapper API v1 | 24 giờ | `observations` `imf:<ind>:<iso3 hoặc nhóm>` |
| `bis` | Lãi suất điều hành, tỷ giá thực hiệu dụng, khoảng trống tín dụng | BIS SDMX `WS_CBPOL`, `WS_EER`, `WS_CREDIT_GAP` | 12 giờ | `observations` `bis:<area>`, `bis:REER:<area>`, `bis:GAP:<area>` |
| `oecd` | Vĩ mô thế giới | OECD SDMX REST (CSV) | 24 giờ | `observations` `oecd:<CLI\|CPI\|UNE\|GDP\|IRLT>:<area>` |
| `imfcpi` | CPI tháng | IMF SDMX REST `IMF.STA,CPI` (CSV) | 24 giờ | `observations` `imf:CPI_M:<mã DataMapper>` |
| `worldbank` | GDP quý (Việt Nam) | World Bank API v2, Global Economic Monitor | 24 giờ | `observations` `wb:GDP:<iso3>` |
| `cnbc` | Lợi suất 10 năm (Indonesia) | CNBC `ts-api` chart 1Y | 6 giờ | `observations` `cnbc:<symbol>` |
| `ibge` | Thất nghiệp tháng (Brazil) | IBGE SIDRA API, bảng 6381 | 24 giờ | `observations` `ibge:UNE:BRA` |
| `mospi` | Thất nghiệp tháng (Ấn Độ) | MoSPI PLFS API (TLS nới riêng cho host này) | 24 giờ | `observations` `mospi:UNE:IND` |
| `gpr` | Rủi ro địa chính trị | `data_gpr_daily_recent.xls` | 24 giờ | `observations` `gpr:GPRD`, `gpr:GPRD_MA7` |
| `gscpi` | Chuỗi cung ứng | NY Fed GSCPI CSV | 24 giờ | `observations` `nyfed:GSCPI` |
| `cot` | Vị thế trên thị trường tương lai | CFTC COT, file năm `fut_disagg_txt_<năm>.zip`, `fut_fin_txt_<năm>.zip` | 12 giờ | `observations` `cot:<KEY>:net`, `cot:<KEY>:oi` |
| `portwatch` | Địa chính trị | IMF PortWatch `Daily_Chokepoints_Data` (ArcGIS) | 12 giờ | `observations` `portwatch:<portid>`, `portwatch:<portid>:tanker` |
| `gprc` | Địa chính trị | `data_gpr_export.xls` (GPR theo nước, tháng) | 24 giờ | `observations` `gpr:C:<ISO3>` |
| `uspolicy` | Địa chính trị | OFAC Recent Actions (HTML), Federal Register API | 3 giờ | `items` `us_policy` |
| `rss` | Tin tức | 23 feed (`config/feeds.ts`): 5 báo crypto, 5 báo công nghệ | 10 phút | `articles` |
| `translate` | AI | Gemini hoặc Claude (tier `fast`) | 5 phút | cột `title_*`, `region`, `topic` |
| `brief` | AI | Gemini hoặc Claude (tier `brief`) | hằng ngày 06:00 VN | `briefs` |
| `usgs` | Bản đồ | USGS GeoJSON `4.5_week` | 10 phút | `events` (`earthquake`) |
| `gdacs` | Bản đồ | GDACS `geteventlist/SEARCH` | 30 phút | `events` |
| `eonet` | Bản đồ | NASA EONET v3 | 1 giờ | `events` |
| `gdelt` | Bản đồ | GDELT 2.0 events export (ZIP) | 15 phút | `events` (`conflict`, `protest`) |
| `wikipedia` | Xu hướng | Wikimedia top pageviews | 3 giờ | `items` `wiki_en`, `wiki_vi` |
| `hackernews` | Xu hướng | HN Algolia `front_page` | 20 phút | `items` `hn` |
| `calendar` | Lịch | ForexFactory this-week JSON, số thực tế từ FRED | 1 giờ | `items` `calendar` |
| `releases` | Lịch | Lịch công bố của FRED (HTML) | 24 giờ | `items` `us_releases` |
| `surprise` | Lịch | Lịch kinh tế Nasdaq `api.nasdaq.com/api/calendar/economicevents` (JSON) | 2 giờ (10 phút khi đang đọc lịch sử) | `observations` `surprise:<key>:actual`, `surprise:<key>:cons` |
| `launches` | Lịch | Launch Library 2 `2.3.0` | 3 giờ | `items` `launch` |
| `polymarket` | Dự đoán | Polymarket Gamma `events` | 15 phút | `items` `polymarket`, `polymarket_crypto` |
| `kalshi` | Dự đoán | Kalshi trade-api v2 (`KXFED`) | 15 phút | `items` `kalshi_fed` |
| `co2` | Môi trường | NOAA GML Mauna Loa CSV | 24 giờ | `observations` `noaa:co2`, `noaa:co2:monthly` |
| `gistemp` | Môi trường | NASA GISTEMP v4 CSV | 24 giờ | `observations` `giss:global` |
| `airquality` | Môi trường | Open-Meteo Air Quality | 1 giờ | `items` `airquality` |
| `who` | Sức khỏe | WHO Disease Outbreak News API | 6 giờ | `items` `who` |
| `vnindex` | Việt Nam | SSI iBoard | 3 phút | `quotes`, `observations` `vn:VNINDEX`, `items` `vn_breadth` |
| `vnstocks` | Việt Nam | SSI iBoard, VNDirect | 5 phút | `quotes`, `observations` `vn:VN30`, `vn:HNX`, `vn:UPCOM`, `items` `vn30`, `kv` `vnstocks:shares` |
| `vnflows` | Việt Nam | VNDirect finfo | 30 phút | `observations` `vnd:FOREIGN_NET/BUY/SELL:VNINDEX` |
| `vnvalue` | Việt Nam | VNDirect finfo `ratios` | 6 giờ | `observations` `vnd:PE:VNINDEX`, `vnd:PB:VNINDEX` |
| `sbvrate` | Việt Nam | Techcombank (bản sao tỷ giá trung tâm NHNN) | 6 giờ | `observations` `sbv:CENTRAL`, `kv` `sbvrate:backfilled-to` |
| `petrolimex` | Việt Nam | API cổng Petrolimex | 1 giờ | `items` `fuel_vn`, `observations` `petrolimex:<ID>:z1` |
| `ibrate` | Việt Nam | Thời báo Ngân hàng (bản tin "Điểm lại thông tin kinh tế") | 6 giờ | `observations` `sbv:IB_ON`, `sbv:IB_1W`, `sbv:IB_2W`, `sbv:IB_1M`, `kv` `ibrate:done` |
| `ibfriday` | Việt Nam | Thời báo Tài chính Việt Nam (bài tuần "Thị trường tiền tệ tuần …"), số thứ Sáu do AI trích (cần AI) | 6 giờ | `observations` `sbv:IB_ON`, `sbv:IB_1W`, `sbv:IB_2W`, `sbv:IB_1M` (thứ Sáu), `kv` `ibfriday:columns` |
| `nso` | Việt Nam | Báo cáo tình hình kinh tế – xã hội hằng tháng của Cục Thống kê (WordPress `nso.gov.vn`), số do AI trích (cần AI) | 6 giờ (10 phút khi còn báo cáo cũ chưa đọc) | `observations` `nso:<KEY>`, `kv` `nso:reports`, `nso:pending` |
| `sjc` | Việt Nam | vang.today (dự phòng: PNJ) | 30 phút | `items` `gold_vn`, `observations` `goldvn:<code>:sell`, `calc:SJC_PREMIUM` |
| `vcb` | Việt Nam | Vietcombank exchange-rates JSON | 1 giờ | `items` `vcb`, `observations` `vcb:USD:sell` |
| `sbv` | Việt Nam | Không gọi mạng: lãi suất tái cấp vốn khai báo trong `config/policy-rates.ts` | 12 giờ | `observations` `sbv:REFI` |
| `gtrends` | Việt Nam | Google Trends RSS "Trending now" (geo=VN) | 30 phút | `items` `gtrends_vn` |
| `vnexpress` | Việt Nam | VnExpress gateway "Xem nhiều" 24 giờ | 30 phút | `items` `vne_top` |
| `macronote` | AI | Gemini hoặc Claude (tier `brief`), không gọi nguồn ngoài | mỗi tuần (thứ Hai giờ VN) | `kv` `macro:note` |
| `coingecko` | Crypto | CoinGecko `global`, `coins/markets`, `search/trending` | 5 phút | `quotes`/`observations` `cg:*`, `items` `crypto_global`, `crypto_top`, `crypto_trending` |
| `fng` | Crypto | alternative.me Fear & Greed | 1 giờ | `observations` `fng:crypto`, `items` `crypto_fng` |
| `deribit` | Crypto | Deribit DVOL (BTC) | 1 giờ | `observations` `deribit:DVOL-BTC` |
| `defillama` | Crypto | DefiLlama stablecoin charts, TVL và phí theo chain | 6 giờ | `observations` `llama:stablecoins`, `items` `llama_chains` |
| `mempool` | Crypto | mempool.space | 10 phút | `items` `btc_network` |
| `binance` | Crypto | Binance USDⓈ-M futures + P2P | 15 phút | `items` `crypto_perps`, `usdt_p2p`, `observations` `binance:USDTVND`, `binance:OI:BTC`, `binance:LSR:BTC`, `binance:FUNDAPR:BTC` |
| `etfflows` | Crypto | bitbo.io (bảng dòng tiền ETF bitcoin giao ngay) | 3 giờ | `observations` `etf:BTC:TOTAL`, `etf:BTC:<quỹ>`, `items` `btc_etf_latest` |
| `cloudstatus` | Công nghệ | Trang trạng thái AWS, Google Cloud, Azure, Cloudflare, GitHub, Vercel, OpenAI, Claude | 10 phút | `items` `status` |
| `openrouter` | Công nghệ | OpenRouter `api/v1/models` | 6 giờ | `items` `ai_models` |
| `huggingface` | Công nghệ | Hugging Face `api/daily_papers`, `api/models?sort=trendingScore` | 3 giờ | `items` `hf_papers`, `hf_models` |
| `kev` | Công nghệ | CISA Known Exploited Vulnerabilities (JSON) | 6 giờ | `items` `kev`, `kev_vendors` |
| `twse` | Công nghệ | TWSE OpenAPI (doanh thu tháng) | 12 giờ | `items` `tw_revenue`, `observations` `twse:REV:<mã>` |
| `hnhiring` | Công nghệ | HN Algolia + HN Firebase API | 24 giờ | `observations` `hn:WHOISHIRING` |
| `eol` | Công nghệ | endoflife.date, npm registry | 24 giờ | `items` `eol` |
| `arena` | Công nghệ | LMArena (Hugging Face dataset) + giá OpenRouter | 24 giờ | `items` `ai_value`, `ai_value_new` |
| `lobsters` | Công nghệ | lobste.rs/hottest.json | 30 phút | `items` `lobsters` |
| `spaceweather` | Công nghệ | NOAA SWPC (Kp, thang NOAA) | 1 giờ | `items` `spaceweather` |
| `pkgtrends` | Công nghệ | npm downloads API, pypistats.org | 24 giờ | `observations` `pkg:<npm|pypi>:<gói>` |
| `epoch` | Công nghệ | Epoch AI notable models (CSV) | 24 giờ | `items` `ai_compute` |
| `sec13f` | Công nghệ | SEC EDGAR (báo cáo 13F-HR), OpenFIGI (CUSIP → mã), Yahoo (giá, chia tách). Cần `SEC_USER_AGENT` | 6 giờ | `items` `fund13f` |

Chu kỳ khai báo trong `config/sources.ts` (`SOURCE_META`). Lịch FOMC và lịch họp các NHTW khác không lấy từ API mà đặt trong `config/fomc.ts` và `config/central-banks.ts` (§5.2).

## 2. Thị trường và vĩ mô

### 2.1 `yahoo` — Yahoo Finance (`lib/sources/yahoo.ts`)
- **Thư viện:** `yahoo-finance2` 4.0.5, khởi tạo `new YahooFinance({ suppressNotices: ["yahooSurvey"] })`.
- **Mã:** lấy từ `YAHOO_SYMBOLS` trong `config/series.ts`: `^GSPC`, `^IXIC`, `^TNX`, `DX-Y.NYB`, `^VIX`, `BZ=F`, `GC=F`, `HG=F`, `BTC-USD`, `USDVND=X`, `^MOVE`, cộng 11 cặp tiền của trang Vĩ mô (`FX_SYMBOLS` trong `config/countries.ts`: `EURUSD=X`, `GBPUSD=X`, `JPY=X`, `CAD=X`, `AUDUSD=X`, `KRW=X`, `CNY=X`, `INR=X`, `IDR=X`, `BRL=X`, `MXN=X`), cộng 19 chỉ số chứng khoán của bảng Thị trường thế giới (`WORLD_INDEX_SYMBOLS` trong `config/markets.ts`: `^RUT`, `^GSPTSE`, `^BVSP`, `^MXX`, `^STOXX50E`, `^GDAXI`, `^FCHI`, `FTSEMIB.MI`, `^FTSE`, `^N225`, `^KS11`, `^TWII`, `000001.SS`, `^HSI`, `^NSEI`, `^AXJO`, `^JKSE`; `^GSPC`, `^IXIC` đã có), cộng hàng hoá và lớp tài sản của trang Tổng quan (`MARKET_EXTRA_SYMBOLS` trong `config/markets.ts`: `CL=F`, `NG=F`, `TTF=F`, `SI=F`, `ZW=F`, `ZC=F`, `ZR=F`, `KC=F`, `ACWI`, `EEM`, `IEF`; thêm 2026-11-10, lịch sử TTF trên Yahoo chỉ có từ 10/2025), cộng 20 cổ phiếu của trang Công nghệ (`TECH_SYMBOLS` trong `config/tech.ts`) và `HKD=X` để quy đổi vốn hoá (`TECH_FX`). Cặp tiền và cổ phiếu không nằm trong `SERIES` nên không chạy trên ticker; chỉ số bán dẫn `^SOX` thì có (`SERIES.sox`).
- **Giá:** gọi `quote(symbols, { return: "array" })` một lần cho tất cả mã. Các trường dùng: Giá đúng bằng 0 (cả quote lẫn nến ngày) bị bỏ: đó là ô trống của Yahoo chứ không phải giá (30/11/2026: `^TNX` lưu 0 một lúc, dải "Có gì mới" báo lợi suất 10 năm giảm 485 bp trong phiên).
  - `regularMarketPrice`, `regularMarketChange`
  - `regularMarketChangePercent` (đã ở đơn vị %)
  - `regularMarketPreviousClose`: `sessionChange` chỉ giữ `regularMarketChange` khi giá − change khớp giá đóng cửa trước (sai số 0,1%), không khớp thì tính lại cả change lẫn % từ giá đóng cửa trước. Ngày 1/12/2026 từ 05:20 đến 05:25 UTC Yahoo trả `^VIX` change −23,81 (đúng bằng giá đóng cửa trước, như thể giá về 0) và −52%, trong khi giá 21,96 và giá đóng cửa trước 23,81 vẫn đúng; chính khung giờ này để lại 7 dòng `vix:day:-` từ −44% đến −53% trong `changes` (12–27/11). Crypto không kiểm, vì change của Yahoo cho crypto tính từ mốc khác giá đóng cửa trước (BTC 1/12: +223,6, trong khi giá cao hơn "giá đóng cửa trước" 668,8); khi không có giá đóng cửa trước, change ngụ ý mốc ≤ 0 thì bỏ.
  - `regularMarketTime` (kiểu `Date`), `marketState`
  - Kết quả ghi vào `quotes`.
  - Yahoo có lúc trả quote dưới tên khác của cùng cặp tiền (`USDINR=X` cho `INR=X`): `requestedSymbol` đưa về mã đã hỏi. Trước 2026-12-01 quote được ghi dưới tên Yahoo trả, nên `INR=X` "không có quote" 158 lần từ 17/11 trong khi 11 dòng `yahoo:USD…=X` thừa nằm trong `quotes`. Mỗi lần chạy xoá dòng `quotes` của mã Yahoo không còn trong `YAHOO_SYMBOLS`.
- **Lịch sử:** gọi `chart(symbol, { period1, interval: "1d" })`, **tối đa 1 lần/giờ** (mốc thời gian lưu ở `kv['yahoo:history']`).
  - Mã có dưới 200 điểm thì backfill 430 ngày (để z-score 1 năm của Risk Regime đủ dữ liệu); các lần sau chỉ lấy 10 ngày.
  - Nến ngày rơi vào thứ Bảy, Chủ nhật (theo giờ sàn) bị bỏ, trừ crypto (`meta.instrumentType = CRYPTOCURRENCY`), và nến cuối tuần đã lưu bị xoá (`sessionBars`, 2026-12-01). Hợp đồng tương lai và tiền tệ mở phiên từ tối Chủ nhật, và Yahoo giữ một nến Chủ nhật cho đoạn phiên ngắn đó: vàng 22/11/2026 là 3.610,7, nằm giữa 3.515,4 thứ Sáu và 3.651,4 thứ Hai. Nến đó thành mốc "1 tuần" vào Chủ nhật và được tính là một phiên của thước đo DXY.
  - Quote đã cũ hơn một ngày mà vẫn cũ hơn nến ngày mới nhất thì được thay bằng quote dựng từ hai nến cuối (`quoteFromBars`, `marketState = CLOSED`): quote cà phê `KC=F` đứng 115 giờ cuối tháng 11/2026 trong khi lịch sử ngày đã có các phiên sau. Điều kiện "cũ hơn một ngày" để không thay quote đang chạy đầu phiên của sàn mở trước nửa đêm UTC (Sydney).
  - Riêng cổ phiếu của trang Công nghệ thì lần nào cũng lấy lại đủ 430 ngày. `close` của Yahoo đã điều chỉnh theo chia tách (FPT chia 11:10 tháng 9/2026: giá 31/12/2025 hiện là 87.091 thay vì 95.800) nhưng chưa điều chỉnh cổ tức tiền mặt. Sau mỗi lần chia tách, Yahoo viết lại cả lịch sử, nên chỉ ghi đè 10 ngày sẽ làm sai % 30 ngày và % từ đầu năm.
- **Vốn hoá:** sau khi ghi giá, `quote` của các mã trong `TECH_SYMBOLS` còn cho `marketCap` (theo đồng tiền của sàn) và `currency`; ghi vào `items` `tech_caps` (`data = { cap, currency }`). Trang quy ra USD bằng `KRW=X`, `HKD=X`, `USDVND=X` (`lib/data/tech.ts`); thiếu tỷ giá thì hiện "—" thay vì một con số sai.
  - Ngày của mỗi nến tính theo `meta.exchangeTimezoneName` để sàn châu Á không bị lệch một ngày.
- **Lưu ý:**
  - Mã không tồn tại bị bỏ qua mà không báo lỗi; worker log `no quote for: …`.
  - `close` có thể là `null` (ví dụ `^MOVE`, `BTC-USD`), nên phải lọc.
  - `^TNX` là lợi suất tính bằng %, không phải ×10.
  - `chart` đôi khi trả payload sai schema cho một mã (đã gặp với `^STOXX50E` ngày 2026-11-10); source log `history <mã>: …` rồi chạy tiếp, lượt sau tự backfill lại.
  - Yahoo chỉ có giá hiện tại của `^VNINDEX.VN`, không có lịch sử, vì vậy VN-Index lấy từ SSI.

### 2.2 `fred` — FRED, không cần key (`lib/sources/fred.ts`)
- **URL:** `https://fred.stlouisfed.org/graph/fredgraph.csv?id=<CODE>&cosd=<YYYY-MM-DD>`, lấy 3 năm gần nhất; riêng `FRED_LONG_CODES` (`VIXCLS`, `SP500`, `BAA10Y`, `T10Y2Y`, `STLFSI4`) lấy 10 năm cho Risk Regime (LLDD 06 §2). Các series ICE BofA như `BAMLH0A0HYM2` chỉ còn 3 năm trên FRED (bắt đầu 2023-11-13 dù `cosd` sớm hơn, thử 2026-11-11); `SP500` tối đa 10 năm.
- **Mã:** lấy từ `FRED_CODES`:
  - Các series trong `config/series.ts`: `T10Y2Y`, `DGS2`, `BAMLH0A0HYM2`, `STLFSI4`, `ICSA`, `SAHMREALTIME`, `GDPNOW`, `WALCL`, `T5YIFR`, `CPIAUCSL`, `FEDFUNDS`, `USEPUINDXD`.
  - Các kỳ hạn của đường cong lợi suất: `DGS1MO` … `DGS30`.
  - Trang Vĩ mô: `DTWEXBGS` (USD rổ rộng), `PALLFNFINDEXM` (giá hàng hoá IMF), `GEPUCURRENT` (bất định chính sách toàn cầu), và đầu vào của chuỗi dẫn xuất (`FRED_CALC_CODES`): `ECBASSETSW` (€ triệu), `JPNASSETS` (100 triệu yên), `DEXUSEU`, `DEXJPUS`, `T10Y3M`, `RRPONTSYD` ($ tỷ, ngày), `WTREGEN` ($ triệu, tuần), `DFF` (lãi suất Fed hiệu dụng, ngày). Riêng cho Risk Regime (`REGIME_IDS`): `VIXCLS`, `SP500` (lịch sử dài của VIX và S&P, Yahoo chỉ giữ khoảng 14 tháng) và `BAA10Y` (chênh lệch Baa − 10 năm). CPI Mỹ theo nhóm (`US_CPI_PARTS` trong `config/macro.ts`, chỉ số đã điều chỉnh mùa vụ): `CPIENGSL`, `CPIUFDSL`, `CUSR0000SACL1E`, `CUSR0000SAH1`, `CUSR0000SASL2RS`.
  - Panel chủ đề của trang Vĩ mô (`MACRO_US`, `RECESSION_SIGNALS`): `WEI`, `CFNAI`, `INDPRO`, `RSAFS`, `CPILFESL`, `PCEPILFE`, `PFOODINDEXM`, `NFCI`, `DFII10`, `PAYEMS`, `UNRATE`, `UMCSENT`, `GFDEGDQ188S`, `A091RC1Q027SBEA`, `BAMLC0A0CM`, `BAMLEMCBPIOAS`, `RECPROUSM156N`, `T10Y3M`. Chuỗi lưu dạng mức (chỉ số giá, số việc làm) nhưng hiển thị dạng thay đổi thì khai `transform` trong `SeriesDef` (`yoy`: so cùng kỳ; `diff`: so kỳ trước) và `scale`; phép đổi nằm ở `displayPoints()` trong `lib/data/series.ts`, dùng chung cho ô KPI và drawer.
- **Chuỗi dẫn xuất:** cuối mỗi lần chạy, `writeDerived()` tính lại từ dữ liệu đã lưu (hàm thuần trong `lib/signals/macro.ts`):
  - `calc:GLOBAL_LIQ`: `WALCL + ECBASSETSW × DEXUSEU + JPNASSETS × 100 / DEXJPUS`, đơn vị $ triệu, theo ngày của `WALCL`. Tuần nào thiếu đầu vào (ECB cũ hơn 14 ngày, BOJ cũ hơn 75 ngày, tỷ giá cũ hơn 10 ngày) thì bỏ qua chứ không cộng thiếu.
  - `calc:NETLIQ_US`: thanh khoản ròng Mỹ = `WALCL / 1000 − RRPONTSYD − WTREGEN / 1000`, đơn vị $ tỷ, theo ngày của `WALCL`. Tuần nào RRP cũ hơn 7 ngày hoặc TGA cũ hơn 10 ngày thì bỏ qua.
  - `calc:FEDPRICED_US`: `(DGS1 − DFF) × 100`, đơn vị bp, theo ngày của `DGS1`, DFF lấy giá trị đang hiệu lực (cũ tối đa 5 ngày). Âm = thị trường kỳ vọng lãi suất bình quân 12 tháng tới thấp hơn hiện nay. Tín phiếu thường lệch nhẹ so với lãi suất điều hành kỳ vọng nên chỉ là ước lượng.
  - `calc:RECPROB_US`: mô hình probit của NY Fed, `Φ(−0,5333 − 0,6330 × s) × 100` với `s` là chênh lệch 10Y–3M bình quân tháng; tháng hiện tại dùng các ngày đã có.
- **CSV:** header là `observation_date,<CODE>`; giá trị thiếu là ô rỗng (bản cũ dùng `.`, cả hai đều bị bỏ qua).
- **Cách gọi:** mỗi mã 1 request, cách nhau 300 ms. Nguồn chỉ FAIL khi hơn một nửa số mã lỗi; ít hơn thì vẫn ok nhưng ghi chú `missing N of 62: <mã>` (LLDD 03 §2.2, panel hiện chấm vàng).
- **Lưu ý:**
  - API JSON (`api.stlouisfed.org`) bắt buộc có key, trả 400 *"api_key is not set"*. Bản CSV công khai thì không cần.
  - Có thể gộp nhiều mã vào một request (`id=A,B&cosd=d1,d2`), nhưng nếu các mã **khác tần suất** thì FRED trả về **ZIP** chứ không phải CSV. Vì vậy ta gọi từng mã.

### 2.3 `imf` — IMF DataMapper (`lib/sources/imf.ts`)
- **URL:** `https://www.imf.org/external/datamapper/api/v1/<IND>`, `IND` lấy từ `IMF_INDICATORS`: `PCPIPCH` (lạm phát), `NGDP_RPCH` (tăng trưởng GDP thực), `LUR` (thất nghiệp), `GGXWDG_NGDP` (nợ công % GDP), `GGXCNL_NGDP` (cân đối ngân sách % GDP), `BCA_NGDPD` (vãng lai % GDP).
- **Định dạng:** `values[IND][ISO3][year] = number | null`; có cả giá trị dự báo đến 2031. Một số nền kinh tế trả `null` thay vì bảng năm.
- **Lưu:** 16 quốc gia trong `config/countries.ts` và 3 nhóm `IMF_GROUPS` (`WEOWORLD` thế giới, `ADVEC` kinh tế phát triển, `OEMDC` mới nổi và đang phát triển), từ năm 2010, vào series `imf:<IND>:<mã>`, mỗi năm một điểm tại `ts = 1/1`. Hai chỉ số của bản đồ thế giới (`WORLD_MAP` trong `config/macro.ts`: `NGDP_RPCH`, `PCPIPCH`) được giữ cho **mọi** nền kinh tế API trả về (khoảng 223), chỉ năm trước đến năm sau. Một chỉ số lỗi thì nguồn vẫn ok, kèm ghi chú `missing N of 6: <chỉ số>` (LLDD 03 §2.2); nguồn FAIL khi hơn nửa số chỉ số lỗi.
- **Đọc ra:** điểm có `ts` ở năm tương lai là dự báo. Ô KPI và drawer (`lib/data/series.ts`) chỉ lấy điểm có `ts <= now`, tức năm hiện tại là ước tính mới nhất của IMF.
- **Lưu ý:**
  - API **bỏ qua bộ lọc quốc gia** và luôn trả về khoảng 228 nền kinh tế (~120 KB), nên phải tự lọc. Khu vực euro có mã `EURO`.
  - Akamai trả **403 cho `curl`** nhưng cho `fetch` của Node đi qua. Kiểm tra bằng Node, đừng kết luận API hỏng từ `curl`.

### 2.4 `bis` — BIS (`lib/sources/bis.ts`)
Ba truy vấn mỗi lần chạy, mọi nước gộp bằng `+`:

| Truy vấn | URL (`https://stats.bis.org/api/v1/data/...`) | Vùng | Lưu |
|---|---|---|---|
| Lãi suất điều hành | `WS_CBPOL/D.<areas>?lastNObservations=1200` (khoảng 3 năm ngày) | mã `bis` trong `config/countries.ts`: `US+XM+GB+JP+CA+AU+KR+CN+IN+ID+BR+MX`; Đức, Pháp, Ý dùng chung `XM` (ECB) | `bis:<area>` |
| Tỷ giá thực hiệu dụng | `WS_EER/M.R.B.<areas>?lastNObservations=130` (thực, rổ rộng, 2020 = 100) | mã `bisArea` của 15 nước trang Vĩ mô (Việt Nam không có); Đức, Pháp, Ý có số riêng, khu vực euro là `XM` | `bis:REER:<area>` |
| Khoảng trống tín dụng/GDP | `WS_CREDIT_GAP/Q.<areas>.P.A.C?lastNObservations=40` (khu vực tư nhân phi tài chính, mọi bên cho vay, chênh lệch so với xu hướng, điểm %) | như trên | `bis:GAP:<area>` |

- **CSV:** `detail=dataonly`; cột vùng là `REF_AREA`, riêng dataflow tín dụng là `BORROWERS_CTY`. Kỳ `2026-11-03` / `2026-09` / `2026-Q1` đổi về UTC (`parseBisCsv`).
- **Lỗi:** lãi suất điều hành lỗi thì cả nguồn FAIL; hai truy vấn còn lại lỗi chỉ ghi log, nguồn FAIL khi hơn nửa số truy vấn lỗi.
- **Lưu ý:**
  - Thiếu `detail=dataonly` thì CSV có thêm nhiều cột văn bản dài.
  - **BIS không có Việt Nam** trong cả ba dataflow (kiểm tra 2026-11-09: `WS_CBPOL` 49 vùng, `WS_EER` 64, `WS_CREDIT_GAP` 44): gọi `VN` trả lỗi SDMX "No data". Lãi suất điều hành của Việt Nam lấy từ `sbv` (§7.4); tỷ giá thực hiệu dụng và khoảng trống tín dụng để "—".

### 2.5 `gpr` — Geopolitical Risk Index (`lib/sources/gpr.ts`)
- **URL:** `https://www.matteoiacoviello.com/gpr_files/data_gpr_daily_recent.xls` (~3,3 MB). Đây là file BIFF `.xls` thật; bản `.xlsx`/`.csv` trả 404.
- **Cách đọc:** dùng thư viện `xlsx` (SheetJS 0.20.3, cài từ `cdn.sheetjs.com`).
  - Đọc Sheet1, cột `DAY` (chuỗi `YYYYMMDD`), `GPRD` và `GPRD_MA7`.
  - Giữ 3 năm, lưu vào `gpr:GPRD` và `gpr:GPRD_MA7`.
  - Tác giả cập nhật file khoảng mỗi tuần (ngày 30/11/2026 ngày cuối là 23/11). Ngày mới nhất cũ hơn 14 ngày thì nguồn vẫn ghi số nhưng FAIL `daily GPR stops at …`, như `gprc`, `cot`, `mospi`.

### 2.6 `gscpi` — NY Fed Global Supply Chain Pressure Index (`lib/sources/gscpi.ts`)
- **URL:** `https://www.newyorkfed.org/medialibrary/research/interactives/data/gscpi/gscpi_interactive_data.csv`
- **Định dạng:** mỗi dòng là một tháng (`30-Sep-2026`), mỗi cột là một lần công bố (vintage). Ta lấy **cột không rỗng cuối cùng**.
  - `#N/A` và các dòng `,,,` trống bị bỏ qua.
  - Giữ dữ liệu từ 2015, lưu vào `nyfed:GSCPI`.
- **Lưu ý:** file `gscpi_data.xlsx` thực chất là BIFF `.xls`, nên dùng file CSV cho đơn giản.

### 2.7 `oecd` — OECD Data Explorer (`lib/sources/oecd.ts`)
- **URL:** `https://sdmx.oecd.org/public/rest/data/<flow>/<key>?startPeriod=<năm − 3>-01&format=csvfile`. Một truy vấn mỗi chỉ số, gộp mọi nước bằng `+`; 7 truy vấn mỗi lần chạy, cách nhau 4 giây, chạy 24 giờ một lần.
- **Header bắt buộc:** gửi `Accept-Language: en`. OECD trả `HTTP 500 Internal server error` cho `Accept-Language: *`, mà `fetch` của Node (undici) gửi đúng giá trị này nếu không ghi đè, còn `curl` thì không gửi header này. Vì vậy cùng một URL chạy được bằng `curl` mà hỏng từ worker; trước khi sửa (2026-11-09) nguồn `oecd` chưa từng chạy thành công.

| Mã | Dataflow | Key | Ghi chú |
|---|---|---|---|
| `CLI` | `OECD.SDD.STES,DSD_STES@DF_CLI,` | `<areas>.M.LI.IX._Z.AA.IX._Z.H` | Chỉ báo sớm, điều chỉnh biên độ (100 = xu hướng). Không có khu vực euro (`skip`); OECD chỉ có nhóm `G4E` (Đức, Pháp, Ý, Anh) |
| `CPI` | `OECD.SDD.TPS,DSD_PRICES@DF_PRICES_ALL,` | `<areas>.M.N.CPI.PA._T.N.GY` | CPI toàn bộ, định nghĩa quốc gia, % so cùng kỳ. Ngày 2026-11-09: không có Nhật (`skip` từ 2026-12-01, mỗi lần chạy từng log "nothing for JPN"); Pháp, Ý, khu vực euro dừng ở 11–12/2025; Mexico dừng ở 7/2024. Trang đọc series nào mới hơn giữa OECD và `imfcpi` (§2.8) |
| `UNE` | `OECD.SDD.TPS,DSD_LFS@DF_IALFS_UNE_M,` | `<areas>.UNE_LF_M.PT_LF_SUB._Z.Y._T.Y_GE15._Z.M` | Thất nghiệp 15+, điều chỉnh mùa vụ. Euro = `EA`; không có CN, IN, ID, BR (Brazil lấy từ `ibge`, Ấn Độ từ `mospi`, §2.11) |
| `GDP` | `OECD.SDD.NAD,DSD_NAMAIN1@DF_QNA_EXPENDITURE_GROWTH_OECD,` | `Q.Y.<areas>.S1.S1.B1GQ._Z...PC.L.GY.T0102` | GDP thực, % so cùng quý năm trước. Euro = `EA`; `PRICE_BASE` là `L` (không phải `LR`) |
| `IRLT` | `OECD.SDD.STES,DSD_STES@DF_FINMARK,` | `<areas>.M.IRLT.PA._Z._Z._Z._Z.N` | Lợi suất trái phiếu chính phủ dài hạn (10 năm), bình quân tháng. Indonesia dừng ở 12/2024, nên trang dùng số ngày của `cnbc` (§2.10) khi mới hơn; Mỹ dùng FRED `DGS10` |
| `BCI` | `OECD.SDD.STES,DSD_STES@DF_CLI,` | `<areas>.M.BCICP.IX._Z.AA.IX._Z.H` | Niềm tin doanh nghiệp, điều chỉnh biên độ (100 = trung bình dài hạn) |
| `CCI` | `OECD.SDD.STES,DSD_STES@DF_CLI,` | `<areas>.M.CCICP.IX._Z.AA.IX._Z.H` | Niềm tin người tiêu dùng, như trên |

- **Lưu:** `oecd:<mã>:<area>` với `area` là mã OECD của ta trong `config/countries.ts` (khu vực euro luôn lưu là `EA20`, kể cả khi dataflow gọi là `EA`, qua `alias`). Kỳ `2026-09` → 1/9, `2026-Q2` → 1/4 (UTC).
- **Kiểm tra:** `parseSdmxCsv` gom theo `REF_AREA`. Nếu một nước khớp hơn một series (key quá lỏng) thì báo lỗi chứ không trộn. Một chỉ số lỗi, hay một nước không có trong kết quả, thì nguồn vẫn ok kèm ghi chú (`failed: <mã>; nothing for <mã> <nước>`, LLDD 03 §2.2); nguồn FAIL khi hơn nửa số chỉ số lỗi. Nước mà dataflow không có thì khai trong `skip`.
- **Chốt key:** mỗi dataflow có số chiều riêng (STES 9, PRICES 8, LFS 9, NAMAIN1 13; ô trống là wildcard) và mã vùng riêng. Giá trị hợp lệ lấy từ content constraint: `GET /public/rest/dataflow/<agency>/<flow>/latest?references=all&detail=referencepartial`, đọc các `<common:KeyValue>`. Endpoint cấu trúc này không tính vào hạn mức tải dữ liệu.
- **Lưu ý:**
  - **Giới hạn tần suất:** OECD ghi 20 truy vấn/phút và 20 đến 60 lượt tải dữ liệu/giờ (các trang của OECD không thống nhất con số). Vượt mức thì IP bị chặn tạm, và mọi truy vấn dữ liệu **mới** trả `HTTP 500 Internal server error` (truy vấn y hệt lần trước vẫn có thể trả 200 từ cache CDN, dễ gây hiểu nhầm). Mã sai và `Accept-Language: *` cũng trả 500, nên gặp 500 thì thử lại URL đó bằng `curl` trước khi kết luận bị chặn; khi dò key thì dùng endpoint cấu trúc ở trên.
  - `lastNObservations` hay trả 500 (OECD giới hạn tham số này từ 3/2026); dùng `startPeriod`.
  - Các nước không có số tháng hoặc quý thì trang Vĩ mô dùng ước tính năm của IMF.
  - **Việt Nam không có trong dataflow nào ở trên** (kiểm tra content constraint ngày 2026-11-09). Đọc vùng có số từ `<structure:ContentConstraint type="Actual">` → `<common:KeyValue id="REF_AREA">`; danh mục mã (codelist) có `VNM` nhưng không có nghĩa là có số liệu.

### 2.8 `imfcpi` — IMF CPI dataset (`lib/sources/imfcpi.ts`)
- **URL:** `https://api.imf.org/external/sdmx/2.1/data/IMF.STA,CPI/<areas>.CPI+HICP._T.YOY_PCH_PA_PT.M?startPeriod=<năm − 3>-01&detail=dataonly`, header `Accept: application/vnd.sdmx.data+csv;version=1.0.0` (không có header này thì trả XML). Một truy vấn cho cả 16 nước, khoảng 90 KB, 2 giây. Không cần key; khác DataMapper, endpoint này cho cả `curl` lẫn Node đi qua.
- **Khoá:** `COUNTRY.INDEX_TYPE.COICOP_1999.TYPE_OF_TRANSFORMATION.FREQUENCY`. Khu vực euro là `G163` và chỉ có `HICP`; các nước còn lại lấy `CPI` (định nghĩa quốc gia, như OECD), có cả `HICP` thì bỏ HICP.
- **Lưu:** `imf:CPI_M:<mã DataMapper>` (khu vực euro lưu là `EURO`), kỳ `2026-M09` → 1/9 UTC (`periodTs`).
- **Đọc ra:** cột CPI và lãi suất thực của bảng sức khoẻ, small multiples Lạm phát và đường lãi suất thực lấy series có điểm mới nhất giữa `oecd:CPI:<area>` và `imf:CPI_M:<mã>` (`freshest` trong `lib/data/series.ts`; bằng nhau thì giữ OECD).
- **Độ mới (2026-11-09):** đến 9/2026 cho phần lớn nước, Úc 8/2026, Ấn Độ 7/2026.
- **Các dataflow IMF khác đã thử cho Việt Nam:** `MFS_IR` (lãi suất) và `EER` (tỷ giá hiệu dụng) không có Việt Nam; `QNEA` (GDP quý) chỉ có metadata; `LS` (thất nghiệp quý) dừng ở Q4/2024, cũng cũ với Brazil (2/2025) và Ấn Độ (Q4/2025).

### 2.9 `worldbank` — World Bank Global Economic Monitor (`lib/sources/worldbank.ts`)
- **URL:** `https://api.worldbank.org/v2/country/<iso3;…>/indicator/NYGDPMKTPSAKN?source=15&format=json&frequency=Q&mrv=24&per_page=500`: GDP thực theo quý, giá cố định nội tệ, đã điều chỉnh mùa vụ. Không cần key.
- **Nước:** những nước có `gdp: "wb:GDP:<iso3>"` trong `config/countries.ts` (hiện chỉ Việt Nam, vì OECD không có tài khoản quốc gia quý của Việt Nam).
- **Định dạng:** `[meta, rows]`; GEM để trống `countryiso3code`, mã ISO3 nằm ở `country.id`. `date` dạng `2026Q2`.
- **Lưu:** `wb:GDP:<iso3>` là % thay đổi so với cùng quý năm trước (cùng thước đo với OECD `GDP`), `ts` = ngày đầu quý.
- **Lưu ý:** GEM chậm khoảng một quý so với Tổng cục Thống kê (11/2026 mới có Q2/2026). Chỉ số `REER` của GEM cho Việt Nam dừng ở 10/2024, `UNEMPSA_` chỉ là số năm nội suy, nên không dùng.

### 2.10 `cnbc` — Lợi suất trái phiếu theo ngày (`lib/sources/cnbc.ts`)
- **URL:** `https://ts-api.cnbc.com/harmony/app/charts/1Y.json?symbol=<symbol>` (không chính thức, không cần key): `barData.priceBars[].{ close, tradeTime }`, khoảng 2 năm số ngày. `close` là lợi suất %.
- **Mã:** lấy từ `y10: "cnbc:<symbol>"` trong `config/countries.ts`; hiện chỉ `ID10Y-ID` (Indonesia). CNBC không có Việt Nam (`VN10Y-VN` trả `code: 1`).
- **Lưu:** `cnbc:<symbol>`, mỗi ngày giao dịch một điểm tại 00:00 UTC.
- **Đọc ra:** cột lợi suất 10 năm lấy series mới hơn giữa `y10` (số ngày) và OECD `IRLT` (bình quân tháng). Số ngày cũ hơn 7 ngày thì hiện kèm ngày.

### 2.11 `ibge` — Thất nghiệp tháng của Brazil (`lib/sources/ibge.ts`)
- **URL:** `https://apisidra.ibge.gov.br/values/t/6381/n1/all/v/4099/p/last%2036` (API SIDRA chính thức, không cần key): bảng 6381 của PNAD Contínua, biến 4099 = tỷ lệ thất nghiệp của người từ 14 tuổi, toàn Brazil. Trả mảng JSON; phần tử đầu là dòng tiêu đề, các dòng sau có `V` (giá trị, `...` hoặc `-` khi trống) và `D3C` (`202609`).
- **Định nghĩa:** bình quân trượt 3 tháng ("jul-ago-set 2026"), gán vào tháng cuối (`202609` → 1/9/2026). IBGE công bố khoảng 4 tuần sau tháng đó. **Không điều chỉnh mùa vụ:** quý I năm nào cũng tăng 0,5–1 điểm % (3/2026: 6,1% sau đáy 5,1% của 12/2025, dù thấp hơn 7,0% của 3/2025). Vì vậy `uneNsa: true` trong `config/countries.ts`, và màu (`uneRise` trong `lib/data/macro.ts`) so với cùng tháng năm trước thay cho quy tắc Sahm.
- **Lưu:** `ibge:UNE:BRA`; nước khai `une: "ibge:UNE:BRA"` trong `config/countries.ts`.
- **Đọc ra:** cột thất nghiệp của bảng sức khoẻ và small multiples thất nghiệp lấy series mới hơn giữa `oecd:UNE:<area>` và `une` (`uneIds`, `freshest`).
- **Các nguồn khác đã thử (2026-11-10):**
  - **Ấn Độ:** đã tích hợp thành nguồn `mospi`, xem §2.11b.
  - **Trung Quốc:** `data.stats.gov.cn` trả 403 WAF (`UrlACL`); DBnomics `NBS` chỉ cập nhật đến 6/2026.
  - **ILOSTAT** (`sdmx.ilo.org`, `DF_UNE_DEAP_SEX_AGE_RT`): từ 2025 không có Trung Quốc, Indonesia, Việt Nam; Ấn Độ dừng ở Q4/2025.
  - **Indonesia** (BPS) chỉ công bố hai lần một năm (tháng 2 và 8), **Việt Nam** theo quý; không có số tháng để lấy.

### 2.11b `mospi` — Thất nghiệp tháng của Ấn Độ (`lib/sources/mospi.ts`)
- **URL:** `https://api.mospi.gov.in/api/plfs/getData?indicator_code=3&frequency_code=3&gender_code=3&sector_code=3&age_code=1&year=<năm>&Format=JSON` (PLFS của MoSPI, không cần key): tỷ lệ thất nghiệp theo tình trạng tuần (CWS), từ 15 tuổi, thành thị + nông thôn, cả nam và nữ, toàn Ấn Độ. `year` là năm dương lịch (`2025-26` trả rỗng). Đọc từng năm từ 2025 tới năm hiện tại; năm chưa có số trả `{ data: [], msg: "No Data Found" }`.
- **Định dạng:** `data[]` có `frequency` ("Monthly"), `year`, `month` (tên tháng tiếng Anh), `state` ("All India"), `value` (chuỗi, "5" hoặc "5.1"). Dòng khác tần suất, khác bang hay không có số thì bỏ.
- **TLS:** server không hỗ trợ secure renegotiation (RFC 5746), Node mặc định từ chối (`ERR_SSL_UNSAFE_LEGACY_RENEGOTIATION_DISABLED`), `curl` thì chạy. Người dùng chọn ngày 2026-11-12 nới riêng cho host này: nguồn gọi bằng `node:https` với một `https.Agent` riêng có `secureOptions: SSL_OP_LEGACY_SERVER_CONNECT`, không đi qua `fetch` chung của `lib/sources/http.ts`. Dữ liệu công khai, chỉ đọc, kiểm tra bằng zod.
- **Định nghĩa:** số tháng có từ 4/2025 (2025: 4–12; 2026 thiếu tháng 3, lần chạy đầu 2026-11-12: 17 tháng, 9/2026 = 5,0%). Công bố khoảng 6 tuần sau tháng. **Không điều chỉnh mùa vụ**, nên `uneNsa: true` như Brazil (màu so cùng tháng năm trước, cần đủ 12 tháng).
- **Lưu:** `mospi:UNE:IND`; nước khai `une: "mospi:UNE:IND"` trong `config/countries.ts`.
- **Báo lỗi khi:** không có điểm nào, hoặc tháng mới nhất cũ hơn 150 ngày (truy vấn hay API đã đổi).

### 2.12 `cot` — Vị thế trên thị trường tương lai, CFTC Commitments of Traders (`lib/sources/cot.ts`, `config/cot.ts`)
- **URL:** file năm trên `www.cftc.gov`, chỉ hợp đồng tương lai: `https://www.cftc.gov/files/dea/history/fut_disagg_txt_<năm>.zip` (báo cáo disaggregated, hàng hoá, bên trong là `f_year.txt`) và `fut_fin_txt_<năm>.zip` (Traders in Financial Futures, bên trong là `FinFutYY.txt`). Mỗi zip một file CSV có dòng tiêu đề, tên thị trường trong ngoặc kép, số không ngoặc và có khoảng trắng đệm; file tài chính xuống dòng CRLF. CFTC ghi đè file năm hiện tại mỗi thứ Sáu với báo cáo của tuần (vị thế ngày thứ Ba). Giải nén bằng `unzipFirst` (`lib/sources/gdelt.ts`).
- **API Socrata** `publicreporting.cftc.gov` (dataset `72hh-3qpy`, `gpe5-46if`) trả 403 với cả `curl` lẫn Node (thử 2026-11-11), nên không dùng.
- **Cột dùng:** `Report_Date_as_YYYY-MM-DD`, `CFTC_Contract_Market_Code`, `Open_Interest_All`, và `<nhóm>_Positions_Long_All` / `_Short_All` với nhóm `M_Money` (managed money), `Lev_Money` (leveraged funds) hoặc `Asset_Mgr` (asset managers). Thiếu cột hay số không đọc được thì nguồn báo lỗi. Năm 2022–2026 cùng bộ cột (191 và 87 cột).
- **Thị trường** (`COT_MARKETS`, mã CFTC): dầu WTI `067651`, khí Henry Hub `023651`, vàng `088691`, bạc `084691`, đồng `085692` (managed money); S&P 500 E-mini `13874A`, chỉ số USD `098662`, euro `099741`, yên `097741`, bitcoin CME `133741` (leveraged funds); trái phiếu 10 năm `043602` (asset managers, vì vị thế bán của leveraged funds ở đây chủ yếu là giao dịch chênh lệch giá cơ sở, phía đối ứng của asset managers).
- **Lưu:** mỗi thị trường hai series theo tuần (ngày báo cáo, 00:00 UTC): `cot:<KEY>:net` (mua − bán của nhóm, số hợp đồng) và `cot:<KEY>:oi` (tổng hợp đồng mở).
- **Lịch đọc:** mỗi 12 giờ đọc file năm hiện tại (khoảng 2,7 MB). Tháng 1 đọc thêm file năm trước (báo cáo cuối tháng 12 vẫn vào file đó); file năm mới chưa có (404) trong tháng 1 thì bỏ qua. Lần đầu, hoặc khi một thị trường mới thêm vào config chưa có điểm nào, đọc thêm 3 năm trước để đủ 156 tuần (lần chạy đầu 2026-11-11: 4 năm, 4422 điểm, khoảng 4 giây).
- **Báo lỗi khi:** một thị trường không có dòng nào; báo cáo mới nhất cũ hơn 17 ngày (CFTC ngừng công bố khi chính phủ Mỹ đóng cửa); một thị trường chậm hơn báo cáo mới nhất quá 14 ngày (mã hợp đồng có thể đã đổi).
- **Đọc ra** (`lib/data/cot.ts`): vị thế ròng theo % hợp đồng mở (so được giữa các thị trường và qua các năm khi hợp đồng mở tăng), thay đổi so với báo cáo trước, và hạng phần trăm trong 156 tuần gần nhất (`percentileRank`: tỷ lệ các tuần khác thấp hơn, bằng nhau tính một nửa; 0 = bán ròng nhiều nhất, 100 = mua ròng nhiều nhất; cần ít nhất 52 tuần). Từ 90 trở lên là "gần đỉnh 3 năm", từ 10 trở xuống là "gần đáy 3 năm". Không gọi là "đông bên mua/bán" vì một nhóm có thể ở đỉnh 3 năm mà vẫn bán ròng (leveraged funds ở bitcoin CME ngày 3/11/2026: −14,8% hợp đồng mở, hạng 100).

## 3. Tin tức và AI

### 3.1 `rss` — Feed tin tức (`lib/sources/rss.ts`, `config/feeds.ts`)
- **Feed:**
  - BBC World và Business, Guardian World, Al Jazeera, DW (`rss.dw.com/xml/rss-en-all`), France 24, NPR World
  - CNBC World và Economy, SCMP Asia
  - VnExpress Thế giới, Kinh doanh, Thời sự
  - Crypto: CoinDesk, Cointelegraph, The Block, Decrypt, Coin68 (xem §8.7)
  - Công nghệ: The Verge, Ars Technica, TechCrunch, MIT Technology Review, VnExpress Khoa học công nghệ (xem §8b.5)
- **Cách chạy:** dùng `rss-parser`, các feed chạy song song.
  - Chỉ lấy bài trong 3 ngày gần nhất; xóa bài cũ hơn 14 ngày.
  - `id = sha1(URL đã chuẩn hóa)`, trong đó URL đã bỏ `utm_*`, `at_*` và hash.
  - `title_key` là tiêu đề đã bỏ dấu và ký tự đặc biệt, dùng để gộp cùng một câu chuyện từ nhiều báo.
- **Link tương đối:** link và ảnh được giải theo host của feed (Coin68 ghi link dạng `/slug/`). Bài không giải ra được URL `http(s)` thì bỏ qua.
- **Ảnh minh họa** (`pickImage`): gom mọi `media:content` và `media:thumbnail` (đọc với `keepArray`) cùng `enclosure` dạng ảnh, chọn ảnh **rộng nhất**. The Guardian liệt kê cùng một ảnh ở 140/460/700 px, còn ảnh đầu tiên thì quá nhỏ để làm thẻ.
  - Ảnh `http:` được đổi sang `https:`, vì trình duyệt tải ảnh thẳng từ báo và sẽ chặn nội dung hỗn hợp.
  - Feed lưu ảnh ở host khác thì khai báo `imageBase` trong `config/feeds.ts`. Ví dụ Coin68 ghi `/images/…`, nhưng ảnh nằm ở `cdn.coin68.com`.
  - Bài đã có trong DB vẫn được cập nhật cột `image` khi feed đổi ảnh. Số bản ghi trả về chỉ đếm bài mới.
- **Lỗi:** feed lỗi được log lại; nguồn chỉ FAIL khi **mọi** feed đều lỗi.
- **Đã kiểm tra nhưng không dùng:**
  - AP: tất cả feed trả 403.
  - NHK: RSS cũ đã ngừng cập nhật. API thay thế `api.nhkworld.jp/nwapi/news/v1/en/articles` hoạt động nhưng chưa tích hợp.
  - Nikkei Asia: không có ngày đăng.
  - Tuổi Trẻ: `pubDate` không có múi giờ.

### 3.2 `translate` và `brief` — AI provider (Gemini / Claude)
Xem chi tiết ở [LLDD 05](05-ai-pipeline.md). Tóm tắt:
- **`translate`:** chạy mỗi 5 phút với model tier `fast` (mặc định `gemini-flash-lite-latest`, hoặc `claude-haiku-5-5` nếu dùng Claude).
  - Bài báo: gửi theo lô 40, tối đa 4 lô mỗi lần chạy. Model dịch `title_en`/`title_vi` và gắn `region`/`topic`.
  - Còn dịch `events.title_vi` và `items.title_vi` cho các kind `polymarket` và `who`.
- **`brief`:** dùng model tier `brief` (mặc định `gemini-flash-latest`, hoặc `claude-sonnet-5-5` kèm `fallbacks: "default"`); viết mỗi ngày sau 06:00 giờ VN hoặc khi người dùng yêu cầu viết lại.
- **Biến môi trường:** `AI_PROVIDER`, `AI_API_KEY` (cũng nhận `GEMINI_API_KEY`/`GOOGLE_API_KEY`/`ANTHROPIC_API_KEY`), tùy chọn `AI_MODEL_BRIEF`/`AI_MODEL_FAST`. Hai nguồn khai báo `needsAi: true`; chưa cấu hình thì worker bỏ qua (`skip`) và in lý do.
- **Endpoint Gemini:** `generativelanguage.googleapis.com` (key Google AI Studio). Endpoint Vertex không dùng: key thử nghiệm trả 403.

## 4. Bản đồ

### 4.1 `usgs` (`lib/sources/usgs.ts`)
- **URL:** `https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson`
- **Trường:**
  - `geometry.coordinates = [lon, lat, depth]`
  - `properties.mag`, `place`, `time` (ms), `alert`, `tsunami`
- **Ánh xạ cảnh báo:** PAGER `yellow`/`orange` → `orange`, `red` → `red`.

### 4.2 `gdacs` (`lib/sources/gdacs.ts`)
- **URL:** `https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=…&fromdate=…&todate=…[&alertlevel=…]`. Gọi 2 lần rồi gộp theo `eventtype:eventid`: `fromdate` trả về không có múi giờ (`2026-11-01T00:00:00`) và là UTC: đọc bằng `utcTs` (`Date.parse` trần hiểu theo giờ máy, lệch 7 giờ trên máy UTC+7).
  1. `TC;FL;VO;DR;WF;EQ`, chỉ mức `Orange;Red`, trong 30 ngày.
  2. `TC;FL;VO`, mọi mức cảnh báo, trong 7 ngày.
- **Ánh xạ loại sự kiện:** TC → `cyclone`, FL → `flood`, VO → `volcano`, DR → `drought`, WF → `wildfire`, EQ → `earthquake`.
- **Trường lưu:**
  - `level` = `alertlevel` viết thường
  - `severity` = `alertscore`
  - `url` = `properties.url.report`
- **Lưu ý:**
  - Chỉ lấy feature dạng Point.
  - Không lọc theo mức cảnh báo thì cháy rừng (WF) chiếm gần hết kết quả.
  - Tên sự kiện hạn hán liệt kê hàng chục nước, nên được cắt còn khoảng 90 ký tự.
  - Truy vấn không có sự kiện nào thì GDACS trả `204 No Content` (body rỗng). `fetchJson` đưa `null` cho schema, gdacs coi đó là danh sách rỗng chứ không phải lỗi.
  - Mỗi trang tối đa 100 kết quả.
  - `ts` là ngày của đợt cập nhật mới nhất (`todate`, bỏ qua nếu ở tương lai), không phải ngày bắt đầu (`fromdate`, `eventTs`, 2026-12-01): bản đồ chỉ lấy 14 ngày, nên các đợt hạn hán bắt đầu từ 2022 hay 2025 mà vẫn đang ở mức cam không bao giờ lên bản đồ.
  - Một truy vấn rỗng là bình thường; cả hai cùng rỗng thì nguồn FAIL và giữ danh sách cũ (`nonEmpty`, LLDD 03 §6).

### 4.3 `eonet` (`lib/sources/eonet.ts`)
- **URL:** `https://eonet.gsfc.nasa.gov/api/v3/events?status=open&days=30`. Header ghi `application/rss+xml` nhưng nội dung là JSON.
- **Ánh xạ loại:**
  - wildfires → `wildfire`, severeStorms → `storm`, volcanoes → `volcano`, floods → `flood`
  - drought → `drought`, landslides → `landslide`, tempExtremes → `heat`, earthquakes → `earthquake`
  - Bỏ qua seaLakeIce, snow, waterColor, manmade, dustHaze.
- **Vị trí:** bão có nhiều điểm (quỹ đạo); ta lấy **điểm cuối cùng**.

### 4.4 `gdelt` — Điểm nóng xung đột và biểu tình (`lib/sources/gdelt.ts`)
- **Đầu vào:**
  - `http://data.gdeltproject.org/gdeltv2/lastupdate.txt` (theo redirect sang https). Dòng chứa `…export.CSV.zip` là file mới nhất, cập nhật mỗi 15 phút.
  - ZIP được giải nén bằng `zlib.inflateRawSync`: tự đọc End-of-Central-Directory, không thêm thư viện.
  - Bên trong là TSV 61 cột, không có header.
- **Cột dùng (đánh số từ 0):**
  - 28 `EventRootCode`, 31 `NumMentions`
  - 52 `ActionGeo_FullName`, 56 `Lat`, 57 `Long`
  - 60 `SOURCEURL`
- **Lọc:** chỉ giữ `EventRootCode` ∈ {14 Biểu tình, 18 Tấn công, 19 Giao tranh, 20 Bạo lực quy mô lớn}.
- **Gom nhóm:**
  - Gộp theo ô lưới 1° (`round(lat):round(lng)`), cộng `NumMentions`.
  - Giữ tên địa điểm, mã gốc và URL của sự kiện được nhắc nhiều nhất trong ô.
  - Lấy 60 ô có nhiều lượt nhắc nhất.
- **Ghi:** upsert `events` với id `gdelt:<lat>:<lng>`, `type` = `protest` (mã 14) hoặc `conflict`, `severity` = tổng lượt nhắc. `title_vi` được ghi sẵn nên không cần qua bước dịch. Ô cũ hơn 24 giờ bị xóa.
- **Lưu ý:**
  - DOC API 2.0 luôn trả 429 từ máy này; GEO API 2.0 đã chết (404).
  - Dữ liệu GDELT nhiễu: địa danh có thể bị gán sai, URL có thể là bài không liên quan. Vì vậy UI coi đây là "tín hiệu", không phải sự kiện đã kiểm chứng.

## 4b. Địa chính trị

Lớp địa chính trị dưới bản đồ trang tổng quan (TODO P1, LLDD 04 §3 Hàng 1b). Danh sách eo biển, nước của heatmap và nhãn nước trong `config/geopolitics.ts`. Cả ba nguồn đã thử thật ngày 2026-11-11, không cần key.

### 4b.1 `portwatch` — Tàu qua các eo biển (`lib/sources/portwatch.ts`)
- **URL:** `https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/Daily_Chokepoints_Data/FeatureServer/0/query` (feature service ArcGIS của IMF PortWatch), `where=portid IN (…) AND date >= DATE 'YYYY-MM-DD'`, `outFields=date,portid,n_total,n_tanker`, `orderByFields=date,portid`, phân trang bằng `resultOffset` (tối đa 1000 dòng một lần, còn trang khi `exceededTransferLimit`). Lỗi của ArcGIS trả HTTP 200 kèm `error.message`. Dịch vụ có những đợt lỗi vài giây đến một phút ("Invalid URL", "Too many requests", "Token Required"…) trong khi cùng truy vấn đó chạy tốt trước và sau, nên mỗi trang được hỏi lại sau 10, 20 và 30 giây; vẫn lỗi thì nguồn throw thông điệp đó.
- **Dữ liệu:** mỗi dòng là một eo biển một ngày: số tàu (`n_total`) và từng loại (`n_tanker`, `n_container`…), đếm từ tín hiệu AIS qua vệ tinh. 28 eo biển, từ 2019, cập nhật hằng tuần, chậm vài ngày (ngày 11/11 có số đến 8/11).
- **Chọn:** 7 eo biển trong `CHOKEPOINTS`: Hormuz (`chokepoint6`), Bab el-Mandeb (`4`), Suez (`1`), Mũi Hảo Vọng (`7`), Malacca (`5`), eo biển Đài Loan (`11`), Panama (`2`).
- **Lưu:** từ 2023-01-01 (để sparkline thấy cả Biển Đỏ sụt đầu 2024), `portwatch:<portid>` (tổng số tàu) và `portwatch:<portid>:tanker`. Lần sau đọc lại từ ngày cuối cũ nhất trừ 21 ngày; eo biển mới thêm vào config thì tải lại từ 2023.
- **Kiểm tra:** throw khi một eo biển không có ngày nào, hoặc ngày mới nhất cũ hơn 21 ngày (PortWatch ngừng cập nhật).
- **Số ngày 11/11 (trung bình 7 ngày đến 8/11, so với cùng 7 ngày năm trước):** Hormuz 4 tàu/ngày (−95%; năm 2025 khoảng 85, gần như đóng từ tháng 3/2026), Bab el-Mandeb 26 (−35%, giảm từ tháng 8/2026), Suez 44, Mũi Hảo Vọng 78, Malacca 236, Đài Loan 230, Panama 27.

### 4b.2 `gprc` — Rủi ro địa chính trị theo nước (`lib/sources/gprc.ts`)
- **URL:** `https://www.matteoiacoviello.com/gpr_files/data_gpr_export.xls` (BIFF `.xls`, ~2,7 MB), bản tháng của Caldara–Iacoviello. Nguồn `gpr` (§2.5) đọc bản ngày, chỉ có chỉ số toàn cầu.
- **Dữ liệu:** cột `month` là số ngày kiểu Excel (46296 = 1/10/2026); `GPRC_<ISO3>` cho 44 nước từ 1985 là tỷ lệ % số bài báo về căng thẳng địa chính trị có nhắc tới nước đó. **Không có Iran.** Số tháng 10/2026 có ngày 11/11.
- **Chuẩn hoá:** tỷ lệ không so được giữa các nước (Mỹ được nhắc nhiều hơn Việt Nam hàng chục lần), nên mỗi cột chia cho trung bình 1985–2019 của chính nó rồi nhân 100, cùng gốc với chỉ số toàn cầu. Lưu từ 2015 vào `gpr:C:<ISO3>` (`countryIndices`).
- **Lưu ý:** nước nhỏ dao động rất mạnh giữa các tháng vì ít bài nhắc tới (Việt Nam 60 đến 626 trong 12 tháng tới 10/2026), nên heatmap chỉ giữ 16 nước trong `GPR_COUNTRIES`.
- **Kiểm tra:** throw khi ít hơn 30 cột `GPRC_`, hoặc tháng mới nhất cũ hơn 100 ngày.

### 4b.3 `uspolicy` — Trừng phạt và thương mại của Mỹ (`lib/sources/uspolicy.ts`)
- **OFAC:** trang `https://ofac.treasury.gov/recent-actions` và `?page=1` (HTML, 10 hành động mỗi trang, không có feed riêng; `rss.xml` của OFAC là các trang chương trình, không phải hành động). `parseOfacActions` tách theo `views-row`: link đầu `/recent-actions/YYYYMMDD[_n]` là tiêu đề và ngày, các link sau (`/recent-actions/sanctions-list-updates`, `general-licenses`…) là nhóm. Tiêu đề nêu chương trình ("Iran-related Designations"), có ngay trong ngày. Không có hành động nào thì throw (trang đổi cấu trúc).
- **Federal Register:** `https://www.federalregister.gov/api/v1/documents.json`, 60 ngày gần nhất, hai lần gọi: `conditions[agencies][]` = `industry-and-security-bureau` (BIS, kiểm soát xuất khẩu) và `trade-representative-office-of-united-states` (USTR, Section 301), và `conditions[type][]=PRESDOCU` (văn bản của Tổng thống). `frAgency` bỏ thủ tục của BIS và USTR (thu thập thông tin, gia hạn lệnh cấm xuất khẩu với từng hãng bay Nga, họp, hội đồng…), chỉ giữ văn bản Tổng thống có từ khoá thuế quan, nhập/xuất khẩu, trừng phạt, thương mại, Section 232, và bỏ các "Continuation of the National Emergency" (gia hạn thường niên).
- **Không dùng:** thông báo OFAC trên Federal Register, vì tiêu đề nào cũng là "Notice of OFAC Sanctions Action"; toàn văn (`raw_text_url`, `body_html_url`) bị chuyển sang trang "Request Access" chống bot.
- **Lưu:** kind `us_policy`, 40 mục mới nhất (cùng ngày thì OFAC trước), id `ofac:<slug>` hoặc `fr:<document_number>`, `ts` = ngày (UTC), `data = { agency: "ofac" | "bis" | "ustr" | "wh", countries, tags }`. `countries` là mã trong `POLICY_COUNTRIES` mà tiêu đề tiếng Anh nhắc tới (`policyCountries`; "North Korea" không bị tính thành Hàn Quốc). Tiêu đề được AI dịch (`us_policy` nằm trong `TRANSLATED_ITEM_KINDS`, LLDD 05 §2).
- **Ngày 11/11:** 20 hành động OFAC, 69 văn bản Federal Register, giữ 40 mục từ 14/9; có "Notice of Determination To Extend Section 301 Investigation of Vietnam's Acts, Policies, and Practices…" (USTR, 10/11).

## 5. Xu hướng, lịch, thị trường dự đoán

### 5.1 `wikipedia` (`lib/sources/wikipedia.ts`)
- **URL:** `https://wikimedia.org/api/rest_v1/metrics/pageviews/top/{en|vi}.wikipedia/all-access/YYYY/MM/DD`
  - Lấy ngày hôm qua theo UTC; nếu 404 thì lùi thêm 1 ngày.
  - **Bắt buộc User-Agent** (helper `http.ts` luôn gửi).
- **Lọc:**
  - Bỏ `Main_Page`/`Trang_Chính` và các tiền tố namespace (`Special:`, `Wikipedia:`, `File:`, `Đặc_biệt:`, `Tập_tin:`, `Thể_loại:`…), chỉ so khớp đầu chuỗi vì tiêu đề thật có thể chứa dấu `:`.
  - Bỏ tiêu đề bắt đầu bằng `.` (nhiễu từ bot).
- **Chỉ giữ bài tăng đột biến (riêng vi):** top thô của vi.wikipedia phần lớn là trang có lượt xem cao đều mỗi ngày: bot Wikimedia không gắn cờ (thường là chủ đề người lớn, ~15 nghìn lượt/ngày từ điện thoại) và trang lâu năm (`Việt_Nam`, đài truyền hình). `spikesOnly` giữ bài có lượt xem ≥ 4 lần mức thường ngày. Mức thường ngày là trung vị lượt xem trong top của 3 ngày trước đó (lùi 2, 4, 7 ngày so với ngày xếp hạng; bỏ ngày liền trước để tin vừa nổ hôm trước vẫn còn). Bài không có trong top 1000 của một ngày thì lấy lượt xem của bài cuối danh sách hôm đó làm cận trên. Dùng top list thay vì gọi từng bài (`per-article`) vì Wikimedia trả 429 sau khoảng 10 lần gọi liền nhau. Ngày nào Wikimedia không có xếp hạng (404, ví dụ vi ngày 2026-11-06) thì bỏ qua; không còn ngày nào để so thì throw. en giữ nguyên top thô vì không bị bot chiếm.
- **Lưu:** tối đa 15 bài mỗi ngôn ngữ, kind `wiki_en` / `wiki_vi`, `data = { views }`.

### 5.2 `calendar` (`lib/sources/calendar.ts`, `config/fomc.ts`)
- **URL:** `https://nfs.faireconomy.media/ff_calendar_thisweek.json`, gồm các trường `title, country` (mã tiền tệ), `date` (ISO có múi giờ), `impact, forecast, previous`.
  - Không có trường `actual`.
  - Chỉ có tuần hiện tại (`nextweek.json` trả 404).
  - Nên gọi tối đa 1 lần/giờ.
- **Lọc:** giữ `impact = High` của mọi nước, và `Medium` của USD/CNY/EUR; lấy sự kiện từ 24 giờ trước trở đi (để giữ kết quả của số vừa công bố).
- **Lịch khai tay sắp hết** (2026-12-01): mỗi lần chạy, `calendarRunway` (`lib/data/calendar.ts`) xem lịch họp từng NHTW (`config/central-banks.ts`), FOMC (`config/fomc.ts`) và ngày nghỉ của Việt Nam (`config/vietnam.ts`); danh sách nào hết trong 60 ngày tới thì nguồn vẫn ok nhưng ghi chú `hand-kept calendar running out: Bank Indonesia meetings end 2026-12-16 (config/central-banks.ts); …`, nên các panel lịch hiện chấm vàng. Trước đó danh sách hết là mục đó lặng lẽ biến khỏi lịch.
- **Số thực tế:** với sự kiện USD đã qua giờ công bố có trong `CALENDAR_ACTUALS` (`config/calendar.ts`: CPI, CPI lõi, CPI y/y, PCE, PCE lõi, PPI, việc làm phi nông nghiệp, thất nghiệp, lương giờ, đơn trợ cấp thất nghiệp, bán lẻ, bán lẻ lõi, GDP), đọc series FRED tương ứng cho kỳ mà bản tin đó công bố (`refPeriod`: tháng trước tháng công bố, quý trước quý công bố, tuần kết thúc thứ Bảy trước ngày công bố với claims) rồi tính như ForexFactory in (`mom`, `yoy`, `diff`, `level`). Đọc trong DB trước (series do `fred` lưu); chưa có kỳ đó thì gọi CSV của FRED cho riêng mã đó một lần và lưu vào `observations`. Kỳ công bố bị lùi (ví dụ đóng cửa chính phủ) thì không có kết quả chứ không lấy nhầm kỳ cũ. Cũng vậy khi kỳ gốc không tồn tại (CPI y/y tháng 10/2026: BLS không có số tháng 10/2025): lịch không hiện số thực tế ước tính để so với dự báo, còn ô KPI thì ước tính và ghi "≈" (`yoyOf`, LLDD 04). Tính từ chỉ số của FRED nên có thể lệch 0,1 so với số chính thức do làm tròn. Đã đối chiếu với trường `previous` ngày 2026-11-10: CPI 0,6%, CPI lõi 0,3%, PPI 1,3%, claims 189K đều khớp.
- **Lưu:** kind `calendar`, `data = { country, impact, forecast, previous, actual?, surprise?, polarity? }`; `surprise` = thực tế − dự báo theo đơn vị của dự báo.
- **Lưu ý:** cuối tuần (thứ Bảy) danh sách thường rỗng cho tới khi tuần mới được đăng.
- **Các tuần sau (`releases`, `lib/sources/releases.ts`, `US_RELEASES` trong `config/calendar.ts`):** `https://fred.stlouisfed.org/releases/calendar?rid=<id>&vs=<YYYY-MM-DD>&ve=<YYYY-MM-DD>` là trang HTML không cần key, mỗi mã một lần gọi: hàng ngày in đậm ("Tuesday November 10, 2026") rồi hàng giờ ("7:30 am" + link `/release?rid=`). Giờ theo US Central, đổi sang UTC theo `America/Chicago` (có giờ mùa hè). FRED chỉ có lịch khoảng 1–2 tháng tới. Bảy bản tin: CPI (10), việc làm (50), GDP (53), thu nhập và PCE (54), bán lẻ (9), PPI (46), JOLTS (192). Lưu `items` `us_releases` (`data = { rid }`). `getCalendar` chỉ lấy các ngày sau ngày cuối cùng của ForexFactory nên không trùng; mục này không có dự báo (ghi "Lịch dự kiến (FRED)"). API lịch của FRED cần key và lịch ICS của BLS trả 403, nên dùng trang HTML. Một trang lỗi thì cả lần chạy lỗi và danh sách cũ được giữ: danh sách bị thay nguyên khối, nên trước 2026-11-30 một lần đọc thiếu trang đã làm mất ngày CPI, việc làm và GDP trong một ngày mà vẫn báo ok.
- **FOMC:** đặt cứng trong `config/fomc.ts` (`FOMC_MEETINGS`), lấy từ federalreserve.gov. Danh sách tính tới hết 2027; cần cập nhật khi Fed công bố năm mới. UI tự gộp FOMC vào lịch.
- **NHTW khác** (chỉ hiện ở lịch của trang Vĩ mô): đặt cứng trong `config/central-banks.ts` (`CB_MEETINGS`): ECB, BoE, BoJ, BoC, RBA, BoK, RBI, BI, Copom, Banxico, mỗi ngân hàng kèm link nguồn chính thức, đọc ngày 2026-11-09. Ngày 2027 của BI, Banxico và RBI (từ 4/2027) chưa công bố lúc đó. PBoC không họp định kỳ: LPR công bố ngày 20 hằng tháng lúc 9:15 Bắc Kinh, rơi vào cuối tuần thì lùi sang thứ Hai (`LPR_DAY`; ngày lễ Trung Quốc chưa tính). `getCalendar(lang, days, kinds)` chọn loại mục: trang tổng quan `econ`, `fomc`, `launch`; trang Vĩ mô `econ`, `fomc`, `cb`.

### 5.2b `surprise` — Số liệu Mỹ so với dự báo đồng thuận (`lib/sources/surprise.ts`, `config/surprise.ts`)
Đầu vào cho hai chỉ số bất ngờ kinh tế Mỹ ở trang Vĩ mô (LLDD 04 §3b, Hàng 10b). ForexFactory chỉ có tuần hiện tại nên không dựng được lịch sử; lịch kinh tế của Nasdaq có số thực tế và dự báo đồng thuận của từng lần công bố, lùi ít nhất tới 2023.
- **URL:** `https://api.nasdaq.com/api/calendar/economicevents?date=<YYYY-MM-DD>`, không cần key, chạy được với User-Agent mặc định của dự án. Mỗi lần gọi mất 2–5 giây. Trả `{ data: { rows: [{ gmt, country, eventName, actual, consensus, previous, description }] }, status: { rCode } }`. Ô trống là `" "` hoặc `"&nbsp;"`. Số in kiểu `"1,718K"`, `"-0.7%"`, `"51.4"`, `"1.221M"`.
- **Hai điểm lạ (kiểm chứng 2026-11-11):**
  - `?date=D` trả các lần công bố của ngày D−1. Ví dụ `date=2026-11-07` (thứ Bảy) trả báo cáo việc làm thứ Sáu 6/11, còn `date=2023-10-07` trả 336K của ngày 6/10/2023.
  - Giờ in theo UTC−5 quanh năm: mùa hè bản tin 8:30 sáng giờ New York in là "07:30". `releaseTs` cộng 5 giờ; "All Day" và "Tentative" lấy 12:00.
  - Mỗi lượt đọc, `checkClaimsDays` kiểm tra rằng ít nhất một nửa số ngày có đơn trợ cấp thất nghiệp rơi đúng lịch (`claimsOnSchedule`): thứ Năm, hoặc thứ Tư khi thứ Năm là ngày lễ liên bang (1/1, 19/6, 4/7, 11/11, 25/12, Lễ Tạ ơn). Nếu không, độ lệch ngày đã đổi và nguồn throw. Trước 2026-11-30 chỉ thứ Năm mới tính: từ 30/11/2026, thứ Tư 25/11 (trước Lễ Tạ ơn) là ngày duy nhất có số liệu trong 10 ngày đọc lại, nên lượt nào cũng lỗi. Kiểm tra theo tỷ lệ chứ không theo từng ngày, vì lịch sử có ngày bất thường: sau đợt đóng cửa chính phủ 2025, số tồn đọng được công bố lúc 03:10 thứ Ba 18/11/2025.
  - Thỉnh thoảng `?date=D` trả luôn các lần công bố của chính ngày D thay vì D−1 (theo từng request, không theo giờ). Tháng 11/2026 có 7 lần công bố bị lưu sớm một ngày bên cạnh bản đúng ngày (đơn trợ cấp 12/11, nhà khởi công 18/11, niềm tin Michigan 20/11…) và bị chỉ số tính hai lần. `misfiledDays` bỏ ngày nào có các dòng mang số liệu giống hệt ngày kế tiếp trong cùng lượt đọc (lượt sau đọc lại); `dropMisfiled` chạy cuối mỗi lượt, xoá bản lưu sớm khi cùng chỉ số có cùng số thực tế và cùng dự báo đúng một ngày sau.
- **Chọn dòng (`pickReleases`):** chỉ lấy dòng có `country = "United States"`, tên khớp `SurpriseDef.name` (không phân biệt hoa thường, vì "PCE price index" có hai cách viết) và dự báo đúng loại số (`kind`: %, số lượng K/M/B, hay điểm). Nhờ điều kiện loại số, "Housing Starts" chỉ lấy dòng số căn ("1.221M") mà bỏ dòng % đi kèm. Dòng lặp nguyên văn chỉ tính một lần.
  - **Cặp tháng/năm** (`pair`: CPI, CPI lõi, PPI, PPI lõi, PCE, PCE lõi): hai dòng cùng tên, cùng đơn vị %, không có nhãn, và thứ tự đổi qua các năm. Dòng theo tháng là dòng có "previous" lệch không quá 0,2 so với số thực tế đã lưu của lần trước. Nếu chưa có số đã lưu thì lấy dòng có dự báo nhỏ hơn về trị tuyệt đối. Ngày 10/11/2026 chỉ có dòng CPI theo tháng (không có dòng theo năm); dòng đó được nhận nhờ "previous" 0,6% khớp số tháng trước.
  - **Hai tháng công bố cùng lúc** (giấy phép xây dựng 5/5/2026, sau đợt đóng cửa chính phủ): lấy tháng mới hơn, tức dòng có "actual" không phải là "previous" của dòng kia.
  - Trường hợp còn lại thì bỏ, và ghi vào log ("left out").
  - Giá nhập khẩu không đưa vào: tháng 4/2026 dự báo theo tháng (2,3%) lớn hơn dự báo theo năm (2,0%), nên không chọn dòng bằng độ lớn được.
- **Lịch sử:** mỗi lần chạy đọc lại 10 ngày gần nhất (ngày làm việc), vì số thực tế có trong ngày công bố. Sau đó đọc tiếp 120 ngày làm việc cũ hơn, từ mới về cũ, tới `SURPRISE_SINCE` (2/1/2023). Con trỏ nằm ở `kv` `surprise:backfill`. Mỗi lượt đọc 3 ngày một lúc và dừng ở lỗi đầu tiên; con trỏ chỉ lùi tới ngày cũ nhất đã đọc liền mạch. Trong các ngày đã tải, ngày cũ được xử lý trước, để cặp tháng/năm tìm được số tháng trước. Một dòng của cặp đứng một mình ở mép một lượt đọc (số tháng trước nằm ở lượt sau, chưa tải) thì bị bỏ. Ví dụ CPI ngày 18/12/2025, một trong vài điểm như vậy trên toàn bộ lịch sử. Khi chưa đọc xong lịch sử, `isDue` cho chạy lại sau 10 phút; đọc xong thì 2 giờ một lần. Lần đầu mất khoảng 8 lượt × 1,5–2 phút.
- **Lưu:** hai series cho mỗi chỉ số, `surprise:<key>:actual` và `surprise:<key>:cons`, ts = giờ công bố. Số lượng lưu theo đơn vị gốc ("189K" → 189 000).
- **Throw khi:**
  - `rCode` khác 200 hoặc sai schema;
  - độ lệch ngày đổi (xem trên);
  - 10 ngày gần nhất không có số liệu Mỹ nào có cả thực tế lẫn dự báo;
  - sau khi đọc xong lịch sử, có chỉ số không xuất hiện trong 150 ngày (nhiều khả năng Nasdaq đã đổi tên).
- **Cách tính chỉ số:** ở `lib/data/surprise.ts`, xem LLDD 04 §3b.

### 5.3 `launches` (`lib/sources/launches.ts`)
- **URL:** `https://ll.thespacedevs.com/2.3.0/launches/upcoming/?limit=12`. **Giới hạn 15 request/giờ**, nên chu kỳ là 3 giờ.
- **Lọc:** bỏ trạng thái `Success`, `In Flight`, `Failure`, `Partial Failure` (danh sách "upcoming" vẫn chứa các vụ vừa phóng). Giữ 8 vụ.
- **Lưu:** kind `launch`, `data = { provider, rocket, mission, orbit, pad, country, status, precision, image, webcast }`. Trường `image` là object (`thumbnail_url`/`image_url`).

### 5.4 `polymarket` (`lib/sources/polymarket.ts`)
- **URL:** `https://gamma-api.polymarket.com/events?tag_slug={geopolitics|economy}&active=true&closed=false&order=volume24hr&ascending=false&limit=15`
- **Lưu ý:** **không gọi khi chưa lọc theo tag**. Danh sách không lọc nặng khoảng 19 MB vì lồng hàng trăm market thể thao.
- **Xử lý:**
  - Chỉ dùng market đang mở (`closed === false`).
  - `outcomes`/`outcomePrices` là **chuỗi JSON**, phải `JSON.parse`.
  - Event chỉ có 1 market: lấy xác suất "Yes".
  - Event có nhiều market: mỗi market lấy `groupItemTitle` cùng giá Yes, sắp xếp giảm dần, giữ 4.
- **Lưu:** 12 event có `volume24hr` lớn nhất, kind `polymarket`, `data = { tag, volume24hr, outcomes: [{ label, prob, change24h }] }`.

### 5.5 `kalshi` (`lib/sources/kalshi.ts`)
- **Base URL:** `https://api.elections.kalshi.com/trade-api/v2`. Gọi 2 bước:
  1. `/events?series_ticker=KXFED&status=open`, chọn event có `strike_date` gần nhất trong tương lai.
  2. `/markets?event_ticker=<event>&limit=100`.
- **Lưu:** kind `kalshi_fed`, `title = yes_sub_title` (ví dụ "Above 3.75%"), `data = { prob, strike, eventTitle, eventTicker }`.
  - `prob` lấy từ `last_price_dollars`, nếu không có thì `yes_bid_dollars`. Đây là **chuỗi** như `"0.9900"`; các trường số cũ đều `null`.
  - `strike` được tách từ hậu tố `-T<x>` của ticker.

### 5.6 `hackernews` (`lib/sources/hackernews.ts`)
- **URL:** `https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=30`. Một request thay cho 30 request Firebase.
- **Xử lý:** kết quả không theo thứ hạng HN, nên ta sắp theo `points` và giữ 15.
- **Lưu:** kind `hn`, `data = { points, comments, hnUrl }`.

## 6. Môi trường và sức khỏe

### 6.1 `co2` (`lib/sources/co2.ts`)
- **Bản ngày:** `https://gml.noaa.gov/webdata/ccgg/trends/co2/co2_daily_mlo.csv`.
  - Bắt đầu bằng các dòng `#` và **không có header**; cột là `year,month,day,decimal,ppm`.
  - Lưu 2 năm vào `noaa:co2`.
- **Bản tháng:** `co2_mm_mlo.csv` có header, lấy cột `average`.
  - Lưu 10 năm vào `noaa:co2:monthly`.
- **Giá trị thiếu:** `-999.99`, bị bỏ qua.

### 6.2 `gistemp` (`lib/sources/gistemp.ts`)
- **URL:** `https://data.giss.nasa.gov/gistemp/tabledata_v4/GLB.Ts+dSST.csv`.
- **Định dạng:** dòng 1 là tiêu đề, dòng 2 là header `Year,Jan…Dec,…`; giá trị thiếu là `***`.
- **Lưu:** dị thường nhiệt độ toàn cầu (°C so với 1951–1980) theo tháng, từ 1990, vào `giss:global`.

### 6.3 `airquality` (`lib/sources/airquality.ts`, `config/cities.ts`)
- **URL:** `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=<…>&longitude=<…>&current=us_aqi,pm2_5,pm10&timezone=GMT`
  - Một request cho cả 10 thành phố; kết quả là **mảng theo đúng thứ tự đầu vào**.
  - Dùng `timezone=GMT` để mọi thành phố cùng mốc giờ.
- **Lưu:** kind `airquality`, `data = { aqi, pm25, pm10 }`, `title_vi` lấy từ `config/cities.ts`.
- **Lưu ý:** OpenAQ v3 giờ bắt buộc key (trả 401), nên dùng Open-Meteo.

### 6.4 `who` (`lib/sources/who.ts`)
- **URL:** `https://www.who.int/api/news/diseaseoutbreaknews?$select=Title,OverrideTitle,UseOverrideTitle,PublicationDateAndTime,UrlName,DonId&$orderby=PublicationDateAndTime%20desc&$top=8`
  - **Bắt buộc `$orderby`**, vì mặc định API trả bài cũ nhất (từ 2006) trước.
  - `$select` giảm phản hồi từ 278 KB xuống 3 KB.
  - RSS cũ đã trả 404.
- **Tiêu đề:** dùng `OverrideTitle` nếu `UseOverrideTitle` là true.
- **URL bài:** `https://www.who.int/emergencies/disease-outbreak-news/item/<UrlName>`.

## 7. Việt Nam

### 7.1 `vnindex` — SSI iBoard (`lib/sources/vnindex.ts`)
- **Giá hiện tại:** `https://iboard-query.ssi.com.vn/exchange-index/VNINDEX?hasHistory=false`.
  - Trường `data.indexValue`, `change`, `changePercent`, `time` → ghi vào `quotes`.
  - Trường `advances`, `declines`, `nochanges`, `totalValue` → ghi vào kind `vn_breadth`. `totalValue` là giá trị khớp lệnh (VND); giao dịch thoả thuận nằm riêng ở `totalValuePT`, tổng hai thứ là `allValue`.
  - Cùng response còn có `totalBuyForeignQtty`, `totalSellForeignQtty` (khối lượng cổ phiếu khối ngoại mua/bán, không có giá trị VND, lớn hơn số của VNDirect nên có thể gồm cả bảng khác), không dùng; giá trị khối ngoại lấy từ `vnflows`.
- **Lịch sử:** `https://iboard-api.ssi.com.vn/statistics/charts/history?resolution=1D&symbol=VNINDEX&from=<unix>&to=<unix>` trả các mảng `t` (giây) và `c`.
  - Có dưới 200 điểm thì backfill 430 ngày.
- **Dự phòng (chưa tích hợp):**
  - DNSE: `services.entrade.com.vn/chart-api/v2/ohlcs/index`
  - VNDirect: `api-finfo.vndirect.com.vn/v4/vnmarket_prices` (đã dùng cho VN30, HNX, UPCoM ở `vnstocks`)
  - TCBS không dùng được vì bị Cloudflare chặn.

### 7.1b `vnstocks` — VN30, HNX-Index, UPCoM và cổ phiếu VN30 (`lib/sources/vnstocks.ts`, `VN_INDICES` trong `config/vietnam.ts`)
- **Giá hiện tại của chỉ số:** cùng endpoint SSI với VN-Index, mã `VN30`, `HNXIndex`, `HNXUpcomIndex` (`UPCOM`, `HNX` trả `data:{}`) → `quotes`.
- **Lịch sử chỉ số:** VNDirect `https://api-finfo.vndirect.com.vn/v4/vnmarket_prices?sort=date:desc&q=code:<VN30|HNX|UPCOM>&size=<n>` (`close` là điểm chỉ số). Không dùng lịch sử của SSI vì `HNXIndex` và `HNXUpcomIndex` trả giá trị chia 1000 (0,26 thay vì 256, thử 2026-11-10). Dưới 200 điểm thì lấy 300 phiên, sau đó 5 phiên mỗi lần.
- **Cổ phiếu VN30:** `https://iboard-query.ssi.com.vn/stock/group/VN30`, 30 dòng `stockSymbol, companyNameVi/En, matchedPrice, refPrice, priceChangePercent, nmTotalTradedValue, buyForeignValue, sellForeignValue`, giá tính bằng **VND** (không phải nghìn đồng). Trước phiên chưa có `matchedPrice` thì dùng `refPrice`, thay đổi 0. Dưới 25 dòng thì lỗi.
- **Số cổ phiếu lưu hành:** VNDirect `https://api-finfo.vndirect.com.vn/v4/ratios/latest?order=reportDate&where=code:<30 mã>&filter=itemCode:51004` (`OUTSTANDING_SHARES`), mỗi ngày gọi một lần, lưu ở `kv` `vnstocks:shares`; lỗi thì dùng số hôm trước. Thiếu `order` hoặc `filter` thì API trả 404. Vốn hoá = giá × số cổ phiếu.
- **Lưu:** kind `vn30`, `data = { symbol, name {en, vi}, price, changePct, traded, foreignNet, mcap }`.
- Host `finfo-api.vndirect.com.vn` từ chối kết nối; chỉ dùng `api-finfo`.

### 7.1c `vnflows` — Khối ngoại trên HOSE (`lib/sources/vnflows.ts`)
- **URL:** `https://api-finfo.vndirect.com.vn/v4/foreigns?q=code:VNINDEX&sort=tradingDate&size=<n>`, mới nhất trước, lịch sử từ 2018. Trường `tradingDate, buyVal, sellVal, netVal` (VND), `buyVol, sellVol, netVol` (cổ phiếu). Dòng hôm nay cập nhật trong phiên.
- Dưới 200 điểm thì lấy 400 phiên, sau đó 10 phiên mỗi lần.
- **Lưu:** `vnd:FOREIGN_NET:VNINDEX`, `vnd:FOREIGN_BUY:VNINDEX`, `vnd:FOREIGN_SELL:VNINDEX` (`VN_FOREIGN`), mỗi phiên một điểm.
- **Dự phòng (chưa tích hợp):** CafeF `https://cafef.vn/du-lieu/Ajax/PageNew/DataHistory/GDKhoiNgoai.ashx?Symbol=VNINDEX&PageIndex=1&PageSize=30` (`GTDGRong`, VND; trang 30 dòng; chỉ có dòng hôm nay sau giờ đóng cửa). Khớp VNDirect tới từng đồng ở 6/8 ngày kiểm tra (2026-11-10).

### 7.1d `vnvalue` — Định giá VN-Index (`lib/sources/vnvalue.ts`, 2026-12-01)
- **URL:** `https://api-finfo.vndirect.com.vn/v4/ratios?q=code:VNINDEX~ratioCode:<mã>&sort=reportDate:desc&size=<n>`, cùng host với `vnflows`, không cần key, UA thường chạy được. `PRICE_TO_EARNINGS` (P/E trên lợi nhuận 4 quý gần nhất) và `PRICE_TO_BOOK` (P/B), mỗi phiên một dòng `{ code, reportDate, ratioCode, itemName, value }`; lịch sử từ 15/12/2017 (2.234 phiên ngày 30/11/2026, khoảng 250 mỗi năm). Có cả `PRICE_TO_EARNINGS_AVG_CR_1M` (P/E bình quân 1 tháng), chưa dùng. `/v4/ratios/latest` chỉ trả một mã và bắt buộc `order`.
- Lần đầu (dưới 1.000 điểm) lấy 5.000 dòng, sau đó 30 dòng (VNDirect có thể sửa số sau khi doanh nghiệp nộp báo cáo muộn).
- **Kiểm tra:** P/E ngoài 3–60 hoặc P/B ngoài 0,3–10 thì lỗi (trường đổi nghĩa, sai đơn vị); ngày mới nhất cũ hơn 10 ngày thì vẫn ghi nhưng FAIL.
- **Lưu:** `vnd:PE:VNINDEX`, `vnd:PB:VNINDEX` (`VN_VALUATION`), `SERIES.vnPe`, `SERIES.vnPb`. Từ 2018: P/E 9,5–21,6, P/B 1,41–3,31. Ngày 30/11/2026: P/E 10,39 (cao hơn 1% số phiên), P/B 1,77 (27%).

### 7.2 `sjc` — Giá vàng (`lib/sources/sjc.ts`)
- **Lưu ý:** `sjc.com.vn` (cả `PriceService.ashx` và `/xml/tygiavang.xml`) trả **403 Cloudflare challenge**, nên không gọi trực tiếp được.
- **Chính: `https://www.vang.today/api/prices`.**
  - Trả `prices[CODE] = { name, buy, sell, change_buy, change_sell }`, đơn vị VND/lượng.
  - Ta lấy các mã `SJL1L10` (vàng miếng SJC), `SJ9999` (nhẫn SJC), `DOHNL`, `BTSJC`.
- **Dự phòng: `https://edge-api.pnj.io/ecom-frontend/v1/get-gold-price?zone=00`.**
  - Trả `data[].{ masp, tensp, giaban, giamua }`, đơn vị **nghìn VND/chỉ**, nên nhân 10 000 để ra VND/lượng.
- **Lưu:**
  - kind `gold_vn` với `data = { code, name, buy, sell, changeSell, source, at }` (`at`: lúc đọc giá).
  - Series `goldvn:<code>:sell`, mỗi giờ một điểm. Trang đọc vàng miếng SJC như chuỗi ngày (`intraday` trong `SeriesDef`: giá cuối mỗi ngày Hà Nội, LLDD 04).
  - `calc:SJC_PREMIUM` (`SJC_PREMIUM_ID`, `config/vietnam.ts`): chênh lệch vàng miếng SJC so với vàng thế giới tại lúc đọc (quote `GC=F` × `USDVND=X`, bỏ khi quote cũ hơn 4 ngày), triệu ₫/lượng, mỗi giờ một điểm, từ 2026-12-01. Cảnh báo Telegram so số này với cùng giờ hôm trước (LLDD 03 §9).
- **Khi dùng dự phòng** (2026-12-01): PNJ chỉ có vàng miếng SJC và nhẫn PNJ, nên hai dòng của PNJ được đặt lên danh sách cũ thay vì thay cả danh sách (`mergeGold`). Các dòng PNJ không có (`SJ9999`, `DOHNL`, `BTSJC`) giữ giá và giờ của lần đọc cuối, tối đa một ngày; panel làm mờ và ghi giờ cạnh tên. Nguồn vẫn ok nhưng ghi chú `vang.today unavailable, PNJ fallback; … as of …`. Ngày 30/11/2026, 15/18 lần chạy dùng dự phòng và ba dòng kia biến khỏi panel từ 08:00. Khi vang.today trả lại đủ danh sách thì danh sách mới thay hẳn (dòng PNJ 24K rơi ra).

### 7.3 `vcb` — Vietcombank (`lib/sources/vcb.ts`)
- **URL:** `https://www.vietcombank.com.vn/api/exchangerates?date=YYYY-MM-DD` (ngày theo giờ VN).
  - Trả `Data[].{ currencyCode, cash, transfer, sell }`; giá trị là chuỗi, có thể chứa dấu phẩy.
- **Lưu:**
  - kind `vcb` cho USD, EUR, JPY, CNY, GBP, KRW, SGD, THB, AUD, với `data = { code, cash, transfer, sell }`.
  - Series `vcb:USD:sell`, mỗi ngày một điểm.
- **Lãi suất tiền gửi** (2026-12-01): `https://www.vietcombank.com.vn/api/interestrates?accountType=Personal` (JSON mà trang lãi suất tự gọi), `Data[].{ tenorType: Savings|FixedDeposit|Online, tenor: "12-months"…, currencyCode, tenorDisplay, rates }`, `rates` là phân số một năm (0,054 = 5,4%), `null` ở kỳ hạn mà đồng tiền đó không có. Không có lịch sử: tham số `date` bị bỏ qua. Lấy dòng `Savings`, `12-months`, `VND`, lưu `vcb:SAVE_12M` (`VN_SAVINGS_12M`, %/năm, mỗi ngày một điểm; 1/12/2026: 5,4%). Ngoài 0,5–20% thì lỗi. Phần này hỏng thì tỷ giá vẫn ghi, nguồn ghi chú (LLDD 03 §2.2).
- **Lưu ý:**
  - Bản XML cũ (`portal.vietcombank.com.vn/…/pXML.aspx`) vẫn chạy nhưng yêu cầu tối đa 1 request mỗi 5 phút.
  - Chu kỳ 1 giờ là đủ an toàn.

### 7.3b `gtrends` — Người Việt tìm gì trên Google (`lib/sources/gtrends.ts`)
- **URL:** `https://trends.google.com/trending/rss?geo=VN` (RSS công khai, không key, không có tài liệu chính thức).
- **Định dạng:** mỗi `item` là một từ khoá: `title`, `pubDate` (lúc bắt đầu tăng), `ht:approx_traffic` (`"200+"`, `"2000+"`, có thể `"20K+"`; `parseTraffic` đổi sang số), và vài `ht:news_item` (`ht:news_item_title`, `_url`, `_source`).
- **Cộng dồn:** feed chỉ có 10 từ khoá mới nhất (khoảng 3 giờ), nên mỗi lần chạy gộp với các dòng `gtrends_vn` cũ còn trong 24 giờ (khoá là từ khoá viết thường, lần sau ghi đè số liệu), xếp theo lượt tìm giảm dần rồi mới nhất, giữ 30.
- **Lưu:** kind `gtrends_vn`, `title` = từ khoá, `url` = bài báo đầu tiên (không có thì Google Search), `ts` = `pubDate`, `data = { traffic, news: [{ title, url, source }] }` (tối đa 2 bài).

### 7.3c `vnexpress` — Đọc nhiều trên VnExpress (`lib/sources/vnexpress.ts`)
- **URL:** `https://gw.vnexpress.net/mv?site_id=1000000&category_id=1000000&type=1&limit=20&data_select=article_id,title,share_url,publish_time,article_category`, gateway nội bộ của trang `vnexpress.net/tin-xem-nhieu`, không có tài liệu. `type=1` là 24 giờ qua; `type=2` là danh sách đứng yên từ 2021, đừng dùng. RSS `tin-xem-nhieu.rss` cũng đứng yên từ 2021.
- **Lưu:** 15 bài, kind `vne_top`, `id` = `article_id`, `ts` = `publish_time` × 1000, `data = { category }` (`article_category.cate_name`).

## 8. Crypto

Trang `/[lang]/crypto` đọc các nguồn dưới đây. Không nguồn nào cần key. Các chuỗi đều nằm trong `SERIES` (`config/series.ts`), nên tự có tile, hộp thoại lịch sử, watchlist, quy tắc "Điểm đáng chú ý" và ghi chú AI. Chuỗi chỉ có một điểm mỗi ngày (vốn hóa, tỷ trọng BTC, USDT/VND) thì điểm của hôm nay được ghi đè ở mỗi lần chạy, nên lịch sử bắt đầu tích lũy từ lần chạy đầu tiên.

### 8.1 `coingecko` (`lib/sources/coingecko.ts`)
- **URL:** `api.coingecko.com/api/v3/global`, `/coins/markets?vs_currency=usd&per_page=40&sparkline=true&price_change_percentage=1h,24h,7d`, `/search/trending`. Ba request mỗi 5 phút, dưới hạn mức keyless.
- **Key tùy chọn:** `COINGECKO_API_KEY` (gói Demo miễn phí) được gửi qua header `x-cg-demo-api-key` khi có. Nên đặt khi chạy trên cloud vì IP dùng chung dễ bị 429.
- **Lọc top coin (`pickTopCoins`):** bỏ stablecoin USD (giá trong ±2% quanh $1 và biến động 7 ngày dưới 2%) và bản wrapped/staked (tên chứa wrapped/bridged/staked/restaked, hoặc id `weth`, `wbtc`, `cbbtc`, `steth`, `wsteth`, `weeth`). Giữ 20, sparkline 7 ngày rút còn ~42 điểm.
- **Lưu:** `quotes` + `observations` `cg:total_mcap` (tỷ USD, quote mang % thay đổi 24h), `observations` `cg:btc_dominance`, `items` `crypto_global`, `crypto_top`, `crypto_trending`. Trending lỗi chỉ ghi log, không làm hỏng phần còn lại.

### 8.2 `fng` (`lib/sources/fng.ts`)
- **URL:** `api.alternative.me/fng/?limit=N` (430 ngày ở lần đầu, sau đó 10).
- **Lưu:** `observations` `fng:crypto`; `items` `crypto_fng` giữ nhãn của số đo mới nhất (Extreme Fear … Extreme Greed, dịch qua `messages/*.json` `crypto.fngLevels`).

### 8.3 `deribit` (`lib/sources/deribit.ts`)
- **URL:** `www.deribit.com/api/v2/public/get_volatility_index_data?currency=BTC&resolution=1D` (430 ngày lần đầu). 431 nến trả về trong một lần, không cần phân trang.
- **Lưu:** giá đóng cửa ngày vào `observations` `deribit:DVOL-BTC`.

### 8.4 `defillama` (`lib/sources/defillama.ts`)
- **URL:** `stablecoins.llama.fi/stablecoincharts/all`. Luôn trả toàn bộ lịch sử (khoảng 1,3 MB) nên chạy 6 giờ/lần.
- **Xử lý:** cộng mọi loại peg trong `totalCirculatingUSD` (giống con số tổng trên defillama.com), đổi ra tỷ USD, giữ 430 ngày.
- **Lưu:** `observations` `llama:stablecoins`.
- **Chain:** `api.llama.fi/v2/chains` (TVL hiện tại mỗi chain, USD), lấy 10 chain lớn nhất; mỗi chain gọi thêm `v2/historicalChainTvl/<tên>` (TVL theo ngày, `date` tính bằng giây) để tính thay đổi 7 và 30 ngày, và `overview/fees/<tên>?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true` (`total24h`, `total30d`, `change_7dover7d`; khoảng 0,7 MB mỗi chain). Chain không có trang phí thì để null. Lưu `items` `llama_chains` (`ChainRow`). Phần stablecoin và phần chain chạy độc lập; nguồn chỉ FAIL khi cả hai lỗi.

### 8.5 `mempool` (`lib/sources/mempool.ts`)
- **URL:** `mempool.space/api/blocks/tip/height`, `/v1/difficulty-adjustment`, `/v1/fees/recommended`, `/v1/mining/hashrate/1m`.
- **Halving (`halvingInfo`):** mốc kế tiếp là bội số 210.000 khối; thời điểm ước tính theo thời gian khối trung bình của chu kỳ độ khó hiện tại (ngoài khoảng 5–20 phút thì dùng 10 phút).
- **Lưu:** một dòng `items` `btc_network`.

### 8.6 `binance` (`lib/sources/binance.ts`)
- **Hợp đồng vĩnh cửu:** `fapi.binance.com/fapi/v1/premiumIndex?symbol=` và `/futures/data/openInterestHist?period=1h&limit=25` cho BTC, ETH, SOL. Funding quy năm = rate × 3 × 365 (kỳ funding 8 giờ). Lưu `items` `crypto_perps`.
- **P2P USDT/VND (không chính thức):** `POST p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search` với `tradeType` `BUY` (người dùng mua, quảng cáo bán, giá tăng dần) và `SELL`. Lấy trung vị 10 quảng cáo đầu mỗi chiều. Hai chiều có thể chéo nhau vì mỗi quảng cáo có hạn mức và điều kiện riêng. Lưu `items` `usdt_p2p` và `observations` `binance:USDTVND` (giá giữa). Trang so giá mua với giá bán USD của Vietcombank.
- **Lịch sử BTC theo ngày** (`BTC_HISTORY` trong `config/series.ts`): `futures/data/openInterestHist?symbol=BTCUSDT&period=1d&limit=30` (`sumOpenInterest`, tính bằng BTC, lưu `binance:OI:BTC`), `futures/data/globalLongShortAccountRatio?…&period=1d&limit=30` (`longShortRatio`, lưu `binance:LSR:BTC`), `fapi/v1/fundingRate?symbol=BTCUSDT&limit=93` (các kỳ funding 8 giờ, gộp thành bình quân ngày quy năm, `dailyFundingApr`, lưu `binance:FUNDAPR:BTC`). Binance chỉ trả 30 ngày gần nhất nên series dài dần từ 12/10/2026.
- **Chặn theo quốc gia:** Binance trả 451 cho một số nước (có Mỹ). Ba phần (hợp đồng vĩnh cửu, P2P, lịch sử BTC) chạy độc lập: phần nào lỗi thì ghi log, nguồn chỉ FAIL khi cả ba lỗi. Lưu ý khi chọn region để deploy.

### 8.6b `etfflows` (`lib/sources/etfflows.ts`)
- **URL:** `https://bitbo.io/treasuries/etf-flows/`, HTML có một bảng: hàng tiêu đề `Date, IBIT, FBTC, GBTC, BTC, BITB, ARKB, …, Totals`, rồi khoảng 10 phiên gần nhất ("Nov 06, 2026"), triệu USD, cuối bảng là các dòng Total, Average, Maximum, Minimum (bỏ qua). Tiêu đề không còn cột `Totals` thì lỗi.
- Farside (`farside.co.uk`) trả 403 Cloudflare; SoSoValue (`api.sosovalue.xyz`, `sosovalue.com`) 403; endpoint biểu đồ của The Block trả 410; Coinglass public lỗi (thử 2026-11-10).
- **Lưu:** `etf:BTC:TOTAL` và `etf:BTC:<quỹ>` cho IBIT, FBTC, GBTC, ARKB, BITB (`BTC_ETF` trong `config/series.ts`), mỗi phiên một điểm, nên lịch sử dài dần; `items` `btc_etf_latest` là phiên mới nhất đủ mọi quỹ.
- **Lưu ý:** bảng của bitbo có thể thiếu ngày hoặc ghi 0 cho ngày chưa cập nhật (ngày 10/11/2026: thiếu 3/11, 26/10 ghi −0,0).

### 8.7 Tin và kèo crypto
- **RSS:** CoinDesk, Cointelegraph, The Block, Decrypt, Coin68 (`crypto: true` trong `config/feeds.ts`). Các bài này **không** vào danh sách tin thế giới và đầu vào Brief; trang crypto đọc chúng cùng bài có `topic = crypto` từ các báo khác (`getCryptoNews`). Coin68 dùng `coin68.com/rss/tin-moi-nhat.rss` (`/feed/` trả HTML).
- **Polymarket:** nguồn `polymarket` gọi thêm tag `crypto` (`limit=40`), bỏ kèo kết thúc trong vòng 48 giờ (phần lớn là "BTC lên hay xuống hôm nay"), giữ 8 kèo vào kind `polymarket_crypto`.

### 7.4 `sbv` — Lãi suất tái cấp vốn NHNN (`lib/sources/sbv.ts`, `config/policy-rates.ts`)
- **Không gọi mạng.** Trang "Lãi suất" của NHNN (`https://sbv.gov.vn/vi/lãi-suất1`) có bảng "Các mức lãi suất do Ngân hàng Nhà nước quy định" (tái chiết khấu, tái cấp vốn, kèm số quyết định và ngày áp dụng) và lãi suất liên ngân hàng, nhưng tường lửa F5 của NHNN trả "Request Rejected" cho `fetch` của Node. Vì vậy các lần đổi lãi suất khai báo tay trong `SBV_REFI_STEPS`.
- **Lưu:** `sbv:REFI`, mỗi ngày một điểm từ bước đầu (23/9/2022) đến hôm nay, cùng dạng với `bis:<area>` để trang đọc mọi lãi suất điều hành như nhau (`policyRateId` trong `config/countries.ts`).
- **Hạn kiểm tra:** `SBV_CHECKED` là ngày đối chiếu gần nhất với trang NHNN. Quá `SBV_RECHECK_DAYS` (180 ngày) thì nguồn FAIL với lời nhắc, panel hiện "Dữ liệu cũ" hoặc "Lỗi nguồn" thay vì im lặng hiện số có thể đã cũ. NHNN đổi lãi suất thì thêm một bước và cập nhật `SBV_CHECKED`.
- **Lịch sử đã khai báo:** 5,0% từ 23/9/2022 (1606/QĐ-NHNN), 6,0% từ 25/10/2022 (1809/QĐ-NHNN), 5,5% từ 3/4/2023 (574/QĐ-NHNN), 4,5% từ 19/6/2023 (1123/QĐ-NHNN; trang NHNN ghi nhầm ngày áp dụng là 19/03/2023).

### 7.4b `sbvrate` — Tỷ giá trung tâm NHNN (`lib/sources/sbvrate.ts`)
- `sbv.gov.vn` trả trang "Request Rejected" của F5 cho Node và 403 cho curl, `dttktt.sbv.gov.vn` timeout (thử 2026-11-10), nên đọc bản Techcombank đăng lại.
- **URL:** `https://techcombank.com/content/techcombank/web/vn/vi/cong-cu-tien-ich/ty-gia/_jcr_content.exchange-rates.integration.json` (hôm nay) hoặc `…exchange-rates.YYYY-MM-DD.integration.json` (theo ngày). Trường `otherRate.data[0].{central, floor, ceiling}`, chuỗi VND/USD; ngày không công bố (Chủ nhật, lễ) thì `data: []`.
- Chỉ lưu `central`; biên độ ±5% (`VN_BAND`) tự tính vì `floor`/`ceiling` ở file cũ đôi khi sai (2021-06-01 trần bằng sàn).
- **Lưu:** `sbv:CENTRAL` (`VN_CENTRAL_RATE`), mỗi ngày một điểm. Mỗi lần chạy đọc hôm nay, hôm qua, hôm kia, rồi lùi tiếp tối đa 120 ngày từ con trỏ `kv` `sbvrate:backfilled-to`, đến khi đủ 400 ngày.
- **Đối chiếu:** 25.600 (10/11) và 25.610 (9/11) khớp với VietinBank (`/ca-nhan/ty-gia-khcn`, chỉ có hôm nay) và bản tin của Thời báo Ngân hàng.

### 7.4c `petrolimex` — Giá xăng dầu (`lib/sources/petrolimex.ts`)
- Trang `petrolimex.com.vn` nạp bảng giá bằng script. API phía sau: `GET https://portals.petrolimex.com.vn/~apis/portals/cms.item/search?x-request=<base64url(JSON)>`, JSON lọc lấy từ `portals.petrolimex.com.vn/_themes/sunrise/js/all.js` (`__vieapps.prices.fetch`). Không cần session hay token.
- Trả `Objects[]` 6 mặt hàng (2026-11-10: E10 RON 95-V, E10 RON 95-III, E5 RON 92-II, DO 0,001S-V, DO 0,05S-II, dầu hỏa 2-K) với `Title, EnglishTitle, Zone1Price, Zone2Price` (₫/lít), `DIsplayOrder` (viết hoa chữ I), `LastModified` (ISO UTC). Không có ngày kỳ điều hành; dùng `LastModified` lớn nhất. Dưới 3 mặt hàng hoặc giá ngoài 5.000–100.000 thì lỗi.
- **Lưu:** kind `fuel_vn` (`data = { id, name {en, vi}, zone1, zone2, change, modified }`), series `petrolimex:<ID>:z1` mỗi ngày một điểm. API không có lịch sử nên `change` (so với giá khác gần nhất đã lưu, `lastChange`) chỉ có sau kỳ điều hành đầu tiên ghi nhận được.

### 7.4d `ibrate` — Lãi suất liên ngân hàng (`lib/sources/ibrate.ts`)
- NHNN công bố hằng ngày nhưng `sbv.gov.vn` chặn Node. Thời báo Ngân hàng (báo của NHNN) đăng lại trong bản tin "Điểm lại thông tin kinh tế ngày D/M", mỗi bài có một câu cố định: "Thị trường tiền tệ liên ngân hàng ngày 09/11, lãi suất bình quân liên ngân hàng VND … giao dịch tại: qua đêm 4,60%; 1 tuần 4,95%; 2 tuần 5,10% và 1 tháng 5,50%."
- **Danh sách bài:** `https://thoibaonganhang.vn/tag/diem-lai-thong-tin-kinh-te-5241.tag` (khoảng 12 bài gần nhất, không phân trang). Mỗi lần chạy chỉ đọc bài chưa xử lý (`kv` `ibrate:done`, giữ 60 URL). Lấy mọi link `diem-lai-thong-tin-kinh-te-*` trừ bản tin tuần (`-tuan-tu-…`): bản tin của một ngày có khi mang tên khác (23/11/2026: `…-truoc-ngay-nghi-van-hoa-viet-nam-…`). Bản tin tuần không có câu của ngày, và mức "chốt" thứ Sáu trong đó không khớp số bình quân của bản tin ngày (20/11/2026: qua đêm 4,50% trong bản tuần, 5,30% theo mức thay đổi ở hai bản tin sau), nên không đọc: thứ Sáu do nguồn `ibfriday` điền sau một tuần (§7.4e). URL chỉ được ghi vào `ibrate:done` sau khi các điểm đã lưu.
- **Tách số:** regex `RATE` lấy ngày/tháng và 4 kỳ hạn; năm là năm khiến ngày nằm trong quá khứ. Bài tuần không có câu này thì bỏ qua; có bài mới mà không bài nào khớp thì lỗi (đổi cách viết). Lãi suất ngoài 0–30% thì lỗi.
- **Giới hạn:** bài ra khoảng 8 giờ sáng hôm sau, có ngày không có bài (6/11, 4/11, 30/10, 23/10), là văn xuôi nên dễ vỡ khi toà soạn đổi câu. Lịch sử chỉ bắt đầu từ các bài còn trên trang tag (15/10/2026).
- **Lợi suất TPCP:** cùng bài có câu "Lợi suất TPCP (hoặc trái phiếu chính phủ) trên thị trường thứ cấp … chốt phiên (ở mức): 3 năm …; 10 năm 4,47%; …" (regex `BOND`), lấy kỳ hạn 10 năm, lưu `vn:GB10Y` (`VN_GB10Y`). Đây là `y10` của Việt Nam trên bảng sức khoẻ trang Vĩ mô (§7.5). Thiếu câu này thì bài vẫn được dùng cho lãi suất liên ngân hàng.
- **Lưu:** `sbv:IB_ON`, `sbv:IB_1W`, `sbv:IB_2W`, `sbv:IB_1M` (`VN_INTERBANK`), `vn:GB10Y`. Tile `vnIbOn` ở panel Kinh tế Việt Nam.
- Đã thử, không dùng được: Techcombank `tenorRate` luôn rỗng; vira.org.vn là ảnh và PDF; Vietstock cần token phiên; CafeF và 24hmoney 404; Simplize `ECONOMICS:VNINBR` chỉ có kỳ hạn 3 tháng, không rõ nguồn.
- **Số của bản tin khác số NHNN công bố.** Trang "Lãi suất thị trường liên ngân hàng" của NHNN lấy bảng từ API Liferay `https://sbv.gov.vn/o/headless-delivery/v1.0/content-structures/3450260/structured-contents?pageSize=100&sort=datePublished:desc` (khoảng 3.200 bản ghi từ 2014; mỗi bản ghi có `ngayApDung` là ngày giao dịch lúc 00:00 giờ Việt Nam, kỳ hạn qua đêm đến 9 tháng kèm doanh số; dấu "(*)" là kỳ hạn không có giao dịch, lấy số của ngày ghi trong ghi chú). Số thứ Sáu ra sáng thứ Hai. So với bản tin của Thời báo Ngân hàng (Báo Lâm Đồng ghi đó là số của Hiệp hội Thị trường Tài chính Liên ngân hàng, VIRA): qua đêm gần như trùng (26/11: NHNN 6,05, bản tin 6,1), kỳ hạn dài lệch nhiều (25/11, 1 tháng: 3,48 và 5,6). API này không dùng được từ worker: tường lửa F5 trả 403 cho mọi request của Node (cả `fetch` lẫn `https`, đổi header cũng vậy), curl với header trình duyệt qua được khoảng một nửa rồi bị chặn hết sau khoảng 80 request dò (2026-12-01). Không lách.

### 7.4e `ibfriday` — Lãi suất liên ngân hàng thứ Sáu, AI trích (`lib/sources/ibfriday.ts`)
- Thời báo Tài chính Việt Nam (báo của Bộ Tài chính) đăng bài tuần "Thị trường tiền tệ tuần 23 - 27/11: …" tối thứ Sáu hoặc sáng thứ Bảy, khi NHNN chưa công bố số thứ Sáu của tuần đó. Bài cho mức mới nhất trong tuần (thường thứ Năm) và mức thay đổi so với "cuối tuần trước" của từng kỳ hạn, nên thứ Sáu tuần trước = mức − thay đổi. Kiểm tra cả 9 bài từ tuần 28/9–2/10 đến 23–27/11/2026 với API của NHNN (§7.4d): 36/36 số khớp đúng từng chữ số (20/11: 6,1 − 0,84 = 5,26 qua đêm). Như vậy điểm thứ Sáu là số bình quân của NHNN, còn thứ Hai–Năm là số của bản tin (lệch nhau như ghi ở §7.4d).
- **Danh sách bài:** trang tag `https://thoibaotaichinhvietnam.vn/tag/thi-truong-tien-te-12122.tag` (khoảng 9 bài tuần gần nhất), link `thi-truong-tien-te-tuan-*`. Mỗi bài: `og:title`, `article:published_time`, thân bài trong `class="article-detail-content"` tới `<div class="article-tags` (bỏ script, style, figure). Tuần lấy từ tiêu đề (`weekOf`: "tuần 23 - 27/11", "tuần 2-6/11", "tuần 28/9 - 2/10"; năm theo ngày đăng, tuần cuối năm đăng tháng 1 vẫn đúng); thứ Sáu là thứ Sáu ngay trước ngày đầu tuần. Thứ Sáu đó là ngày nghỉ (`VN_MARKET_HOLIDAYS`) thì bỏ bài, vì "cuối tuần trước" khi đó là thứ Năm, ngày `ibrate` đã có.
- **Tách số:** câu chữ đổi theo tuần ("Chốt ngày 19/11, … ở mức 4,68%/năm, giảm 0,86 điểm phần trăm so với cuối tuần trước"; "Ngày 26/11, … ở mức 6,1%/năm, tăng 0,84 điểm phần trăm"; "thấp hơn 1,28 điểm phần trăm so với mức 5,79%/năm ngày 30/10"; tuần 9–13/11 nêu mức và thay đổi ở hai câu liền nhau), nên model `fast` chỉ chỗ (LLDD 05 §3f). Code kiểm tra (`fridayRates`): phần "so với …" phải có trong bài và là cuối tuần trước hoặc đúng ngày thứ Sáu đó; ngày của mức phải nằm trong tuần; với từng kỳ hạn, đoạn trích phải có nguyên văn trong bài, không nói về USD, nêu đúng kỳ hạn đó và không kỳ hạn nào khác, chứa mức ("4,8%") và mức thay đổi đứng ngay sau động từ chỉ chiều (`moveSign`: tăng, nhích, thêm, cao hơn là lên; giảm, thấp hơn, hạ, lùi là xuống; "giảm thêm" là xuống). Kết quả làm tròn 2 chữ số, phải trong 0–30%.
- **Lưu:** `sbv:IB_ON`, `sbv:IB_1W`, `sbv:IB_2W`, `sbv:IB_1M` (`VN_INTERBANK`) tại ngày thứ Sáu. `kv['ibfriday:columns']` giữ từng bài: thứ Sáu, số giữ, số bỏ kèm lý do, model; bài không qua kiểm tra được đọc lại 1 lần (`MAX_ATTEMPTS` 2) rồi thôi. Mọi bài mới đều không qua thì lần chạy lỗi. Chạy 6 giờ một lần, mỗi bài mới một lượt gọi AI.
- **Giới hạn:** thứ Sáu có sau một tuần (thứ Sáu 27/11 có khi bài tuần 30/11–4/12 ra). Lịch sử theo trang tag: lần chạy đầu 2026-12-01 nạp 9 thứ Sáu từ 25/9 đến 20/11, đều đủ 4 kỳ hạn; 25/9, 2/10 và 9/10 có trước ngày đầu của `ibrate` (15/10).

### 7.5 Lợi suất trái phiếu chính phủ Việt Nam (HNX chưa tích hợp; đang dùng `ibrate`, §7.4d)
- HNX công bố đường cong lợi suất mỗi ngày giao dịch: `POST https://hnx.vn/ModuleReportBonds/Bond_YieldCurve/SearchAndNextPageYieldCurveData` với `pDate=dd/mm/yyyy` trả bảng HTML (kỳ hạn, spot rate liên tục, par yield, spot rate theo năm); ngày không giao dịch chỉ có dòng tiêu đề. Ngày 6/11/2026: par yield 10 năm 4,51%.
- `hnx.vn` không gửi chứng chỉ trung gian (GlobalSign GCC R3 EV TLS CA 2025), nên `fetch` của Node báo `UNABLE_TO_VERIFY_LEAF_SIGNATURE` dù `curl` trên macOS chạy được. Cần bổ sung chứng chỉ trung gian mới tích hợp được. Từ 2026-11-10 ô lợi suất 10 năm của Việt Nam lấy từ bản tin của Thời báo Ngân hàng (`vn:GB10Y`, chốt phiên thứ cấp: 4,47% ngày 9/11, so với par yield 4,51% của HNX ngày 6/11), chỉ có từ 15/10/2026.

### 7.6 `nso` — Số liệu tháng của Cục Thống kê, AI trích (`lib/sources/nso.ts`, `config/nso.ts`)
Cục Thống kê (`nso.gov.vn`, trước là Tổng cục Thống kê `gso.gov.vn`, tên miền cũ không còn phân giải) không có API. Số tháng nằm trong bài "Báo cáo tình hình kinh tế – xã hội tháng …", văn xuôi, đăng ngày 3–6 tháng sau. Người dùng chọn ngày 2026-11-12 cho AI trích số (thay vì form nhập tay), có kiểm tra và gắn nhãn "AI trích" (BR-22).

- **Liệt kê:** API WordPress `https://www.nso.gov.vn/wp-json/wp/v2/posts?categories=84&per_page=100&after=2025-01-01T00:00:00&_fields=id,date,link,title` (category 84 "Công nghiệp" chứa mọi báo cáo tháng; khoảng 115 bài từ 2025, 2 trang). Chỉ giữ bài có tiêu đề bắt đầu bằng "Báo cáo tình hình kinh tế – xã hội" (`reportMonth`): tháng lấy từ "tháng Mười", "tháng Mười Một" (so khớp phân biệt hoa thường, vì "8 tháng năm 2026" không phải tháng Năm) hoặc "quý I…IV" (→ tháng 3/6/9/12), năm là "năm YYYY" cuối cùng. Ngày đăng phải trong khoảng −2 đến 70 ngày sau khi tháng đó kết thúc. Bài "Một số nét chính…", "Thông cáo báo chí…", infographic bị bỏ.
- **Nội dung:** `GET /wp-json/wp/v2/posts/<id>?_fields=id,content`, `content.rendered` → văn bản (`htmlText`, NFC, bỏ soft hyphen, gộp khoảng trắng), 16–30 nghìn ký tự (báo cáo quý dài hơn), cắt ở 60 nghìn. Bài còn có file `.docx` và `.xlsx` đính kèm, chưa dùng.
- **Chỉ số** (`NSO_FIELDS`): xuất khẩu, nhập khẩu, cán cân thương mại của tháng (tỷ USD), xuất khẩu so cùng kỳ, xuất khẩu sang Mỹ lũy kế, IIP và bán lẻ so cùng kỳ của tháng, CPI so cùng kỳ và so tháng trước, FDI giải ngân lũy kế (kèm so cùng kỳ), FDI đăng ký lũy kế; báo cáo quý có thêm tăng trưởng tín dụng so với cuối năm trước và GDP quý so cùng kỳ. Báo cáo quý không có IIP của riêng tháng cuối quý (chỉ có số quý), báo cáo tháng không có tín dụng.
- **AI:** model `fast`, một lượt mỗi báo cáo (khoảng 6–13K token vào, 1K ra, 4–9 giây với `gemini-3.5-flash-lite`), xem LLDD 05 §3e. Model chỉ trả, cho mỗi chỉ số, con số đúng như in (`"51,4"`), cờ giảm/nhập siêu và đoạn trích nguyên văn.
- **Kiểm tra** (`checkPick`, `checkReport`), không đạt thì bỏ số đó và ghi lý do:
  - đoạn trích có trong văn bản, chứa đúng con số (không dính chữ số khác);
  - câu chứa đoạn trích, tính từ đầu câu trong báo cáo đến hết đoạn trích, có từ khoá của chỉ số (`must`: "xuất khẩu", "IIP|sản xuất công nghiệp", "bán lẻ", "tín dụng", "GDP" và "quý"…) và, với số của tháng, tên tháng ("tháng Mười" nhưng không phải "tháng Mười Một" hay "mười tháng"; hoặc "tháng 10" / "tháng 10/2026", không nhận "tháng 12/2025");
  - số so sánh phải có "cùng kỳ" (hoặc "tháng trước" với CPI so tháng trước) ngay sau con số hoặc trước nó trong cùng mệnh đề (`after`), nên "tăng 4,41% so với tháng 12/2025" không thay được CPI so cùng kỳ;
  - dấu lấy theo từ gần nhất trước con số ("giảm", "nhập siêu" → âm); cờ của model trái với văn bản thì bỏ;
  - nằm trong khoảng hợp lý (`min`, `max`);
  - xuất khẩu − nhập khẩu phải bằng cán cân (lệch ≤ 0,05 tỷ), không thì bỏ cả ba. Câu nhập khẩu thường không nhắc lại tháng ("Nhập khẩu hàng hóa đạt 57,36 tỷ USD" ngay sau xuất khẩu tháng Mười), nên nhập khẩu được nhận khi đẳng thức này đúng với xuất khẩu và cán cân của tháng. Báo cáo tháng Một chỉ ghi cán cân một lần, không nêu tháng: khi có xuất và nhập khẩu thì cán cân = xuất − nhập (`derived`).
  - Báo cáo có dưới 4 số qua kiểm tra thì coi là lỗi (thử lại tối đa 3 lần, sau đó bỏ qua và ghi log). Chỉ lỗi nội dung (`ReportError`: báo cáo quá ngắn, model không trả số, dưới 4 số đạt) mới tính vào 3 lần; tải bài lỗi hay model lỗi (503, mất mạng) làm cả lần chạy lỗi và không tính, để ba lần lỗi tạm thời không loại hẳn báo cáo của tháng.
- **Lưu:** `observations` `nso:<KEY>` (`EXPORTS`, `EXPORTS_YOY`, `IMPORTS`, `TRADE_BAL`, `EXPORTS_US_YTD`, `IIP_YOY`, `RETAIL_YOY`, `CPI_YOY`, `CPI_MOM`, `FDI_DISB_YTD`, `FDI_DISB_YTD_YOY`, `FDI_REG_YTD`, `CREDIT_YTD`, `GDP_YOY`), ts = ngày đầu tháng của báo cáo; `GDP_YOY` ở ngày đầu quý (như `wb:GDP:VNM`). Tỷ USD và %, có dấu. `kv` `nso:reports`: theo "YYYY-MM", bài nào (id, link, tiêu đề, ngày đăng), model, số đã giữ, số trống, số bị bỏ kèm lý do, số tính ra, lỗi và số lần thử. `kv` `nso:pending`: số báo cáo còn chờ đọc.
- **Lịch:** đọc lùi tới 1/2025 (`NSO_SINCE`), 3 báo cáo mỗi lượt, 10 phút một lượt cho tới khi hết; sau đó 6 giờ một lần. Báo cáo đã đọc không đọc lại trừ khi bài đổi id. Số sơ bộ, không cập nhật khi Cục Thống kê điều chỉnh ở kỳ sau.
- **Báo lỗi khi:** không tìm thấy báo cáo nào, báo cáo mới nhất cũ hơn 70 ngày (tiêu đề hay category đã đổi), hoặc mọi báo cáo của lượt đều lỗi. Chưa cấu hình AI thì nguồn bị bỏ qua (`needsAi`).
- **Lần chạy đầu (2026-11-12):** 6 báo cáo 5–10/2026, 12–13 số mỗi báo cáo; số bị bỏ chủ yếu là "đoạn trích không có trong văn bản" (model sửa chữ khi chép), số của tháng 10: xuất khẩu 64,67 tỷ USD (+51,4%), xuất siêu 7,31 tỷ, IIP +15,0%, CPI 5,09%; tháng 9: tín dụng 10,89%, GDP quý III 9,95%.
- **Đọc ra:** panel "Số liệu tháng" trang Việt Nam (LLDD 04 §3c, `vnMonthly` trong `lib/data/nso.ts`); bảng sức khoẻ trang Vĩ mô và panel lạm phát trang tổng quan lấy `nso:CPI_YOY` / `nso:GDP_YOY` khi mới hơn IMF / World Bank (`office` trong `config/countries.ts`, `cpiIds`, `gdpIds`; bằng kỳ thì giữ IMF / World Bank).

## 8b. Công nghệ

Trang `/[lang]/tech` (BR-23) đọc các nguồn dưới đây cùng `yahoo` (§2.1) và `hackernews` (§5.6). Không nguồn nào cần key. Danh sách cổ phiếu và trang trạng thái khai báo trong `config/tech.ts`.

### 8b.1 `cloudstatus` — Trạng thái các đám mây và dịch vụ (`lib/sources/cloudstatus.ts`)
- **Mỗi nhà cung cấp một định dạng**, cùng quy về `ServiceStatus = { level, description, incidents[] }` với `level` thuộc `none | maintenance | unknown | minor | major | critical`:
  - **Statuspage của Atlassian** (Cloudflare, GitHub, Vercel, Claude): `/api/v2/status.json` và `/api/v2/incidents/unresolved.json`. Không dùng `summary.json` vì bản của Cloudflare liệt kê mọi PoP và nặng khoảng 200 KB. `level` lấy mức nặng hơn giữa chỉ báo chung và các sự cố đang mở: GitHub có lúc vẫn ghi "All Systems Operational" khi đang mở sự cố "minor".
  - **OpenAI**: trang đã chuyển khỏi Statuspage, `incidents/unresolved.json` trả 404. `summary.json` cho chỉ báo chung; đến cuối 11/2026 nó không còn mảng `incidents`, khi đó đọc thêm `incidents.json` (cả sự cố đã đóng) và giữ các mục chưa có `resolved_at`, trạng thái khác `resolved`/`postmortem` (`unresolved`).
  - **AWS**: `health.aws.amazon.com/public/currentevents`, JSON mã hoá **UTF-16 big-endian có BOM** (`decodeUtf16`). `status` 1 = thông tin, 2 = suy giảm, 3 = gián đoạn; 0 (đã xử lý) bị bỏ. Ngày 9/11/2026 có hai sự kiện "Region Availability" ở UAE và Bahrain, mở từ đầu tháng 3/2026 và vẫn cập nhật đến tháng 9.
  - **Google Cloud**: `status.cloud.google.com/incidents.json` (khoảng 290 KB). Sự cố đang mở là sự cố chưa có `end`; `status_impact` `SERVICE_OUTAGE` → major, `SERVICE_DISRUPTION` → minor, `SERVICE_INFORMATION` → none.
  - **Azure**: RSS `azure.status.microsoft/en-us/status/feed/`, chỉ có item khi đang có sự cố và không ghi mức độ, nên mỗi item là `unknown` ("Có sự cố").
- **Lỗi:** một trang đọc không được thì dòng của nó lưu `level: null` cùng `error` (giao diện ghi "Không đọc được trang trạng thái"), không bao giờ hiện là "bình thường". Nguồn chỉ FAIL khi cả 8 trang đều lỗi.
- **Lưu:** `items` `status`, mỗi dịch vụ một dòng (`id` = khoá trong `STATUS_SERVICES`, `url` = trang trạng thái), tối đa 5 sự cố mỗi dịch vụ.

### 8b.2 `openrouter` — Model AI mới (`lib/sources/openrouter.ts`)
- **URL:** `openrouter.ai/api/v1/models` (khoảng 460 model, 830 KB).
- **Lọc (`pickNewModels`):** model có `created` trong 30 ngày; bỏ biến thể (id có `:`, ví dụ `:free`, `:batch`), alias (`~vendor/...-latest`) và bộ định tuyến `openrouter/*`. Giá theo token đổi ra USD/1 triệu token; giá âm nghĩa là "tuỳ tuyến" nên lưu `null`, không coi là miễn phí. `open` = có `hugging_face_id` (trọng số công khai). Nhà cung cấp và tên tách từ `name` ("Google: Gemini …").
- **Lưu ý:** `created` là ngày OpenRouter đưa model lên, thường chỉ sau ngày ra mắt vài hôm. Model "stealth" (ẩn danh, miễn phí) vẫn được giữ vì là tin.
- **Lưu:** `items` `ai_models` (tối đa 80), `data` = `AiModel`.

### 8b.3 `huggingface` — Nghiên cứu AI (`lib/sources/huggingface.ts`)
- **Bài nghiên cứu:** `huggingface.co/api/daily_papers?limit=100`. Giữ bài được đưa lên Daily Papers trong 3 ngày (`submittedOnDailyAt`), xếp theo `upvotes`, lấy 20. `data = { en, upvotes, comments, org, authors, github }`; `en` là tiêu đề gốc để làm tooltip khi giao diện hiện bản dịch. Tiêu đề được AI dịch (kind `hf_papers` nằm trong `TRANSLATED_ITEM_KINDS`, LLDD 05 §2).
- **Model đang hot:** `huggingface.co/api/models?sort=trendingScore&limit=50`, bỏ bản đóng gói lại của model khác (tên chứa gguf, awq, gptq, exl2, mlx, comfy, uncensored, abliterat, heretic), lấy 12. `data = { likes, downloads, task }`.
- **Lưu:** `items` `hf_papers`, `hf_models`. Một phần rỗng thì giữ snapshot cũ của phần đó; nguồn FAIL khi cả hai rỗng.

### 8b.4 `kev` — Lỗ hổng đang bị khai thác (`lib/sources/kev.ts`)
- **URL:** `www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json` (toàn bộ danh mục, khoảng 1,8 MB, cập nhật vài lần mỗi tuần). Lỗi thì đọc bản của chính CISA trên GitHub (`raw.githubusercontent.com/cisagov/kev-data/develop/known_exploited_vulnerabilities.json`, cùng file): từ 26/11/2026 `cisa.gov` trả 403 cho khoảng một nửa số request.
- **Lọc (`recentKev`):** mục có `dateAdded` trong 30 ngày, mới nhất trước, cùng ngày thì số CVE lớn hơn trước; tối đa 60.
- **Lưu:** `items` `kev`, `id` = CVE, `url` = trang NVD, `ts` = ngày thêm, `data = { vendor, product, due, ransomware, desc }`. `due` là hạn vá CISA đặt cho cơ quan liên bang Mỹ; `ransomware` = `knownRansomwareCampaignUse === "Known"`.
- **Theo hãng (`kevByVendor`):** cùng lượt tải, đếm số lỗ hổng được thêm theo `vendorProject` trong 90 và 365 ngày (`KEV_VENDOR_WINDOWS`), 12 hãng nhiều nhất, kèm số dùng trong ransomware và tổng cả cửa sổ. Lưu `items` `kev_vendors`, `id` = số ngày, `data = { days, total, rows: [{ vendor, n, ransomware }] }`. Panel "Hãng nào đang bị nhắm" đọc kind này, vì `kev` chỉ giữ 30 ngày.

### 8b.5 Tin công nghệ
- **RSS:** The Verge, Ars Technica, TechCrunch, MIT Technology Review, VnExpress Khoa học công nghệ (`tech: true` trong `config/feeds.ts`). Giống báo crypto, các bài này **không** vào tin thế giới và đầu vào Brief (`DESK_OUTLETS`); trang Công nghệ đọc chúng cùng bài có `topic = tech` từ báo khác, trừ báo crypto (`getTechNews`).
- Báo được nhận ra theo `name`, nên feed VnExpress mục KHCN mang tên riêng `VnExpress KHCN` để không kéo các mục VnExpress khác ra khỏi tin thế giới.

### 8b.x Doanh thu tháng Đài Loan, tuyển dụng, hết hỗ trợ (2026-11-10)
- **`twse`** (`lib/sources/twse.ts`, `TW_REVENUE` trong `config/tech.ts`): `https://openapi.twse.com.tw/v1/opendata/t187ap05_L`, mảng mọi công ty niêm yết với khoá tiếng Trung: `資料年月` (năm Dân Quốc + tháng, "11509" = 9/2026), `公司代號`, `營業收入-當月營收` (nghìn Đài tệ), `營業收入-上月比較增減(%)`, `營業收入-去年同月增減(%)`, `累計營業收入-前期比較增減(%)`. Chỉ có tháng mới nhất của mỗi công ty. Lấy 7 mã: 2330 TSMC, 2317 Hồng Hải, 2382 Quanta, 3231 Wistron, 2454 MediaTek, 3711 ASE, 2308 Delta. Lưu `twse:REV:<mã>` (tỷ Đài tệ, mỗi tháng một điểm) và `items` `tw_revenue`.
- **`hnhiring`** (`lib/sources/hnhiring.ts`): `hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=100` tìm chủ đề "Ask HN: Who is hiring? (Tháng Năm)"; số tin tuyển = độ dài `kids` (bình luận cấp 1) của `hacker-news.firebaseio.com/v0/item/<id>.json`. Chỉ lưu tháng đã kết thúc (chủ đề còn nhận tin vài tuần), đọc lại tháng trước mỗi lần chạy. Lưu `hn:WHOISHIRING`.
- **`eol`** (`lib/sources/eol.ts`, `EOL_PRODUCTS`): `endoflife.date/api/<slug>.json` cho Node.js, Next.js, React, Python, PostgreSQL, Kubernetes (TypeScript không có trang, trả 404); TypeScript lấy `registry.npmjs.org/typescript/latest` và ngày phát hành từ `time` của tài liệu đầy đủ. Mỗi sản phẩm: dòng mới nhất, bản mới nhất, và dòng còn hỗ trợ sắp hết hạn sớm nhất (`eolRow`). Lưu `items` `eol`.
- **`arena`** (`lib/sources/arena.ts`, `ARENA_ORGS` trong `config/tech.ts`): `lmarena.ai` trả 403 Cloudflare, nhưng LMArena đăng bảng xếp hạng thành dataset `lmarena-ai/leaderboard-dataset` trên Hugging Face (không gated, cập nhật hằng ngày, các file parquet theo hạng mục). Đọc qua datasets-server: `https://datasets-server.huggingface.co/first-rows?dataset=lmarena-ai%2Fleaderboard-dataset&config=text&split=latest` (JSON, 100 dòng đầu = top 100 hạng chung `overall`: `model_name, organization, rating, rank, vote_count, leaderboard_publish_date`) là bắt buộc; hạng 101–300 lấy thêm từ `/rows?…&offset=100&length=100` và `offset=200`. `/rows` đôi khi trả 502/503. Từ 2026-12-01, thiếu một trang mà đã có snapshot thì nguồn FAIL `leaderboard ranks 101–200 not read; kept the previous snapshot` và giữ nguyên `ai_value`, `ai_value_new`: thiếu hạng 101–300 thì hình mất các model đó và danh sách "chưa chấm" nêu cả model đã có điểm. Chưa có snapshot nào thì ghi phần đã đọc được. Cần lấy sâu vì model mới (bản nhỏ, hoặc flagship còn đang gom phiếu) hay nằm dưới hạng 100: ngày 2026-11-16, Grok 4.7 hạng 158, Claude Haiku 5.5 hạng 160, GPT-6 Sol hạng 163. Nối với `openrouter.ai/api/v1/models` theo tổ chức (bảng đổi tên `ARENA_ORGS`: alibaba → qwen, zai → z-ai, xai → x-ai, thinky → thinkingmachines…) và tên đã chuẩn hoá (`modelKey`: bỏ "(High)", "Preview", ngày; tên có tiền tố tổ chức như "NVIDIA-Nemotron-3-Ultra…" được so thêm sau khi bỏ tiền tố). Mỗi model OpenRouter giữ biến thể có điểm cao nhất; bỏ model miễn phí. Bảng xếp hạng giữ mọi model từng chấm nên sau đó `latestLines` chỉ giữ model mới nhất (theo ngày `created` của OpenRouter) của mỗi dòng (`modelLine`: tên bỏ số phiên bản, giữ cỡ như "27b"; Claude Opus 4.6 và 5.5 cùng dòng "claude opus") và bỏ model OpenRouter đã bán hơn 365 ngày. Ngày 2026-11-16: 140 model khớp giá trong top 300, còn 55. Lưu `items` `ai_value` (`AiValue`: điểm, hạng, giá vào/ra, giá gộp 3:1, mở trọng số, ngày lên OpenRouter) và `items` `ai_value_new` (`AiUnrated`, từ `unratedNew`): model văn bản có phí lên OpenRouter trong 30 ngày qua, của các hãng đã có trên hình, chưa khớp dòng nào của bảng xếp hạng (ví dụ Claude Fable 5.2, Qwen4 Max).
- **`lobsters`** (`lib/sources/lobsters.ts`): `https://lobste.rs/hottest.json`, 20 tin đầu (`title, url, score, comment_count, tags, comments_url`); bài chữ không có `url` thì dùng trang thảo luận. Lưu `items` `lobsters`.
- **`spaceweather`** (`lib/sources/spaceweather.ts`): `services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json` (mảng object `time_tag, kp, observed` = observed/estimated/predicted: 7 ngày qua và 3 ngày tới, mỗi 3 giờ; định dạng mảng-trong-mảng cũ đã đổi sang object) và `noaa-scales.json` (thang G/S/R hôm nay, xác suất mất sóng radio ngày mai). Lưu một dòng `items` `spaceweather`.
- **`pkgtrends`** (`lib/sources/pkgtrends.ts`, `PACKAGES` trong `config/tech.ts`): npm `api.npmjs.org/downloads/range/last-year/<gói>` (365 ngày; gói có scope viết `@scope%2Fname`, bản gọi gộp nhiều gói không nhận gói có scope) và `pypistats.org/api/packages/<gói>/overall?mirrors=false` (khoảng 180 ngày, lấy dòng `without_mirrors`; dịch vụ nhỏ, có lúc trả 502, nên gọi cách nhau 1,5 giây). Cộng ngày thành tuần thứ Hai–Chủ nhật UTC, chỉ giữ tuần trọn (`weeklyTotals`). 14 gói: react, next, vue, svelte, @angular/core, openai, @anthropic-ai/sdk, ai, langchain (npm); torch, transformers, openai, anthropic, langchain (PyPI). Lưu `pkg:<registry>:<gói>`.
- **`epoch`** (`lib/sources/epoch.ts`): `https://epoch.ai/data/notable_ai_models.csv` (khoảng 2,2 MB, không cần key; trường có xuống dòng trong ngoặc kép, `parseCsv` xử lý được). Cột dùng: `Model, Organization, Publication date, Domain, Training compute (FLOP)`; tổ chức và lĩnh vực lấy phần đầu trước dấu phẩy. Ngày 2026-11-10 có 543 model có ước tính. Model "tiên phong" = nằm trong top 10 về tính toán trong số mọi model ra mắt đến ngày đó (`frontier`); tốc độ tăng = hồi quy log10(FLOP) theo thời gian của các model tiên phong từ 2018 (`growthPerYear`, ra 4,8×/năm). Lưu một dòng `items` `ai_compute` (12 lần huấn luyện lớn nhất và tốc độ tăng).
- **`sec13f`** (`lib/sources/sec13f.ts`, `FUNDS_13F` trong `config/funds.ts`): quỹ quản lý trên 100 triệu USD phải nộp báo cáo 13F-HR trong 45 ngày sau mỗi quý, liệt kê vị thế mua cổ phiếu niêm yết ở Mỹ và quyền chọn niêm yết vào ngày cuối quý. Hiện chỉ có Renaissance Technologies (CIK 1037389). `https://data.sec.gov/submissions/CIK<10 số>.json` cho danh sách hồ sơ (`filings.recent`: `form, accessionNumber, filingDate, reportDate`); `latestReports` lấy hai quý mới nhất của bản `13F-HR` gốc (bản sửa `13F-HR/A` không đọc). Mỗi hồ sơ: `https://www.sec.gov/Archives/edgar/data/<cik>/<accession bỏ gạch>/index.json` → file XML không phải `primary_doc.xml` (`infoTableName`, của Renaissance là `renaissance13Fq32026_holding.xml`, khoảng 1,8 MB) → `parseInfoTable` (regex, nhận tiền tố namespace): `nameOfIssuer, titleOfClass, cusip, value` (USD; hồ sơ nộp trước 2023-01-03 tính bằng nghìn USD), `sshPrnamt, sshPrnamtType` (dòng `PRN` là trái phiếu, chỉ cộng vào tổng), `putCall`; cộng dồn theo CUSIP và loại quyền chọn. `data.sec.gov` nhận mọi client, còn `www.sec.gov/Archives` trả 403 "Undeclared Automated Tool" nếu User-Agent không ghi người liên hệ, nên nguồn cần `SEC_USER_AGENT` (ví dụ `WhatHappend ten@email.com`) và bị bỏ qua khi thiếu. `diffHoldings` so hai quý: mới, mua thêm, bán bớt, bán hết, giữ nguyên; giá trị mua/bán = số cổ phiếu thay đổi × giá cuối quý (giá trị ÷ số cổ phiếu; mã bán hết dùng giá quý trước). Chỉ các dòng có thể hiện (25 mua, 25 bán lớn nhất, 10 mã nắm giữ lớn nhất) mới lấy thêm: mã giao dịch qua `POST https://api.openfigi.com/v3/mapping` (không cần key, tối đa 10 CUSIP mỗi lần, 25 lần mỗi phút; CUSIP bắt đầu bằng chữ của công ty đăng ký ngoài Mỹ như Medtronic, Seagate thường không có, khi đó chỉ hiện tên), giá gần nhất qua `yahoo-finance2` `quote`. Chia tách cổ phiếu giữa hai quý làm số cổ phiếu tăng gấp N lần (NVIDIA 10:1 tháng 6/2024), nên dòng nào có giá cuối quý đổi theo tỷ lệ gần một mức chia tách (2–50 lần, chênh dưới 3%, `splitLike`) thì hỏi `yf.chart(…, { events: "split" })`: có chia tách giữa hai quý thì nhân số cổ phiếu quý trước (`withSplit`), có chia tách sau cuối quý thì điều chỉnh % giá từ cuối quý. OpenFIGI và Yahoo lỗi thì chỉ ghi log, dòng vẫn hiện tên công ty. Lưu mỗi quỹ một dòng `items` `fund13f` (`Fund13F`: kỳ, ngày nộp, link hồ sơ, tổng danh mục, số mã, số mã theo loại thay đổi, tổng mua/bán, 15 dòng mua, 15 dòng bán, 10 mã lớn nhất). Ngày 2026-11-16 (quý 3/2026, nộp 12/11): 3.151 mã, 73,4 tỷ USD, 591 mã mới, 580 mã bán hết, mua 21,7 tỷ, bán 20,6 tỷ; 38/40 dòng hiện ra có mã.
- **FRED** thêm `IHLIDXUSTPSOFTDEVE` (tin tuyển phát triển phần mềm, Indeed, 1/2/2020 = 100), `IHLIDXUS` (mọi ngành, để so) và `IPG3344S` (sản xuất bán dẫn và linh kiện điện tử, tile hiện so cùng kỳ).

## 9. Nguồn đã loại

| Nguồn | Lý do | Thay bằng |
|---|---|---|
| Frankfurter | v1 chỉ có dữ liệu ECB (không có VND); Yahoo đã có tỷ giá | Yahoo `USDVND=X`, Vietcombank |
| Thông báo OFAC trên Federal Register | Tiêu đề nào cũng là "Notice of OFAC Sanctions Action"; toàn văn bị chặn bot (thử 2026-11-11) | Trang Recent Actions của OFAC (`uspolicy`) |
| World Bank WDI (số năm) | Rất chậm khi chưa có cache (11–72 giây); IMF đã đủ lạm phát và tăng trưởng, có cả dự báo. Bộ GEM (`source=15`) thì nhanh và vẫn dùng cho GDP quý của Việt Nam (§2.9) | IMF DataMapper |
| Reddit | `www.reddit.com` bị chặn ở tầng DNS; `api.reddit.com` 403; `old.reddit.com` bắt đăng nhập; cần OAuth | Wikipedia + Hacker News |
| GDELT DOC 2.0 / GEO 2.0 | DOC luôn trả 429 *"one every 5 seconds"*; GEO trả 404 | GDELT events export |
| OpenAQ v3 | Bắt buộc key (401) | Open-Meteo Air Quality |
| SJC trực tiếp | Cloudflare challenge 403 | vang.today, PNJ |
| TCBS | Cloudflare challenge 403 | SSI |
| AP RSS | 403 | Các feed khác (Google News chỉ dùng cá nhân, chưa tích hợp) |
| FRED JSON API | Cần key | FRED CSV công khai |
| API lịch FRED, BLS ICS | API của FRED cần key; BLS trả 403 | ForexFactory + trang HTML lịch của FRED (`releases`) + `config/fomc.ts` |
| Genk (RSS) | Chủ yếu tin máy móc và giải trí, feed không có ảnh (thử 2026-11-09) | VnExpress Khoa học công nghệ |

## 10. Nhật ký kiểm chứng (2026-10-31)

Kết quả `npm run fetch -- <id>` lần đầu:

| Nguồn | Số dòng |
|---|---|
| `yahoo` | 3419 |
| `fred` | 12190 |
| `imf` | 396 |
| `bis` | 3058 |
| `gpr` | 2180 |
| `gscpi` | 141 |
| `rss` | 406 |
| `usgs` | 173 |
| `vnindex` | 295 |
| `sjc` | 8 |
| `vcb` | 10 |
| `gdacs` | 13 |
| `eonet` | 38 |
| `gdelt` | 24 |
| `wikipedia` | 30 |
| `hackernews` | 15 |
| `calendar` | 0 (thứ Bảy, lịch tuần đã qua) |
| `launches` | 8 |
| `polymarket` | 12 |
| `kalshi` | 11 |
| `co2` | 665 |
| `gistemp` | 441 |
| `airquality` | 10 |
| `who` | 8 |

`translate` và `brief` lúc đó báo `skip` vì chưa cấu hình AI. Sau khi thêm key Gemini (cùng ngày), cả hai đã chạy `ok`: `translate` xử lý 220 mục trong 41 giây; `brief` dùng `gemini-3.8-flash`, mất 2–3 phút. Chi tiết ở [LLDD 05 §6](05-ai-pipeline.md).

Lần chạy đầu của các nguồn công nghệ (2026-11-09): `cloudstatus` 8 (một dòng mỗi dịch vụ), `openrouter` 27, `huggingface` 31 (20 bài, 11 model), `kev` 30. Lượt lịch sử `yahoo` sau khi thêm 20 cổ phiếu và `^SOX`: 6726 điểm.
