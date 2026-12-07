function removeVietnameseTones(str) {
    return String(str || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D')
        .replace(/\s+/g, ' ')
        .trim();
}

function buildTransferNote(debtor, creditor, expenseItems = [], fallbackRoomName = 'Phong tro') {
    const items = Array.isArray(expenseItems) ? expenseItems : [];
    const uniqueTitles = (list) => {
        const seen = new Set();
        const out = [];
        for (const it of list) {
            const t = String(it?.title || '').trim();
            if (t && !seen.has(t)) {
                seen.add(t);
                out.push(t);
            }
        }
        return out;
    };

    let titles = uniqueTitles(
        items.filter(
            (it) =>
                Number(it.payerId) === Number(creditor.userId) &&
                Number(it.debtorId) === Number(debtor.userId)
        )
    );
    if (titles.length === 0) {
        titles = uniqueTitles(items.filter((it) => Number(it.debtorId) === Number(debtor.userId)));
    }
    if (titles.length === 0) {
        titles = uniqueTitles(items);
    }

    const detail = titles.length > 0 ? titles.join(', ') : fallbackRoomName;
    const prefix = `${removeVietnameseTones(debtor.fullName || 'Thanh vien')} tra tien phong (`;
    const cleanDetail = removeVietnameseTones(detail);
    const maxLen = 65;
    const maxDetailLen = Math.max(8, maxLen - prefix.length - 1);
    const trimmedDetail =
        cleanDetail.length > maxDetailLen
            ? `${cleanDetail.slice(0, maxDetailLen - 3).trim()}...`
            : cleanDetail;

    return `${prefix}${trimmedDetail})`;
}

/**
 * Sinh URL VietQR động chuẩn Napas 247
 */
function generateVietQRUrl({ bankBin, bankAccount, accountName, amount, description }) {
    if (!bankBin || !bankAccount) {
        return null; // Thành viên chưa cập nhật thông tin ngân hàng
    }

    const cleanAmount = Math.round(Number(amount));
    const cleanInfo = encodeURIComponent(
        removeVietnameseTones(description || 'Thanh toan tien phong VNU Living').slice(0, 65)
    );
    const cleanName = encodeURIComponent(accountName || '');

    return `https://img.vietqr.io/image/${bankBin}-${bankAccount}-compact2.png?amount=${cleanAmount}&addInfo=${cleanInfo}&accountName=${cleanName}`;
}

/**
 * Thuật toán Min-Cash-Flow rút gọn công nợ chéo xuống tối đa (N - 1) giao dịch
 * @param {Array<{userId, fullName, netBalance, bankBin, bankAccount}>} memberBalances
 */
function simplifyDebtsWithVietQR(memberBalances, roomName = 'Phong tro', expenseItems = []) {
    const debtors = [];   // Người đang nợ (netBalance < 0)
    const creditors = []; // Người được nhận tiền (netBalance > 0)

    for (const m of memberBalances) {
        const net = Math.round(Number(m.netBalance));
        if (net < -1) {
            debtors.push({ ...m, amount: Math.abs(net) });
        } else if (net > 1) {
            creditors.push({ ...m, amount: net });
        }
    }

    const transactions = [];

    while (debtors.length > 0 && creditors.length > 0) {
        // Sắp xếp giảm dần để khớp các khoản lớn nhất trước (Greedy Min-Cash-Flow)
        debtors.sort((a, b) => b.amount - a.amount);
        creditors.sort((a, b) => b.amount - a.amount);

        const debtor = debtors[0];
        const creditor = creditors[0];

        const settleAmount = Math.min(debtor.amount, creditor.amount);
        const transferNote = buildTransferNote(debtor, creditor, expenseItems, roomName);

        transactions.push({
            fromUser: {
                userId: debtor.userId,
                fullName: debtor.fullName
            },
            toUser: {
                userId: creditor.userId,
                fullName: creditor.fullName,
                bankBin: creditor.bankBin || null,
                bankAccount: creditor.bankAccount || null,
                bankAccountName: creditor.bankAccountName || null,
                qrImageUrl: creditor.qrImageUrl || null
            },
            amount: settleAmount,
            description: transferNote,
            vietQrUrl: generateVietQRUrl({
                bankBin: creditor.bankBin,
                bankAccount: creditor.bankAccount,
                accountName: creditor.bankAccountName || creditor.fullName,
                amount: settleAmount,
                description: transferNote
            }),
            customQrUrl: creditor.qrImageUrl || null
        });

        debtor.amount -= settleAmount;
        creditor.amount -= settleAmount;

        if (debtor.amount <= 1) debtors.shift();
        if (creditor.amount <= 1) creditors.shift();
    }

    return transactions;
}

module.exports = {
    generateVietQRUrl,
    simplifyDebtsWithVietQR
};
