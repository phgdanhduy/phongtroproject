-- Schema initialization for VNU Living & Expense Hub (PostgreSQL)

CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    email VARCHAR(255) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL,
    full_name VARCHAR(255) NOT NULL,
    student_id VARCHAR(50) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS profiles (
    id SERIAL PRIMARY KEY,
    user_id INTEGER UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    faculty VARCHAR(255),
    cohort VARCHAR(50),
    campus VARCHAR(50) NOT NULL DEFAULT 'HOA_LAC', -- 'HOA_LAC' or 'NOI_THANH'
    location_detail VARCHAR(255),
    dorm_building VARCHAR(100),
    district VARCHAR(100),
    phone VARCHAR(50),
    zalo VARCHAR(100),
    budget INTEGER DEFAULT 1500000,
    sleep_schedule VARCHAR(50) DEFAULT 'NIGHT_OWL', -- 'EARLY' or 'NIGHT_OWL'
    cleanliness INTEGER DEFAULT 4, -- 1 to 5
    noise_level VARCHAR(50) DEFAULT 'QUIET', -- 'QUIET' or 'NORMAL'
    smoking BOOLEAN DEFAULT FALSE,
    has_pet BOOLEAN DEFAULT FALSE,
    bio TEXT,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS rooms (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    campus VARCHAR(50) NOT NULL DEFAULT 'HOA_LAC',
    address_or_block VARCHAR(255),
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS room_members (
    id SERIAL PRIMARY KEY,
    room_id INTEGER REFERENCES rooms(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    role VARCHAR(50) NOT NULL DEFAULT 'MEMBER', -- 'ADMIN' or 'MEMBER'
    joined_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(room_id, user_id)
);

CREATE TABLE IF NOT EXISTS expenses (
    id SERIAL PRIMARY KEY,
    room_id INTEGER REFERENCES rooms(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    amount NUMERIC(12, 2) NOT NULL,
    category VARCHAR(50) NOT NULL DEFAULT 'LIVING', -- 'RENT', 'ELECTRICITY', 'WATER', 'INTERNET', 'LIVING'
    payer_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS expense_splits (
    id SERIAL PRIMARY KEY,
    expense_id INTEGER REFERENCES expenses(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    split_amount NUMERIC(12, 2) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS roommate_requests (
    id SERIAL PRIMARY KEY,
    sender_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    receiver_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    room_id INTEGER REFERENCES rooms(id) ON DELETE CASCADE,
    status VARCHAR(50) NOT NULL DEFAULT 'PENDING', -- 'PENDING', 'ACCEPTED', 'REJECTED'
    message TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS notifications (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type VARCHAR(50) NOT NULL,
    title VARCHAR(255) NOT NULL,
    message TEXT NOT NULL,
    link VARCHAR(255),
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS settlement_requests (
    id SERIAL PRIMARY KEY,
    room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    from_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    to_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    amount NUMERIC(12, 2) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'PENDING', -- 'PENDING', 'CONFIRMED', 'REJECTED'
    note TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    responded_at TIMESTAMP WITH TIME ZONE
);

-- Migration support for Phase 2 columns
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS phone VARCHAR(50);
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS zalo VARCHAR(100);
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS dorm_building VARCHAR(100);
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS district VARCHAR(100);
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS distance_km NUMERIC(5, 2);

-- Backfill distance_km for existing seeded inner-city profiles when missing
UPDATE profiles SET distance_km = 1.5 WHERE campus = 'NOI_THANH' AND district = 'Cầu Giấy' AND distance_km IS NULL;
UPDATE profiles SET distance_km = 3.0 WHERE campus = 'NOI_THANH' AND district = 'Nam Từ Liêm' AND distance_km IS NULL;

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS bank_bin VARCHAR(20),
    ADD COLUMN IF NOT EXISTS bank_account VARCHAR(50),
    ADD COLUMN IF NOT EXISTS bank_account_name VARCHAR(255),
    ADD COLUMN IF NOT EXISTS qr_image_url TEXT;

ALTER TABLE expenses
    ADD COLUMN IF NOT EXISTS split_type VARCHAR(30) NOT NULL DEFAULT 'EQUAL',
    ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE expense_splits
    ADD COLUMN IF NOT EXISTS metadata JSONB;

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_profiles_campus ON profiles(campus);
CREATE INDEX IF NOT EXISTS idx_room_members_room ON room_members(room_id);
CREATE INDEX IF NOT EXISTS idx_room_members_user ON room_members(user_id);
CREATE INDEX IF NOT EXISTS idx_expenses_room ON expenses(room_id);
CREATE INDEX IF NOT EXISTS idx_roommate_requests_receiver ON roommate_requests(receiver_id);
CREATE INDEX IF NOT EXISTS idx_roommate_requests_sender ON roommate_requests(sender_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON notifications(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_settlement_requests_room ON settlement_requests(room_id, created_at DESC);
