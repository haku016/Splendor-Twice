# Encore — Kế hoạch triển khai (bản ngắn)

> Dành cho người làm: dùng superpowers:executing-plans hoặc subagent-driven-development. Mỗi bước có cổng test; test bước trước chưa qua thì không sang bước sau. Kế hoạch chi tiết từng task (test cụ thể, chữ ký hàm) sẽ viết ở đầu mỗi bước, dựa trên file này.

**Mục tiêu:** Game online kiểu Splendor cho 2-4 người, chơi chủ yếu trên điện thoại và trình duyệt máy tính Windows, giao diện tiếng Việt.

**Kiến trúc:** Engine TypeScript thuần, dùng chung cho cả hai bên. Giao diện Vite chạy trên GitHub Pages. Server là Cloudflare Worker, mỗi phòng là một Durable Object (SQLite) giữ ván chuẩn.

**Công nghệ:** TypeScript, npm workspaces, Vitest, Vite + Preact, Cloudflare Workers + Durable Objects (wrangler, @cloudflare/vitest-pool-workers), valibot (kiểm tra schema tin nhắn), fflate (giải nén zip ở trình duyệt), Playwright, GitHub Actions.

**Spec:** yêu cầu của người dùng (chat ngày 2026-12-25) + skill `splendor-rules` + skill `splendor-online-deploy`. Khi mâu thuẫn: splendor-rules > splendor-online-deploy.

## Quyết định chung

- **Tên game:** "Encore" (tạm đặt, có thể đổi). Không dùng tên bài hát, logo hay tên thành viên của nhóm nhạc thật.
- **Bộ thẻ:** dùng `TEMPLATES` của splendor-rules (bộ riêng của dự án). File `Splendor_Cards_A5_V1.1.pdf` là danh sách thẻ của bản thương mại, nên chỉ dùng để đối chiếu số lượng: 40/30/20 thẻ, 8/6/4 thẻ mỗi màu theo cấp, 10 quý tộc (5 loại "4+4", 5 loại "3+3+3"). Cả hai nguồn khớp nhau về các con số này. File PDF không đưa vào repo.
- **Theme mặc định:** hình SVG tự vẽ về sân khấu nhạc pop: đèn sân khấu, micro, lightstick chung chung, sân khấu, vé, confetti. Lấy cảm hứng từ không khí của nhóm (tông mơ (apricot) + hồng neon, vui tươi), không vẽ người giống thành viên thật. Quý tộc là 10 "đêm diễn" (khung cảnh sân khấu), không phải chân dung.
- **Ký hiệu màu (không phân biệt chỉ bằng màu):** trắng ○, lam ◆, lục ▲, đỏ ♥, đen ■, vàng ★.
- **Tiếng Việt** cho mọi chữ trên giao diện, gom vào `i18n/vi.ts`. README và comment viết bằng tiếng Anh.

## Cấu trúc thư mục

```
Splendor-Twice/
├─ package.json             npm workspaces; scripts: typecheck, test, build, e2e
├─ package-lock.json
├─ tsconfig.base.json
├─ .gitignore               node_modules, dist, .wrangler, theme-private/, *.theme.zip, *.pdf
├─ README.md                tiếng Anh, có đoạn Disclaimer chép nguyên văn
├─ CREDITS.md               bảng: File | Author | Source | License | Changes
├─ scripts/check-credits.mjs  CI báo lỗi nếu ảnh trong repo không có dòng trong CREDITS.md
├─ packages/
│  ├─ engine/               luật thuần, không UI/mạng/thời gian/Math.random
│  │  ├─ src/  types.ts  cards.ts  rng.ts  setup.ts  score.ts
│  │  │        apply.ts  legal.ts  endturn.ts  view.ts  index.ts
│  │  └─ test/ cards  setup  tokens  reserve-buy  nobles  endgame  view  invariants
│  └─ protocol/             schema tin nhắn client<->server, PROTOCOL_VERSION
├─ apps/
│  ├─ web/
│  │  ├─ index.html  vite.config.ts (base '/Splendor-Twice/')
│  │  └─ src/
│  │     ├─ main.tsx  router.ts (hash route #/room/ABCDEF)
│  │     ├─ i18n/vi.ts
│  │     ├─ ui/       Board, OpponentBar, NobleRow, CardRow, CardSheet,
│  │     │            TokenBank, MyDock, DiscardDialog, NobleChooser, EndScreen
│  │     ├─ local/    chơi chung một máy (bước 3)
│  │     ├─ net/      ws client, reconnect, session (localStorage), lobby
│  │     ├─ theme/    default/*.svg, zip-import, idb store, resize, focal crop
│  │     └─ styles/
│  └─ server/
│     ├─ wrangler.jsonc
│     ├─ src/  index.ts (Worker: Origin, route)  room.ts (Durable Object)
│     │        auth.ts (token, băm PIN)  storage.ts (schemaVersion, migration)
│     └─ test/
├─ e2e/                     playwright.config.ts, tests/*.spec.ts
└─ .github/workflows/  ci.yml (PR)  deploy.yml (push main)
```

## Các bước và cổng test

### Bước 2 — Bộ thẻ và engine
- `cards.ts`: sinh 90 thẻ và 10 quý tộc từ `TEMPLATES`, id cố định (`t1-white-0`, `n-44-0`...).
- `applyAction` / `legalActions` / `playerView` đúng như mục 6 của splendor-rules; trả về state mới hoặc lỗi có mã.
- Viết test trước theo toàn bộ danh sách ở mục 9 của splendor-rules, cộng thêm test bất biến: 500 ván ngẫu nhiên có seed, bot chọn nước từ `legalActions`.
- **Cổng:** `npm test -w packages/engine` xanh, `npm run typecheck` sạch.

### Bước 3 — Giao diện điện thoại, chơi chung một máy
- Thiết kế cho màn dọc 360-430px trước, theo bố cục ở mục 3 của skill deploy. Lấy token theo kiểu chạm để chọn rồi bấm Xác nhận. Bảng thẻ mở từ dưới lên. Nút bị tắt phải nêu lý do (lấy từ `legalActions`).
- Chế độ "chuyển máy": giữa các lượt có màn che để không lộ thẻ giữ úp của người khác.
- Làm bảng token thiết kế (màu, font, bố cục) và tự soát lại trước khi code.
- **Cổng:** test component cho phần chọn token, bảng thẻ, trả token, chọn quý tộc. Chụp màn hình ở 360x640 và 390x844 để soát lỗi tràn và nút bị che. → **Dừng lại cho bạn chơi thử.**

### Bước 4 — Theme ảnh
- Bộ SVG mặc định. Nút "Nhập bộ ảnh": đọc zip bằng fflate, chỉ nhận webp/png/jpg, tên file theo quy định: tối đa 26 ảnh, mỗi ảnh tối đa 5MB, cả bộ tối đa 40MB. Thu nhỏ bằng canvas về cạnh dài tối đa 600px rồi lưu IndexedDB. Có nút xóa. Ảnh nào thiếu thì dùng hình mặc định của ảnh đó.
- Chỉnh vị trí khi nhập: kéo điểm lấy nét bằng thanh trượt X/Y, lưu cùng ảnh (dùng `object-position`), để không cắt mất mặt.
- Thẻ: ảnh làm nền, điểm và bonus ở trên, giá ở dưới, viền theo màu bonus. Chữ có lớp nền mờ để luôn đọc rõ ở 360px.
- **Cổng:** test cho các trường hợp nhập, reload, xóa, zip thiếu ảnh, zip lỗi, file sai loại, file quá lớn.

### Bước 5 — Server phòng chơi
- Worker kiểm tra `Origin`, rồi chuyển tới Durable Object `getByName(roomCode)`. Mã phòng 6 ký tự, bỏ O/0/I/1.
- Mỗi hành động: kiểm tra lượt, phase và `expectedVersion` → engine → ghi state + version + actionId trong một transaction → rồi mới gửi đi. Khi khởi động thì đọc lại từ storage. Có `schemaVersion` và migration. Alarm xóa phòng sau 30 ngày không hoạt động.
- Token phiên 128 bit, chỉ lưu bản băm, gửi trong tin WebSocket đầu tiên. PIN 6 số, băm bằng PBKDF2 có salt (xem docs giới hạn số vòng lặp trên Workers), khóa tạm sau 5 lần sai. Vào lại đúng PIN thì cấp token mới và ngắt kết nối cũ.
- Client: kết nối lại với thời gian chờ tăng dần và độ lệch ngẫu nhiên (tối đa 10s), kết nối lại ngay khi có `online`/`visibilitychange`, gửi lại hành động chưa xác nhận với cùng actionId. Tab cũ báo "đã mở ở nơi khác" và không tự kết nối lại.
- **Cổng:** test bằng vitest-pool-workers: góc nhìn riêng, gửi trùng/sai lượt/sai version, vào lại ở phase discard/chooseNoble, khởi động lại object, PIN sai bị khóa.

### Bước 6 — Playwright
- Mỗi người chơi là một browser context. Chơi trọn ván với 2 và 4 người, reload ở 4 tình huống, đóng rồi mở lại, xóa localStorage rồi vào bằng PIN, mất mạng ngay sau khi gửi hành động, hai tab cùng ghế, màn 360x640 và 390x844.
- **Cổng:** `npm run e2e` xanh trên wrangler dev + vite preview.

### Bước 7 — GitHub Actions
- `ci.yml` (PR): `npm ci` → typecheck → test → check-credits → build.
- `deploy.yml` (push main): như trên → `wrangler deploy` (server) → build với `VITE_SERVER_URL` → deploy Pages.
- Secret `CLOUDFLARE_API_TOKEN` và `CLOUDFLARE_ACCOUNT_ID` do bạn tự nhập trên GitHub. Tôi không hỏi giá trị, không ghi vào code hay log.
- Hỏi bạn trước lần push hoặc deploy đầu tiên. Cuối bước: kiểm tra reload link phòng trên bản Pages thật không bị 404.

## Điểm cần soát kỹ (dễ hỏng mà spec không nói rõ)
1. Hai người bấm gần như cùng lúc: chỉ một hành động được nhận, người còn lại nhận state mới. → test ở bước 5.
2. Trình duyệt trong Zalo/Messenger chặn localStorage hoặc IndexedDB: game vẫn chạy, vào lại bằng PIN, theme quay về mặc định. → test với storage bị lỗi ở bước 4-5.
3. Tên có emoji, khoảng trắng hai đầu hoặc chỉ khác hoa/thường: chuẩn hóa NFC + trim, so khớp không phân biệt hoa thường để chặn tên trùng. → test ở bước 5.
4. Deploy giữa ván với client cũ: dựa vào PROTOCOL_VERSION, client cũ được yêu cầu tải lại trang, không bị lỗi im lặng. → test ở bước 5.
5. Ảnh zip rất lớn hoặc "zip bomb": kiểm tra kích thước khai báo trước khi giải nén. → test ở bước 4.
