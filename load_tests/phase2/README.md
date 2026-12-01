# Phase 2 – Kiểm thử kiến trúc và benchmark Kaggle CPU

- Phiên bản được kiểm thử: [`127df76b9bd66f648bd400635372039ae6bde956`](https://github.com/phgdanhduy/phongtroproject/tree/127df76b9bd66f648bd400635372039ae6bde956).
- Ngày thực nghiệm: 01/12/2026.
- Báo cáo tổng hợp: [PHASE2_TEST_REPORT.md](../../docs/PHASE2_TEST_REPORT.md).

## Tái lập benchmark trên Kaggle
1. Import `VNU_Phase2_Kaggle_CPU.ipynb` vào Kaggle Notebook (Python, Accelerator None, Internet On).
2. Dùng session mới. `PROFILE = "full"` để chạy cấu hình báo cáo; `quick` chỉ kiểm tra quy trình.
3. Chạy tuần tự phần 1–3, xác nhận PRECHECK PASS; chạy tiếp phần 4–8. Nếu lỗi, dừng và đọc log. Không Run All nhiều lần trong một session vì port cố định có thể bị chiếm.
4. Tải ZIP kết quả trong `/kaggle/working` trước khi dừng session.

Notebook chia sẻ lấy đúng commit GitHub, đã bỏ ZIP source nhúng và xóa cell outputs; cell 2b dùng `npm install` như lần chạy thực tế vì lock file backend thiếu Redis. Không sửa mã nguồn nghiệp vụ. Hai chế độ ON/OFF dùng cùng dependencies; metadata lưu hash lock file sau cài, phiên bản runtime. Không đảm bảo số đo hoặc dependency resolution trùng tuyệt đối trong phiên Kaggle khác.

Thiết kế: 1 và 1.000 hóa đơn, 1/10/25/50/100 worker, 1.000 request/lượt tải chính, 5 lần lặp, 100 warm-up. Login/Matching giữ Rate Limiting và đo burst riêng. Redis ON/OFF so sánh cùng commit/dữ liệu/CPU. Tất cả tiến trình cùng chia sẻ CPU; đây không phải đo production.

## Tái lập kiểm thử kiến trúc local
Script có chốt kiểm tra commit `127df76` và chỉ gọi localhost:5000. Dùng một bản clone riêng checkout đúng commit nêu trên (không dùng HEAD của nhánh tài liệu mới), khởi động backend, PostgreSQL và Redis theo Docker Compose, seed dữ liệu thử nghiệm. Hai tài khoản seed Student 1 và 2 phải cùng phòng 1. Chạy từ thư mục gốc clone kiểm thử, chỉ dùng DB thử nghiệm. Đóng các tab ứng dụng, restart backend để reset Rate Limiting, xác minh `/api/health` trả HTTP 200. Sau đó chạy `node <đường-dẫn-tuyệt-đối-đến-script>/phase2-architecture-test.mjs` (Node >=18). Script tạo và xóa một hóa đơn tạm; không chạy lại ngay nếu cleanup lỗi. Báo cáo JSON/CSV được lưu ở thư mục `phase2-test-results` bên ngoài clone.

## Minh chứng gốc và dữ liệu tổng hợp
- `results/architecture_results.json`, `architecture_results.csv`: kết quả 10 test tự động local, 10 PASS.
- `results/metadata.json`: cấu hình Kaggle thực tế; `runs.csv`, `summary.csv`, `redis_comparison.csv`, `cold_hit_summary.csv`, `cold_hit_1.csv`, `cold_hit_1000.csv`: số liệu thực nghiệm gốc.
- `results/charts/`: biểu đồ PNG do Notebook sinh ra.
- File ZIP gốc `vnu_phase2_results_20261201T064448Z.zip` (bao gồm `requests.csv` từng request) được giữ riêng; không đưa lên repo để tránh dữ liệu thô dài. Có thể xin người thực hiện bản gốc để đối chiếu.

Kết quả: 135 lượt, 125.285 request tải chính, 125.250 HTTP 200 hợp lệ, 35 HTTP 429 chủ đích, 0 HTTP 5xx. Redis tăng goodput 16,75–101,15%; P95/P99 có thể tăng ở tải cao. Xem báo cáo để biết giới hạn và lỗi chức năng còn lại.
