# BÁO CÁO KIỂM THỬ KIẾN TRÚC – PHASE 2
**VNU Living & Expense Hub**  
Hệ thống hỗ trợ đời sống và quản lý chi phí phòng trọ sinh viên ĐHQGHN

**Môn học:** Kiến trúc phần mềm · **Giảng viên:** Võ Đình Hiếu  
**Ngày thực nghiệm:** 01/12/2026 · **Phiên bản:** main, commit `127df76`

## Tóm tắt kết quả
Báo cáo đánh giá bản tích hợp Phase 2 thông qua kiểm thử chức năng trên Windows, kiểm thử API và kiến trúc tự động, cùng benchmark đối chứng Redis ON/OFF trên Kaggle CPU. Mục tiêu là đánh giá tính đúng đắn của nghiệp vụ và lợi ích của các quyết định kiến trúc, không chỉ xác nhận website khởi chạy.

| Chỉ tiêu nổi bật | Kết quả |
| --- | --- |
| Kiểm thử tự động kiến trúc | 10/10 PASS, không FAIL/BLOCKED |
| Benchmark tải chính | 135 lượt, 125.285 request |
| HTTP 200 hợp lệ / HTTP 429 chủ đích | 125.250 / 35 |
| Lỗi server, lỗi kết nối | 0 trong các lượt đo |
| Redis: mức tăng goodput | 16,75–101,15% trên 10 cấu hình |
| Redis: trường hợp 1.000 hóa đơn, 25 worker | +74,92% goodput; giảm P95 17,93% |
| Rút gọn công nợ (dữ liệu tổng hợp) | 4 → 1 giao dịch, giảm 75% |

## 1. Phạm vi và phương pháp
Đối tượng kiểm thử là mã nguồn đã merge của cả ba thành viên, gồm Frontend React/Vite, Backend Express, PostgreSQL và Redis. Bản GitHub được cố định bằng commit đầy đủ `127df76b9bd66f648bd400635372039ae6bde956` [1–3].

Ba lớp đánh giá: (i) kiểm thử giao diện và API thật, (ii) kiểm thử tự động Rate Limiting, Optimistic Locking, Cache-Aside, rút gọn công nợ và VietQR URL, (iii) benchmark hiệu năng có đối chứng cùng phiên Kaggle. Kết quả thủ công do người kiểm thử xác nhận được phân biệt với số liệu lưu trong các tệp JSON/CSV. Không cộng các nhóm test trùng lặp thành một tỷ lệ nghiệm thu toàn hệ thống.

Kết luận chính: Phase 2 đã đạt các kịch bản tự động đặt ra; Redis cải thiện goodput ở mọi cấu hình khảo sát, nhưng P95/P99 tăng tại tải cao. Vẫn còn lỗi gửi lại lời mời và một số hạn chế cần xử lý trước khi triển khai thực tế.

---

## 2. Kiến trúc và kiểm thử chức năng
Kiến trúc Backend tổ chức theo Controller → Service → Repository. Frontend gọi REST API; Service điều phối nghiệp vụ, PostgreSQL lưu dữ liệu và Redis lưu công nợ đã tính. Các cải tiến được đối chiếu với PHASE2_PLAN.md [1].

| Mẫu kiến trúc / cơ chế | Vai trò, thuộc tính chất lượng |
| --- | --- |
| Strategy Pattern | EQUAL, CUSTOM, METERED; khả năng sửa đổi |
| Cache-Aside | Cache balances, TTL 300 giây; hiệu năng |
| Optimistic Locking | Kiểm tra version khi sửa hóa đơn; toàn vẹn dữ liệu |
| Pipes & Filters | Middleware xác thực và giới hạn tần suất; bảo mật, sẵn sàng |
| Vòng đời trạng thái kết nối | NONE, PENDING, ACCEPTED, REJECTED; quyền riêng tư |
| Repository Pattern | Tách truy cập dữ liệu khỏi nghiệp vụ; khả năng kiểm thử |

### 2.1. Môi trường local và kết quả thủ công
Windows, Docker Compose với PostgreSQL 15, Redis 7, Backend và Vite ở chế độ `phase2-real`. Seed: 5 tài khoản, 1 phòng, 2 thành viên, 1 hóa đơn 600.000đ. Healthcheck HTTP 200; Redis PONG. Build FE thành công trong 1,44 s; Vite khởi động 366 ms. Các thời gian này không phải benchmark Kaggle.

| Nhóm tiêu chí | Kết quả ghi nhận |
| --- | --- |
| Hạ tầng / Smoke test | 8/8 / 7/7 PASS (nhóm tiêu chí đã dùng trong phiên kiểm thử) |
| Matching API | 3 ứng viên, điểm 70%, 67%, 63%; sắp giảm dần |
| Bộ lọc vị trí | 7/7 PASS theo xác nhận người kiểm thử |
| Quyền riêng tư | 3/3 hồ sơ che SĐT, Zalo null trước kết nối |
| Luồng lời mời | 9/10 theo xác nhận; lỗi gửi lại sau REJECTED |
| EQUAL / CUSTOM / METERED | 3/3 PASS theo xác nhận; công nợ EQUAL khớp API |

### 2.2. Đối chiếu công nợ
| Giai đoạn | Tổng chi phí | A nhận / B trả |
| --- | --- | --- |
| Seed | 600.000đ | 300.000đ (kỳ vọng) |
| EQUAL + Internet | 1.150.000đ | 575.000đ (JSON quan sát) |
| CUSTOM + 200.000đ cho B | 1.350.000đ | 775.000đ (kỳ vọng; người dùng xác nhận PASS) |
| METERED + 450.000đ | 1.800.000đ | 1.000.000đ (xác nhận từ log tự động baseline) |

METERED: (220 − 120) × 4.500 = 450.000đ, chia đều hai người trong trường hợp đồng hồ tổng. API balances trả `settlementTransactions` và VietQR URL. Không kiểm thử chuyển tiền thật.

---

## 3. Kiểm thử tự động kiến trúc
Nguồn: `results.json`, `results.csv`, chạy 01/12/2026, commit 127df76 [2]. Tổng 10 PASS, 0 FAIL, 0 BLOCKED.

| Test | Kết quả quan sát |
| --- | --- |
| RL01-login | 10 HTTP 200, 2 HTTP 429 |
| RL02-matching | 40 HTTP 200, 5 HTTP 429 |
| DEBT01-synthetic | 4 → 1 giao dịch, C trả A 150.000đ |
| QR01-url | URL chứa người nhận và số tiền kỳ vọng |
| CACHE01-hit | POSTGRES_DB → REDIS_CACHE, tổng 1.800.000đ |
| CACHE02-create | Thêm 20.000đ, tổng 1.820.000đ, miss → hit |
| LOCK01-concurrent | HTTP 200 và 409, version 1 → 2 |
| CACHE03-update | Tổng 1.840.000đ, miss → hit |
| CACHE04-delete | Xóa hóa đơn test, tổng 1.800.000đ, miss → hit |
| CLEANUP01 | 4 hóa đơn trước/sau, tổng không đổi |

### 3.1. Rate Limiting và Optimistic Locking
| API | Ngưỡng/phút | Gửi | 200 | 429 | Mean 200 | Mean 429 |
| --- | --- | --- | --- | --- | --- | --- |
| Login | 10 | 12 | 10 | 2 | 83,00 ms | 2,32 ms |
| Matching | 40 | 45 | 40 | 5 | 6,26 ms | 2,61 ms |

7/7 request vượt ngưỡng được chặn; Retry-After = 60 s. Đây là thử nghiệm ngưỡng, không chứng minh chống được mọi hình thức tấn công. Hai cập nhật cùng version nhận lần lượt HTTP 200 (19,09 ms) và HTTP 409 (34,29 ms); version tăng đúng một đơn vị, giá trị cuối 40.000đ khớp request thắng, không phát hiện Lost Update trong trường hợp này.

### 3.2. Cache-Aside và Min-Cash-Flow
Bốn kịch bản cache (đọc, thêm, sửa, xóa) đều trả nguồn PostgreSQL ở lần đọc đầu và Redis ở lần tiếp theo. Tổng chi phí thay đổi 1.800.000 → 1.820.000 → 1.840.000 → 1.800.000đ; sai lệch so với kỳ vọng bằng 0đ. Cache cũ được vô hiệu hóa mà không cần chờ TTL hết hạn.

Với ba thành viên tổng hợp có công nợ ròng A +150.000đ, B 0đ, C −150.000đ, thuật toán trả một giao dịch C → A 150.000đ thay cho bốn giao dịch theo từng hóa đơn. Giảm 75% trong bộ dữ liệu này; không phải mức giảm trung bình của mọi phòng. VietQR chỉ xác minh URL, không gọi dịch vụ thanh toán.

---

## 4. Thiết kế benchmark Kaggle CPU
Nguồn: ZIP `vnu_phase2_results_20261201T064448Z.zip`, metadata và các CSV [3].

| Thông số | Cấu hình thực tế |
| --- | --- |
| CPU / RAM | Intel Xeon 2,20 GHz; 4 CPU logic (quota 4); RAM 31,35 GiB, giới hạn 30 GiB |
| Runtime | Node.js 22.23.4; npm 10.8.2; Python 3.13.18 |
| Database / Cache | PostgreSQL 16.15 / Redis 7.0.15 |
| Backend | NODE_ENV=test; cùng commit 127df76 |
| Load generator | Python requests, một session giữ kết nối cho mỗi worker |
| Tải chính | 1.000 request/lượt; 5 lượt/cấu hình; warm-up 100 request |
| Đồng thời | 1, 10, 25, 50, 100 worker |
| Dữ liệu balances | 1 và 1.000 hóa đơn tổng hợp; cùng phòng |

Đối chứng: GET /api/rooms/1/balances cùng mã nghiệp vụ và dữ liệu; Redis OFF bỏ qua kết nối cache, Redis ON warm-up trước khi đo. PostgreSQL, Redis, Node và bộ tạo tải cùng chia sẻ CPU; không có độ trễ mạng ngoài. Backend vẫn kiểm tra quyền thành viên qua PostgreSQL trước khi đọc Redis. Các kết quả là trung vị thống kê của 5 lượt, không phải percentile gộp toàn bộ request.

**Chỉ số:** Goodput = request hợp lệ / thời gian đo; RPS = mọi request / thời gian đo. P50/P95/P99 là các phân vị latency của request hợp lệ. Mức tăng goodput = (ON − OFF)/OFF × 100%; mức giảm P95 = (OFF − ON)/OFF × 100%.

### 4.1. Kiểm tra tính đầy đủ của số liệu
| Kịch bản | Request | HTTP 200 hợp lệ | HTTP 429 | 5xx |
| --- | --- | --- | --- | --- |
| Healthcheck | 25.000 | 25.000 | 0 | 0 |
| Balances OFF | 50.000 | 50.000 | 0 | 0 |
| Balances ON | 50.000 | 50.000 | 0 | 0 |
| Login (đợt ngắn) | 60 | 50 | 10 | 0 |
| Matching (đợt ngắn) | 225 | 200 | 25 | 0 |
| Tổng | 125.285 | 125.250 | 35 | 0 |

135 lượt; không có lỗi transport, HTTP bất thường hoặc HTTP 200 không hợp lệ. 35 HTTP 429 là chủ đích. 80 phép đo miss/hit riêng không nằm trong tổng trên; warm-up không được tính. `package-lock.json` Backend được đồng bộ bằng npm install tại Kaggle vì lock gốc thiếu Redis; hai chế độ dùng cùng lock đã cập nhật. Không so sánh trực tiếp phần trăm với Phase 1 do khác môi trường.

---

## 5. Hiệu năng Redis: throughput
Toàn bộ 10 cấu hình đối chứng đủ 5 lượt mỗi chế độ, 100% request balances hợp lệ. Goodput tăng ở cả 10 cấu hình. Bảng lấy từ `redis_comparison.csv` [3].

| Hóa đơn | Worker | OFF (RPS) | ON (RPS) | Tăng |
| --- | --- | --- | --- | --- |
| 1 | 1 | 202,55 | 323,40 | +59,66% |
| 1 | 10 | 566,37 | 799,68 | +41,19% |
| 1 | 25 | 581,21 | 803,02 | +38,16% |
| 1 | 50 | 554,11 | 754,29 | +36,13% |
| 1 | 100 | 625,68 | 730,50 | +16,75% |
| 1.000 | 1 | 144,79 | 291,24 | +101,15% |
| 1.000 | 10 | 412,88 | 751,64 | +82,05% |
| 1.000 | 25 | 442,45 | 773,94 | +74,92% |
| 1.000 | 50 | 459,96 | 756,22 | +64,41% |
| 1.000 | 100 | 447,03 | 706,99 | +58,15% |

*Hình 1. Goodput theo số worker, 1.000 hóa đơn (biểu đồ gốc từ Kaggle). Tệp: `goodput_1000.png` trong ZIP kết quả.*

Mức tăng với 1 hóa đơn là 16,75–59,66%; với 1.000 hóa đơn là 58,15–101,15%. Tại 1 worker và 1.000 hóa đơn, goodput tăng 144,79 → 291,24 RPS (2,01 lần). Tại 25 worker, tăng 442,45 → 773,94 RPS (+74,92%). Lợi ích cao hơn ở dữ liệu lớn tại cả 5 mức tải, phù hợp với kỳ vọng giảm công việc tính toán và truy vấn lại công nợ. Đây là kết quả trong môi trường đo, không phải cam kết năng lực production.

---

## 6. Độ trễ và Cache Hit/Miss
Bảng dưới đây trình bày độ trễ đuôi với 1.000 hóa đơn (ms). Mức giảm âm nghĩa là độ trễ tăng khi bật Redis [3].

| Worker | P95 OFF | P95 ON | Giảm P95 | P99 OFF | P99 ON |
| --- | --- | --- | --- | --- | --- |
| 1 | 8,16 | 3,95 | +51,56% | 9,67 | 4,89 |
| 10 | 33,65 | 21,84 | +35,10% | 40,77 | 28,62 |
| 25 | 79,89 | 65,57 | +17,93% | 96,12 | 92,50 |
| 50 | 138,55 | 148,17 | −6,95% | 163,46 | 202,59 |
| 100 | 266,28 | 313,38 | −17,69% | 383,99 | 462,66 |

*Hình 2. P95 theo số worker, 1.000 hóa đơn (biểu đồ gốc từ Kaggle). Tệp: `p95_ms_1000.png` trong ZIP kết quả.*

Redis giảm P95 với 1–25 worker, nhưng tăng P95 ở 50–100 worker; với 1 hóa đơn P95 tăng từ 25 worker. P99 cũng tăng ở các mức tải tương ứng. Có thể liên quan đến tranh chấp CPU, thời gian chờ và kiểm tra quyền truy cập; chưa có profiling để kết luận nguyên nhân.

### 6.1. Đo riêng cold miss và next hit
| Hóa đơn | Miss (median) | Hit (median) | Giảm |
| --- | --- | --- | --- |
| 1 | 7,57 ms | 3,83 ms | 49,45% |
| 1.000 | 9,11 ms | 3,60 ms | 60,52% |

20 cặp mỗi quy mô; 80/80 phép đo hợp lệ. Tỷ lệ hit của tải chính: ON 50.000/50.000, OFF 0/50.000. Tất cả 100.000 response balances có tổng chi phí đúng: 600.000đ (1 hóa đơn) hoặc 20.580.000đ (1.000 hóa đơn). Hit 100% là đặc tính workload đọc lặp đã warm-up, không đại diện tỷ lệ cache hit production.

---

## 7. Hiệu năng API và tài nguyên
### 7.1. Healthcheck
| Worker | Goodput (RPS) | P50 (ms) | P95 (ms) | P99 (ms) |
| --- | --- | --- | --- | --- |
| 1 | 865,32 | 1,11 | 1,28 | 1,47 |
| 10 | 1.003,11 | 8,36 | 21,16 | 29,75 |
| 25 | 998,32 | 19,61 | 56,77 | 77,75 |
| 50 | 940,11 | 39,56 | 115,02 | 169,18 |
| 100 | 856,50 | 81,54 | 248,28 | 347,34 |

*Hình 3. Goodput Healthcheck theo số worker (biểu đồ gốc). Tệp: `health_goodput.png` trong ZIP kết quả.*

Goodput cao nhất tại 10 worker (1.003,11 RPS). 100 worker đạt 856,50 RPS và P95 248,28 ms. Đây là dấu hiệu bão hòa trong môi trường đo đồng tài nguyên, không phải giới hạn tuyệt đối của Backend.

### 7.2. Login và Matching (đợt tải ngắn)
| API | Worker | 200 / 429 | Goodput | P50 / P95 (ms) |
| --- | --- | --- | --- | --- |
| Login | 10 | 50 / 10 | 9,32 | 1.028,37 / 1.067,60 |
| Matching | 25 | 200 / 25 | 265,26 | 77,13 / 114,63 |

5 lượt/API, giữ nguyên Rate Limiting. Goodput tính trong đợt ngắn, không phải tốc độ duy trì dài hạn. Login có chi phí xác minh mật khẩu; chưa profiling để tách riêng chi phí bcrypt.

### 7.3. CPU và bộ nhớ tiến trình Node (1.000 hóa đơn)
| Worker | CPU OFF (%) | CPU ON (%) | RSS OFF (MiB) | RSS ON (MiB) |
| --- | --- | --- | --- | --- |
| 1 | 45,18 | 63,33 | 120,74 | 118,62 |
| 10 | 90,43 | 114,25 | 125,88 | 128,39 |
| 25 | 89,55 | 107,70 | 125,20 | 139,24 |
| 50 | 85,94 | 102,92 | 126,12 | 144,40 |
| 100 | 85,42 | 99,39 | 126,51 | 145,01 |

CPU 100% tương ứng một lõi; RSS là đỉnh lấy mẫu mỗi 100 ms. Không bao gồm tài nguyên PostgreSQL/Redis; chưa đủ cơ sở khẳng định tiết kiệm CPU/RAM toàn hệ thống.

---

## 8. Hạn chế, kết luận và hướng phát triển
| Hạn chế / phát hiện | Hướng xử lý |
| --- | --- |
| BUG-01: không mời lại từ Matching sau REJECTED, nhưng mời email từ trang Phòng được | Đồng bộ quy tắc FE/BE; cho phép gửi lại có kiểm soát nếu nhóm thống nhất |
| Kế hoạch gọi Weighted Cosine Similarity nhưng code là trung bình có trọng số | Đổi tên thuật toán hoặc triển khai cosine chuẩn; kiểm chứng công thức |
| Lọc bán kính trích số km từ mô tả; giữ hồ sơ không có số km | Dùng tọa độ và khoảng cách thực |
| METERED đồng hồ tổng dùng totalAmount nếu có, có thể không khớp chỉ số | Xác thực lại tổng tiền phía server |
| Rút gọn nợ bỏ qua số dư có độ lớn ≤ 1đ | Kiểm tra làm tròn và bảo toàn tổng ở biên |
| Rate Limiting lưu Map trong RAM, tin header x-forwarded-for | Thiết lập trusted proxy và bộ đếm phân tán |
| npm audit báo 1 High trên FE local; favicon 404 | Xác minh advisory; sửa ở nhánh riêng và chạy regression |
| Benchmark đọc một phòng, CPU chia sẻ; P95/P99 tăng ở tải cao | Profiling, workload nhiều phòng/đọc-ghi hỗn hợp, môi trường production |

Các phát hiện về công thức, bán kính, METERED, làm tròn, rate limiter và điều kiện nút gửi lời mời được đối chiếu mã nguồn [1]. Không coi chúng là test FAIL tự động nếu chưa có test tương ứng. Cần đánh giá riêng các fallback thông tin liên hệ trong Backend khi hồ sơ thiếu dữ liệu. Không chứng minh giao dịch ngân hàng thực tế, bảo mật toàn diện, hoặc năng lực tải production.

### 8.1. Kết luận và số liệu đề xuất khi bảo vệ
Ở cấu hình đại diện 1.000 hóa đơn, 25 worker, Redis tăng goodput 442,45 → 773,94 RPS (+74,92%), giảm P50 54,47 → 26,13 ms (52,03%) và P95 79,89 → 65,57 ms (17,93%). Đây là trường hợp tiêu biểu được chọn vì vừa cải thiện throughput vừa giảm latency; phải trình bày cả ngoại lệ ở tải cao. 10/10 test kiến trúc PASS, Min-Cash-Flow giảm 75% trong ví dụ tổng hợp, Optimistic Locking ngăn ghi đè trong kịch bản hai cập nhật.

Kết quả hỗ trợ nhận định rằng Phase 2 cải thiện hiệu năng, tính nhất quán và kiểm soát truy cập trong phạm vi đo. Strategy/Repository hỗ trợ khả năng sửa đổi và kiểm thử về mặt thiết kế; chưa có phép đo định lượng maintainability. Kế hoạch thực nghiệm hoàn tất nhưng ứng dụng chưa được nghiệm thu production.

### Nguồn và cách tái lập
[1] `phongtroproject-main.zip`: PHASE2_PLAN.md, API_CONTRACT.md; backend/src/services/{matchingAlgorithm,roommateService,expenseService}.js, strategies/splitStrategy.js, utils/debtSimplifier.js, middlewares/rateLimiter.js; FE src/phase2/MatchingPage.tsx. Repository: https://github.com/phgdanhduy/phongtroproject/tree/127df76b9bd66f648bd400635372039ae6bde956.

[2] `results.json`, `results.csv` và `phase2-architecture-test.mjs`; log/ảnh kiểm thử local trong cuộc trao đổi ngày 01/12/2026. [3] ZIP kết quả Kaggle, `metadata.json`, `requests.csv`, `runs.csv`, `summary.csv`, `redis_comparison.csv`, `cold_hit_summary.csv` và các biểu đồ; notebook `VNU_Phase2_Kaggle_CPU.ipynb` (cell 2b đổi npm ci thành npm install). Giữ các tệp gốc để truy xuất và tái lập số liệu.


**Tệp tái lập trong repository:** [Hướng dẫn và dữ liệu kiểm thử Phase 2](../load_tests/phase2/README.md). Dữ liệu từng request được giữ trong ZIP gốc bên ngoài repository.
