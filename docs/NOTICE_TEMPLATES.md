# CSV Music Club Store — Trilingual Notice Templates (`ms` / `en` / `zh`)

Paste these templates into the **`Text`** tab of the Google Sheet (`key`, `zh`, `en`, `ms`). Whenever you update `policy` or `privacy_notice`, bump `policy_version` in the **`Config`** tab and click **Publish Shop Changes** so new orders record the updated consent version (`docs/specs/handoff-v4.md` §§5.5, 5.9, Q10).

> **Important Compliance Note (§5.9):**
> - You **MUST** state the **`~120-day` true maximum retention** of personal data in backups (90 days after order closure + up to 28 daily backup copies).
> - You **MUST NOT** claim that accounting ledgers contain no personal data — bank references, timestamps, and staff self-reported names in accounting records can identify individuals.

---

## 1. `policy` (Refund & Order Policy)

### `ms` (Bahasa Melayu)
```text
Dasar Pesanan & Bayaran Balik CSV Music Club Store:
1. Tempahan menahan stok selama 48 jam (24 jam selepas resit ditolak). Jika tiada resit atau bayaran direkodkan sebelum tamat tempoh, pesanan akan tamat tempoh secara automatik.
2. Semua bayaran disahkan berdasarkan penyata bank bendahari, bukan tangkapan skrin semata-mata.
3. Pembatalan oleh pembeli hanya dibenarkan semasa status Menunggu Bayaran. Jika bayaran telah dihantar, sila mohon pembatalan melalui pautan pesanan anda untuk semakan bendahari.
4. Lebihan bayaran atau pembatalan yang layak akan dipulangkan secara pindahan bank manual selepas disahkan oleh bendahari.
5. Pengambilan barang memerlukan kod pengambilan 6 digit anda (atau wakil dengan kod tersebut) pada slot masa yang dipilih. Pesanan yang telah dibayar tetapi tidak diambil kekal diperuntukkan sehingga diselesaikan oleh jawatankuasa.
```

### `en` (English)
```text
CSV Music Club Store Order & Refund Policy:
1. Orders hold stock for 48 hours (24 hours after a rejected receipt). Unpaid orders without a submitted receipt or recorded payment expire automatically at the deadline.
2. All payments are verified against the club treasurer's bank statement, not by screenshot alone.
3. Buyer self-cancellation is available only while awaiting payment. Once a receipt or payment is recorded, use "Request Cancellation" on your order page for treasurer review.
4. Eligible refunds (cancellations with retained funds or verified overpayments) are processed via manual bank transfer after treasurer verification.
5. Pickup requires your 6-digit pickup code (or a proxy presenting your code) at your booked slot. Paid orders not collected remain allocated until resolved by the committee.
```

### `zh` (中文)
```text
敦大心语轩音乐坊周边商店订购与退款政策：
1. 下单后库存保留 48 小时（收据被退回后保留 24 小时）。逾期未上传收据或未记录汇款的订单将自动过期。
2. 所有款项均以财政银行账单对账为准，不单独凭截图确认。
3. 买家仅可在“等待付款”状态下自行取消订单；若已上传收据或已入账，请在订单页面提交“申请取消”，由财政审核处理。
4. 符合条件的退款（已付款后取消或超额付款）经财政核实后，将通过人工银行转账退回。
5. 取货时须出示 6 位取货码（代领人亦须出示该取货码）。已付款但未按时领取的订单将继续保留库存，直至理事会联系处理。
```

---

## 2. `privacy_notice` (Privacy Notice)

### `ms` (Bahasa Melayu)
```text
Notis Privasi CSV Music Club Store:
1. Data yang dikumpul: Kami hanya mengumpul nama, nombor WhatsApp Malaysia, alamat e-mel, pilihan slot pengambilan, dan resit pembayaran yang anda muat naik untuk memproses pesanan anda.
2. Akses pautan pesanan: Pautan pesanan anda kekal aktif sehingga 30 hari selepas pesanan ditutup (boleh dilanjutkan maksimum 7 hari oleh jawatankuasa, dan tidak melebihi tempoh pemadaman 90 hari).
3. Pemadaman & penanaman tanpa nama (90 hari): 90 hari selepas pesanan ditutup (selepas pengambilan atau tamat tempoh/pembatalan yang telah diselesaikan sepenuhnya), fail resit anda akan dipadamkan dan nama, nombor WhatsApp, e-mel, serta nota peribadi akan dipadam/dianonimkan.
4. Tempoh simpanan maksimum sebenar dalam sandaran (~120 hari): Salinan sandaran harian disimpan selama maksimum 28 salinan. Oleh itu, tempoh simpanan maksimum sebenar data peribadi dalam fail sandaran ialah kira-kira 90 + 28 = ~120 hari selepas pesanan ditutup.
5. Rekod perakaunan: Rekod perakaunan (butiran item, jumlah, transaksi bank, peruntukan, log stok, rujukan bank, cap masa, dan nama kakitangan yang dilaporkan sendiri) disimpan untuk audit kelab. Rekod ini boleh mengenal pasti individu.
```

### `en` (English)
```text
CSV Music Club Store Privacy Notice:
1. Data collected: We collect only your name, Malaysian WhatsApp number, email address, pickup slot choice, and any payment receipt you upload, solely to fulfil and verify your order.
2. Order link access: Your private order link remains accessible for 30 days after order closure (staff may extend access by up to 7 days, never beyond the 90-day anonymisation date).
3. 90-day deletion & anonymisation: 90 days after an order is closed (collected, or cancelled/expired with all money settled), uploaded receipt files are deleted and your name, WhatsApp number, email, and personal notes are anonymised.
4. True maximum retention in backups (~120 days): Daily Sheet backups are kept for at most 28 copies. As a result, the true maximum retention of personal data in backup copies is approximately 90 + 28 = ~120 days after order closure.
5. Accounting records: Accounting ledgers (order lines, amounts, bank transactions, allocations, stock ledger, bank references, timestamps, and staff self-reported names) are retained for club auditing. Because bank references and timestamps can identify individuals, we do not claim ledgers contain no personal data.
```

### `zh` (中文)
```text
敦大心语轩音乐坊周边商店隐私声明：
1. 收集的资料：我们仅收集您的姓名、马来西亚 WhatsApp 号码、电子邮箱、取货时段及您上传的付款收据，仅用于处理与核实您的订单。
2. 订单链接有效期：订单结案（closed_at）后 30 天内链接仍可访问（理事会最多可延长 7 天，但绝不会超过 90 天匿名化期限）。
3. 结案后 90 天删除与匿名化：订单结案（已取货，或已取消/过期且款项已结清）满 90 天后，系统将删除您的收据文件，并对您的姓名、WhatsApp 号码、电子邮箱及个人备注进行匿名化处理。
4. 备份中的实际最长保留期（约 120 天）：系统每日备份表格并最多保留最近 28 份副本，因此个人资料在备份中的实际最长保留期约为 90 + 28 = 约 120 天。
5. 会计账簿保留说明：订单明细、金额、银行交易、分摊记录、库存账簿、银行参考号、时间戳及工作人员自报姓名将保留作社团审计用途；此类账簿记录仍可能识别个人身份。
```
