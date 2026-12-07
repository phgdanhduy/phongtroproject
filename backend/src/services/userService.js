const userRepository = require('../repositories/userRepository');
const profileRepository = require('../repositories/profileRepository');
const roomRepository = require('../repositories/roomRepository');
const { deleteCache } = require('../config/redis');
const metrics = require('../utils/metrics');
const { AppError } = require('../utils/errors');

const MAX_QR_IMAGE_LENGTH = 2_000_000;
const DATA_IMAGE_REGEX = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/;

function sanitizePaymentInput(payload = {}) {
  const rawBin = payload.bankBin !== undefined && payload.bankBin !== null ? String(payload.bankBin).trim() : '';
  const rawAccount = payload.bankAccount !== undefined && payload.bankAccount !== null ? String(payload.bankAccount).replace(/\s+/g, '').trim() : '';
  const rawAccountName = payload.bankAccountName !== undefined && payload.bankAccountName !== null ? String(payload.bankAccountName).trim() : '';
  const rawQr = payload.qrImageUrl !== undefined && payload.qrImageUrl !== null ? String(payload.qrImageUrl).trim() : '';

  if ((rawBin && !rawAccount) || (!rawBin && rawAccount)) {
    throw new AppError(
      'Vui lòng nhập đầy đủ Ngân hàng và Số tài khoản để tạo mã VietQR động (hoặc bỏ trống cả hai).',
      400,
      'INVALID_BANK_INFO'
    );
  }

  if (rawBin && !/^\d{4,10}$/.test(rawBin)) {
    throw new AppError('Mã ngân hàng (BIN) không hợp lệ.', 400, 'INVALID_BANK_BIN');
  }

  if (rawAccount && !/^[A-Za-z0-9]{4,50}$/.test(rawAccount)) {
    throw new AppError('Số tài khoản ngân hàng phải gồm 4-50 ký tự chữ/số.', 400, 'INVALID_BANK_ACCOUNT');
  }

  if (rawAccountName.length > 255) {
    throw new AppError('Tên chủ tài khoản không được vượt quá 255 ký tự.', 400, 'INVALID_BANK_ACCOUNT_NAME');
  }

  if (rawQr) {
    if (rawQr.length > MAX_QR_IMAGE_LENGTH) {
      throw new AppError('Ảnh QR quá lớn (tối đa ~1.5MB sau khi nén). Vui lòng chọn ảnh nhẹ hơn.', 400, 'QR_IMAGE_TOO_LARGE');
    }
    let validUrl = DATA_IMAGE_REGEX.test(rawQr);
    if (!validUrl) {
      try {
        validUrl = new URL(rawQr).protocol === 'https:';
      } catch {
        validUrl = false;
      }
    }
    if (!validUrl) {
      throw new AppError('Ảnh QR chỉ hỗ trợ định dạng PNG, JPG, WebP hoặc liên kết HTTPS hợp lệ.', 400, 'INVALID_QR_IMAGE');
    }
  }

  return {
    bankBin: rawBin || null,
    bankAccount: rawAccount || null,
    bankAccountName: rawAccountName || null,
    qrImageUrl: rawQr || null
  };
}

async function invalidateUserRoomBalanceCache(userId) {
  try {
    const membership = await roomRepository.findMemberAnyRoom(userId);
    if (membership?.roomId) {
      await deleteCache(`room:${membership.roomId}:balances`);
      metrics.recordCacheInvalidation();
    }
  } catch {
    // Non-critical cache invalidation; ignore if DB/Redis unavailable
  }
}

async function getMe(userId) {
  const row = await userRepository.getUserWithProfileAndRoom(userId);

  if (!row) {
    throw new AppError(
      'Không tìm thấy thông tin người dùng',
      404,
      'USER_NOT_FOUND'
    );
  }

  return {
    id: row.id,
    email: row.email,
    fullName: row.fullName,
    studentId: row.studentId,
    payment: {
      bankBin: row.bankBin || null,
      bankAccount: row.bankAccount || null,
      bankAccountName: row.bankAccountName || null,
      qrImageUrl: row.qrImageUrl || null
    },
    profile: {
      faculty: row.faculty,
      cohort: row.cohort,
      campus: row.campus,
      locationDetail: row.locationDetail,
      dormBuilding: row.dormBuilding || null,
      district: row.district || null,
      distanceKm: row.distanceKm !== null && row.distanceKm !== undefined ? Number(row.distanceKm) : null,
      phone: row.phone || null,
      zalo: row.zalo || null,
      budget: row.budget,
      habits: {
        sleepSchedule: row.sleepSchedule,
        cleanliness: row.cleanliness,
        noiseLevel: row.noiseLevel,
        smoking: row.smoking,
        hasPet: row.hasPet
      },
      bio: row.bio
    },
    roomId: row.roomId || null
  };
}

async function updatePaymentQr(userId, paymentData) {
  const sanitized = sanitizePaymentInput(paymentData);
  const updated = await userRepository.updatePaymentInfo(userId, sanitized);
  if (!updated) {
    throw new AppError('Không tìm thấy thông tin người dùng', 404, 'USER_NOT_FOUND');
  }
  await invalidateUserRoomBalanceCache(userId);
  return updated;
}

async function updateProfile(userId, profileData) {
  const {
    faculty,
    cohort,
    campus,
    locationDetail,
    dormBuilding,
    district,
    distanceKm,
    phone,
    zalo,
    budget,
    habits = {},
    bio,
    payment
  } = profileData;

  const {
    sleepSchedule = 'NIGHT_OWL',
    cleanliness = 4,
    noiseLevel = 'QUIET',
    smoking = false,
    hasPet = false
  } = habits;

  const parsedDistanceKm =
    distanceKm !== undefined && distanceKm !== null && String(distanceKm).trim() !== ''
      ? Number(distanceKm)
      : null;

  if (parsedDistanceKm !== null && (!Number.isFinite(parsedDistanceKm) || parsedDistanceKm < 0 || parsedDistanceKm > 100)) {
    throw new AppError('Khoảng cách tới trường (km) phải nằm trong khoảng 0 đến 100 km.', 400, 'INVALID_DISTANCE_KM');
  }

  const normalizedDorm = campus === 'NOI_THANH' ? null : (dormBuilding !== undefined ? (String(dormBuilding || '').trim() || null) : undefined);
  const normalizedDistrict = campus === 'HOA_LAC' ? null : (district !== undefined ? (String(district || '').trim() || null) : undefined);
  const normalizedDistance = campus === 'HOA_LAC' ? null : (distanceKm !== undefined ? parsedDistanceKm : undefined);

  let computedLocation = locationDetail !== undefined ? (String(locationDetail || '').trim() || null) : undefined;
  if (!computedLocation) {
    if (campus === 'HOA_LAC' && normalizedDorm) {
      computedLocation = `Tòa ${normalizedDorm} KTX Hòa Lạc`;
    } else if (campus === 'NOI_THANH' && normalizedDistrict) {
      computedLocation = normalizedDistance != null
        ? `Khu vực ${normalizedDistrict} (${normalizedDistance} km)`
        : `Khu vực ${normalizedDistrict}`;
    }
  }

  const updated = await profileRepository.upsert(userId, {
    faculty,
    cohort,
    campus,
    locationDetail: computedLocation ?? null,
    dormBuilding: normalizedDorm ?? null,
    district: normalizedDistrict ?? null,
    distanceKm: normalizedDistance ?? null,
    phone: phone !== undefined ? (String(phone || '').trim() || null) : null,
    zalo: zalo !== undefined ? (String(zalo || '').trim() || null) : null,
    budget,
    sleepSchedule,
    cleanliness,
    noiseLevel,
    smoking,
    hasPet,
    bio
  });

  const hasPaymentFields =
    payment !== undefined ||
    profileData.bankBin !== undefined ||
    profileData.bankAccount !== undefined ||
    profileData.bankAccountName !== undefined ||
    profileData.qrImageUrl !== undefined;

  let updatedPayment = null;
  if (hasPaymentFields) {
    updatedPayment = await updatePaymentQr(userId, payment || profileData);
  }

  return {
    updatedAt: updated.updatedAt,
    ...(updatedPayment ? { payment: updatedPayment } : {})
  };
}

module.exports = {
  getMe,
  updateProfile,
  updatePaymentQr
};
