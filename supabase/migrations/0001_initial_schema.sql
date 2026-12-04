-- ============================================================================
-- Dompetku - Initial Supabase PostgreSQL Schema
-- Target: Full-Online Personal Multi-Wallet & Monthly Cashflow Tracker
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. ENUM TYPES
-- ----------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'wallet_type') THEN
        CREATE TYPE public.wallet_type AS ENUM (
            'cash',
            'bank',
            'ewallet',
            'savings',
            'other'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'category_type') THEN
        CREATE TYPE public.category_type AS ENUM (
            'income',
            'expense'
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'transaction_type') THEN
        CREATE TYPE public.transaction_type AS ENUM (
            'income',
            'expense',
            'transfer'
        );
    END IF;
END
$$;

-- ----------------------------------------------------------------------------
-- 2. TABLES
-- ----------------------------------------------------------------------------

-- 2.1 User Profiles (1:1 with auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
    id          UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email       TEXT,
    full_name   TEXT,
    avatar_url  TEXT,
    currency    CHAR(3) NOT NULL DEFAULT 'IDR' CHECK (currency ~ '^[A-Z]{3}$'),
    timezone    TEXT NOT NULL DEFAULT 'Asia/Jakarta',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.profiles IS 'Profil pengguna Dompetku yang terhubung 1:1 dengan auth.users.';

-- 2.2 Wallets (Multi-Dompet: Tunai, Bank, E-Wallet, Tabungan, Lainnya)
CREATE TABLE IF NOT EXISTS public.wallets (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    name            TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 60),
    type            public.wallet_type NOT NULL DEFAULT 'cash',
    initial_balance NUMERIC(15, 2) NOT NULL DEFAULT 0,
    current_balance NUMERIC(15, 2) NOT NULL DEFAULT 0,
    color_hex       TEXT NOT NULL DEFAULT '#0F766E' CHECK (color_hex ~ '^#[0-9A-Fa-f]{6}$'),
    icon_name       TEXT NOT NULL DEFAULT 'account_balance_wallet',
    sort_order      INT NOT NULL DEFAULT 0,
    is_archived     BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.wallets IS 'Sumber dana milik pengguna. Kolom current_balance dikelola otomatis oleh trigger database.';

-- 2.3 Categories (Kategori Pemasukan & Pengeluaran per User)
CREATE TABLE IF NOT EXISTS public.categories (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    name        TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 50),
    type        public.category_type NOT NULL,
    icon_name   TEXT NOT NULL DEFAULT 'category',
    color_hex   TEXT NOT NULL DEFAULT '#475569' CHECK (color_hex ~ '^#[0-9A-Fa-f]{6}$'),
    sort_order  INT NOT NULL DEFAULT 0,
    is_default  BOOLEAN NOT NULL DEFAULT FALSE,
    is_archived BOOLEAN NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.categories IS 'Kategori pemasukan dan pengeluaran milik pengguna (di-seed otomatis saat signup).';

-- 2.4 Transactions (Pemasukan, Pengeluaran, & Transfer Antar Dompet)
CREATE TABLE IF NOT EXISTS public.transactions (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id               UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    wallet_id             UUID NOT NULL REFERENCES public.wallets(id) ON DELETE NO ACTION DEFERRABLE INITIALLY DEFERRED,
    destination_wallet_id UUID REFERENCES public.wallets(id) ON DELETE NO ACTION DEFERRABLE INITIALLY DEFERRED,
    category_id           UUID REFERENCES public.categories(id) ON DELETE NO ACTION DEFERRABLE INITIALLY DEFERRED,
    type                  public.transaction_type NOT NULL,
    amount                NUMERIC(15, 2) NOT NULL CHECK (amount > 0),
    transaction_date      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    note                  TEXT CHECK (note IS NULL OR char_length(note) <= 500),
    created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- Transfer wajib memiliki dompet tujuan yang berbeda dan tanpa kategori.
    -- Income & Expense wajib memiliki kategori dan tanpa dompet tujuan.
    CONSTRAINT chk_transactions_shape CHECK (
        (
            type = 'transfer'
            AND destination_wallet_id IS NOT NULL
            AND destination_wallet_id <> wallet_id
            AND category_id IS NULL
        )
        OR
        (
            type IN ('income', 'expense')
            AND destination_wallet_id IS NULL
            AND category_id IS NOT NULL
        )
    )
);

COMMENT ON TABLE public.transactions IS 'Catatan transaksi pemasukan, pengeluaran, dan transfer antar dompet.';

-- ----------------------------------------------------------------------------
-- 3. INDEXES
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_wallets_user_active
    ON public.wallets (user_id, is_archived, sort_order, created_at);

CREATE INDEX IF NOT EXISTS idx_categories_user_type
    ON public.categories (user_id, type, is_archived, sort_order);

CREATE UNIQUE INDEX IF NOT EXISTS uq_categories_active_name
    ON public.categories (user_id, type, lower(trim(name)))
    WHERE is_archived = FALSE;

CREATE INDEX IF NOT EXISTS idx_transactions_user_date
    ON public.transactions (user_id, transaction_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_transactions_user_type_date
    ON public.transactions (user_id, type, transaction_date DESC);

CREATE INDEX IF NOT EXISTS idx_transactions_wallet_id
    ON public.transactions (wallet_id);

CREATE INDEX IF NOT EXISTS idx_transactions_dest_wallet_id
    ON public.transactions (destination_wallet_id)
    WHERE destination_wallet_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_transactions_category_id
    ON public.transactions (category_id)
    WHERE category_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 4. TRIGGERS & INTEGRITY FUNCTIONS
-- ----------------------------------------------------------------------------

-- 4.1 Auto-update updated_at timestamp
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    NEW.updated_at := NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_wallets_updated_at ON public.wallets;
CREATE TRIGGER trg_wallets_updated_at
    BEFORE UPDATE ON public.wallets
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_categories_updated_at ON public.categories;
CREATE TRIGGER trg_categories_updated_at
    BEFORE UPDATE ON public.categories
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_transactions_updated_at ON public.transactions;
CREATE TRIGGER trg_transactions_updated_at
    BEFORE UPDATE ON public.transactions
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();

-- 4.2 Protect wallets.current_balance from direct client tampering
CREATE OR REPLACE FUNCTION public.guard_wallet_balance()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        NEW.current_balance := NEW.initial_balance;
        RETURN NEW;
    END IF;

    IF NEW.user_id <> OLD.user_id THEN
        RAISE EXCEPTION 'Kepemilikan dompet tidak dapat dipindahkan';
    END IF;

    -- Hanya izinkan perubahan langsung pada current_balance jika berasal dari
    -- trigger sinkronisasi transaksi (dompetku.syncing_balance = 'true').
    IF COALESCE(current_setting('dompetku.syncing_balance', TRUE), 'false') <> 'true' THEN
        NEW.current_balance := OLD.current_balance + (NEW.initial_balance - OLD.initial_balance);
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_wallets_guard_balance ON public.wallets;
CREATE TRIGGER trg_wallets_guard_balance
    BEFORE INSERT OR UPDATE ON public.wallets
    FOR EACH ROW
    EXECUTE FUNCTION public.guard_wallet_balance();

-- 4.3 Validate transaction ownership & category type consistency (Anti-IDOR)
CREATE OR REPLACE FUNCTION public.validate_transaction_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_wallet_user_id      UUID;
    v_wallet_archived     BOOLEAN;
    v_dest_user_id        UUID;
    v_dest_archived       BOOLEAN;
    v_category_user_id    UUID;
    v_category_type       public.category_type;
    v_category_archived   BOOLEAN;
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.user_id <> OLD.user_id THEN
        RAISE EXCEPTION 'Kepemilikan transaksi tidak dapat dipindahkan';
    END IF;

    -- Validasi dompet sumber
    SELECT w.user_id, w.is_archived
    INTO v_wallet_user_id, v_wallet_archived
    FROM public.wallets w
    WHERE w.id = NEW.wallet_id;

    IF v_wallet_user_id IS NULL OR v_wallet_user_id <> NEW.user_id THEN
        RAISE EXCEPTION 'Dompet sumber tidak valid atau bukan milik pengguna';
    END IF;

    IF v_wallet_archived AND (TG_OP = 'INSERT' OR NEW.wallet_id <> OLD.wallet_id) THEN
        RAISE EXCEPTION 'Tidak dapat mencatat transaksi ke dompet yang sudah diarsipkan';
    END IF;

    -- Validasi dompet tujuan jika transfer
    IF NEW.destination_wallet_id IS NOT NULL THEN
        SELECT w.user_id, w.is_archived
        INTO v_dest_user_id, v_dest_archived
        FROM public.wallets w
        WHERE w.id = NEW.destination_wallet_id;

        IF v_dest_user_id IS NULL OR v_dest_user_id <> NEW.user_id THEN
            RAISE EXCEPTION 'Dompet tujuan tidak valid atau bukan milik pengguna';
        END IF;

        IF v_dest_archived AND (TG_OP = 'INSERT' OR NEW.destination_wallet_id IS DISTINCT FROM OLD.destination_wallet_id) THEN
            RAISE EXCEPTION 'Tidak dapat mentransfer ke dompet yang sudah diarsipkan';
        END IF;
    END IF;

    -- Validasi kategori jika income / expense
    IF NEW.category_id IS NOT NULL THEN
        SELECT c.user_id, c.type, c.is_archived
        INTO v_category_user_id, v_category_type, v_category_archived
        FROM public.categories c
        WHERE c.id = NEW.category_id;

        IF v_category_user_id IS NULL OR v_category_user_id <> NEW.user_id THEN
            RAISE EXCEPTION 'Kategori tidak valid atau bukan milik pengguna';
        END IF;

        IF v_category_type::TEXT <> NEW.type::TEXT THEN
            RAISE EXCEPTION 'Tipe kategori (%) tidak cocok dengan tipe transaksi (%)', v_category_type, NEW.type;
        END IF;

        IF v_category_archived AND (TG_OP = 'INSERT' OR NEW.category_id IS DISTINCT FROM OLD.category_id) THEN
            RAISE EXCEPTION 'Tidak dapat menggunakan kategori yang sudah diarsipkan';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_transactions_validate ON public.transactions;
CREATE TRIGGER trg_transactions_validate
    BEFORE INSERT OR UPDATE ON public.transactions
    FOR EACH ROW
    EXECUTE FUNCTION public.validate_transaction_integrity();

-- 4.4 Atomic wallet balance synchronization on transaction INSERT/UPDATE/DELETE
CREATE OR REPLACE FUNCTION public.apply_transaction_balance_delta(
    p_row        public.transactions,
    p_multiplier NUMERIC
)
RETURNS VOID
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF p_row.type = 'income' THEN
        UPDATE public.wallets
        SET current_balance = current_balance + (p_row.amount * p_multiplier)
        WHERE id = p_row.wallet_id;
    ELSIF p_row.type = 'expense' THEN
        UPDATE public.wallets
        SET current_balance = current_balance - (p_row.amount * p_multiplier)
        WHERE id = p_row.wallet_id;
    ELSIF p_row.type = 'transfer' THEN
        UPDATE public.wallets
        SET current_balance = current_balance - (p_row.amount * p_multiplier)
        WHERE id = p_row.wallet_id;

        UPDATE public.wallets
        SET current_balance = current_balance + (p_row.amount * p_multiplier)
        WHERE id = p_row.destination_wallet_id;
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_wallet_balance_on_transaction()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        -- Lewati recalculation jika perubahan hanya pada note, category_id, atau tanggal
        IF OLD.type IS NOT DISTINCT FROM NEW.type
           AND OLD.amount = NEW.amount
           AND OLD.wallet_id = NEW.wallet_id
           AND OLD.destination_wallet_id IS NOT DISTINCT FROM NEW.destination_wallet_id THEN
            RETURN NULL;
        END IF;
    END IF;

    PERFORM set_config('dompetku.syncing_balance', 'true', TRUE);

    IF TG_OP = 'INSERT' THEN
        PERFORM public.apply_transaction_balance_delta(NEW, 1);
    ELSIF TG_OP = 'DELETE' THEN
        PERFORM public.apply_transaction_balance_delta(OLD, -1);
    ELSIF TG_OP = 'UPDATE' THEN
        PERFORM public.apply_transaction_balance_delta(OLD, -1);
        PERFORM public.apply_transaction_balance_delta(NEW, 1);
    END IF;

    PERFORM set_config('dompetku.syncing_balance', 'false', TRUE);
    RETURN NULL;
EXCEPTION
    WHEN OTHERS THEN
        PERFORM set_config('dompetku.syncing_balance', 'false', TRUE);
        RAISE;
END;
$$;

DROP TRIGGER IF EXISTS trg_transactions_sync_balance ON public.transactions;
CREATE TRIGGER trg_transactions_sync_balance
    AFTER INSERT OR UPDATE OR DELETE ON public.transactions
    FOR EACH ROW
    EXECUTE FUNCTION public.sync_wallet_balance_on_transaction();

-- 4.5 Auto-provision profile, default wallet, & default Indonesian categories on Google Sign-In
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_full_name  TEXT;
    v_avatar_url TEXT;
BEGIN
    v_full_name := COALESCE(
        NEW.raw_user_meta_data ->> 'full_name',
        NEW.raw_user_meta_data ->> 'name',
        split_part(COALESCE(NEW.email, ''), '@', 1)
    );
    v_avatar_url := COALESCE(
        NEW.raw_user_meta_data ->> 'avatar_url',
        NEW.raw_user_meta_data ->> 'picture'
    );

    INSERT INTO public.profiles (id, email, full_name, avatar_url)
    VALUES (NEW.id, NEW.email, NULLIF(trim(v_full_name), ''), v_avatar_url)
    ON CONFLICT (id) DO NOTHING;

    -- Buat dompet awal 'Tunai' jika user belum memiliki dompet
    IF NOT EXISTS (SELECT 1 FROM public.wallets WHERE user_id = NEW.id) THEN
        INSERT INTO public.wallets (user_id, name, type, initial_balance, color_hex, icon_name, sort_order)
        VALUES (NEW.id, 'Tunai', 'cash', 0, '#0F766E', 'payments', 1);
    END IF;

    -- Seed kategori default jika user belum memiliki kategori
    IF NOT EXISTS (SELECT 1 FROM public.categories WHERE user_id = NEW.id) THEN
        INSERT INTO public.categories (user_id, name, type, icon_name, color_hex, sort_order, is_default)
        VALUES
            -- Kategori Pengeluaran
            (NEW.id, 'Makan & Minum',    'expense', 'restaurant',     '#EA580C', 1, TRUE),
            (NEW.id, 'Transportasi',     'expense', 'directions_car', '#0284C7', 2, TRUE),
            (NEW.id, 'Belanja',          'expense', 'shopping_bag',   '#DB2777', 3, TRUE),
            (NEW.id, 'Tagihan & Utilitas','expense','receipt_long',   '#7C3AED', 4, TRUE),
            (NEW.id, 'Kesehatan',        'expense', 'medical_services','#DC2626',5, TRUE),
            (NEW.id, 'Hiburan',          'expense', 'movie',          '#D97706', 6, TRUE),
            (NEW.id, 'Lainnya',          'expense', 'more_horiz',     '#475569', 7, TRUE),
            -- Kategori Pemasukan
            (NEW.id, 'Gaji',             'income',  'work',           '#059669', 1, TRUE),
            (NEW.id, 'Bonus & THR',      'income',  'card_giftcard',  '#10B981', 2, TRUE),
            (NEW.id, 'Bisnis & Sampingan','income', 'storefront',     '#0D9488', 3, TRUE),
            (NEW.id, 'Investasi',        'income',  'trending_up',    '#2563EB', 4, TRUE),
            (NEW.id, 'Hadiah',           'income',  'redeem',         '#EC4899', 5, TRUE),
            (NEW.id, 'Lainnya',          'income',  'more_horiz',     '#475569', 6, TRUE);
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 5. ROW LEVEL SECURITY (RLS)
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;

-- Profiles Policies
DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own"
    ON public.profiles FOR SELECT
    TO authenticated
    USING (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own"
    ON public.profiles FOR UPDATE
    TO authenticated
    USING (auth.uid() = id)
    WITH CHECK (auth.uid() = id);

-- Wallets Policies
DROP POLICY IF EXISTS "wallets_select_own" ON public.wallets;
CREATE POLICY "wallets_select_own"
    ON public.wallets FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "wallets_insert_own" ON public.wallets;
CREATE POLICY "wallets_insert_own"
    ON public.wallets FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "wallets_update_own" ON public.wallets;
CREATE POLICY "wallets_update_own"
    ON public.wallets FOR UPDATE
    TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "wallets_delete_own" ON public.wallets;
CREATE POLICY "wallets_delete_own"
    ON public.wallets FOR DELETE
    TO authenticated
    USING (auth.uid() = user_id);

-- Categories Policies
DROP POLICY IF EXISTS "categories_select_own" ON public.categories;
CREATE POLICY "categories_select_own"
    ON public.categories FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "categories_insert_own" ON public.categories;
CREATE POLICY "categories_insert_own"
    ON public.categories FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "categories_update_own" ON public.categories;
CREATE POLICY "categories_update_own"
    ON public.categories FOR UPDATE
    TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "categories_delete_own" ON public.categories;
CREATE POLICY "categories_delete_own"
    ON public.categories FOR DELETE
    TO authenticated
    USING (auth.uid() = user_id);

-- Transactions Policies (with Anti-IDOR FK checks)
DROP POLICY IF EXISTS "transactions_select_own" ON public.transactions;
CREATE POLICY "transactions_select_own"
    ON public.transactions FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "transactions_insert_own" ON public.transactions;
CREATE POLICY "transactions_insert_own"
    ON public.transactions FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() = user_id
        AND EXISTS (
            SELECT 1 FROM public.wallets w
            WHERE w.id = wallet_id AND w.user_id = auth.uid()
        )
        AND (
            destination_wallet_id IS NULL
            OR EXISTS (
                SELECT 1 FROM public.wallets dw
                WHERE dw.id = destination_wallet_id AND dw.user_id = auth.uid()
            )
        )
        AND (
            category_id IS NULL
            OR EXISTS (
                SELECT 1 FROM public.categories c
                WHERE c.id = category_id AND c.user_id = auth.uid()
            )
        )
    );

DROP POLICY IF EXISTS "transactions_update_own" ON public.transactions;
CREATE POLICY "transactions_update_own"
    ON public.transactions FOR UPDATE
    TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (
        auth.uid() = user_id
        AND EXISTS (
            SELECT 1 FROM public.wallets w
            WHERE w.id = wallet_id AND w.user_id = auth.uid()
        )
        AND (
            destination_wallet_id IS NULL
            OR EXISTS (
                SELECT 1 FROM public.wallets dw
                WHERE dw.id = destination_wallet_id AND dw.user_id = auth.uid()
            )
        )
        AND (
            category_id IS NULL
            OR EXISTS (
                SELECT 1 FROM public.categories c
                WHERE c.id = category_id AND c.user_id = auth.uid()
            )
        )
    );

DROP POLICY IF EXISTS "transactions_delete_own" ON public.transactions;
CREATE POLICY "transactions_delete_own"
    ON public.transactions FOR DELETE
    TO authenticated
    USING (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 6. ANALYTICS RPC FUNCTIONS (SECURITY INVOKER — Respects RLS)
-- ----------------------------------------------------------------------------

-- 6.1 Ringkasan Bulanan + Perbandingan Bulan Sebelumnya + Total Saldo Aktif
CREATE OR REPLACE FUNCTION public.get_monthly_summary(
    p_year     INT,
    p_month    INT,
    p_timezone TEXT DEFAULT 'Asia/Jakarta'
)
RETURNS TABLE (
    year                 INT,
    month                INT,
    total_income         NUMERIC(15, 2),
    total_expense        NUMERIC(15, 2),
    net_cashflow         NUMERIC(15, 2),
    prev_month_income    NUMERIC(15, 2),
    prev_month_expense   NUMERIC(15, 2),
    total_wallet_balance NUMERIC(15, 2)
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_user_id    UUID := auth.uid();
    v_start      TIMESTAMPTZ;
    v_end        TIMESTAMPTZ;
    v_prev_start TIMESTAMPTZ;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Autentikasi diperlukan';
    END IF;

    IF p_month < 1 OR p_month > 12 THEN
        RAISE EXCEPTION 'Bulan tidak valid (%). Gunakan nilai 1-12.', p_month;
    END IF;

    IF p_year < 2000 OR p_year > 2100 THEN
        RAISE EXCEPTION 'Tahun tidak valid (%).', p_year;
    END IF;

    v_start      := make_date(p_year, p_month, 1)::TIMESTAMP AT TIME ZONE p_timezone;
    v_end        := (make_date(p_year, p_month, 1) + INTERVAL '1 month')::TIMESTAMP AT TIME ZONE p_timezone;
    v_prev_start := (make_date(p_year, p_month, 1) - INTERVAL '1 month')::TIMESTAMP AT TIME ZONE p_timezone;

    RETURN QUERY
    WITH monthly_agg AS (
        SELECT
            COALESCE(SUM(CASE WHEN t.transaction_date >= v_start AND t.transaction_date < v_end AND t.type = 'income' THEN t.amount ELSE 0 END), 0)::NUMERIC(15, 2) AS cur_income,
            COALESCE(SUM(CASE WHEN t.transaction_date >= v_start AND t.transaction_date < v_end AND t.type = 'expense' THEN t.amount ELSE 0 END), 0)::NUMERIC(15, 2) AS cur_expense,
            COALESCE(SUM(CASE WHEN t.transaction_date >= v_prev_start AND t.transaction_date < v_start AND t.type = 'income' THEN t.amount ELSE 0 END), 0)::NUMERIC(15, 2) AS prv_income,
            COALESCE(SUM(CASE WHEN t.transaction_date >= v_prev_start AND t.transaction_date < v_start AND t.type = 'expense' THEN t.amount ELSE 0 END), 0)::NUMERIC(15, 2) AS prv_expense
        FROM public.transactions t
        WHERE t.user_id = v_user_id
          AND t.type IN ('income', 'expense')
          AND t.transaction_date >= v_prev_start
          AND t.transaction_date < v_end
    ),
    wallet_agg AS (
        SELECT COALESCE(SUM(w.current_balance), 0)::NUMERIC(15, 2) AS total_bal
        FROM public.wallets w
        WHERE w.user_id = v_user_id
          AND w.is_archived = FALSE
    )
    SELECT
        p_year,
        p_month,
        m.cur_income,
        m.cur_expense,
        (m.cur_income - m.cur_expense)::NUMERIC(15, 2),
        m.prv_income,
        m.prv_expense,
        wa.total_bal
    FROM monthly_agg m
    CROSS JOIN wallet_agg wa;
END;
$$;

REVOKE ALL ON FUNCTION public.get_monthly_summary(INT, INT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_monthly_summary(INT, INT, TEXT) TO authenticated, service_role;

-- 6.2 Tren Arus Kas Beberapa Bulan Terakhir (Default 6 Bulan)
CREATE OR REPLACE FUNCTION public.get_monthly_cashflow_trend(
    p_months    INT  DEFAULT 6,
    p_end_year  INT  DEFAULT EXTRACT(YEAR FROM (NOW() AT TIME ZONE 'Asia/Jakarta'))::INT,
    p_end_month INT  DEFAULT EXTRACT(MONTH FROM (NOW() AT TIME ZONE 'Asia/Jakarta'))::INT,
    p_timezone  TEXT DEFAULT 'Asia/Jakarta'
)
RETURNS TABLE (
    year          INT,
    month         INT,
    month_start   DATE,
    total_income  NUMERIC(15, 2),
    total_expense NUMERIC(15, 2),
    net_cashflow  NUMERIC(15, 2)
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_user_id     UUID := auth.uid();
    v_end_month_d DATE;
    v_start_d     DATE;
    v_range_start TIMESTAMPTZ;
    v_range_end   TIMESTAMPTZ;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Autentikasi diperlukan';
    END IF;

    IF p_months < 1 OR p_months > 24 THEN
        RAISE EXCEPTION 'Jumlah bulan harus antara 1-24.';
    END IF;

    IF p_end_month < 1 OR p_end_month > 12 THEN
        RAISE EXCEPTION 'Bulan akhir tidak valid (%).', p_end_month;
    END IF;

    v_end_month_d := make_date(p_end_year, p_end_month, 1);
    v_start_d     := (v_end_month_d - ((p_months - 1) || ' months')::INTERVAL)::DATE;
    v_range_start := v_start_d::TIMESTAMP AT TIME ZONE p_timezone;
    v_range_end   := (v_end_month_d + INTERVAL '1 month')::TIMESTAMP AT TIME ZONE p_timezone;

    RETURN QUERY
    WITH month_series AS (
        SELECT gs::DATE AS m_date
        FROM generate_series(v_start_d, v_end_month_d, INTERVAL '1 month') AS gs
    ),
    tx_grouped AS (
        SELECT
            date_trunc('month', t.transaction_date AT TIME ZONE p_timezone)::DATE AS m_date,
            COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount ELSE 0 END), 0)::NUMERIC(15, 2) AS inc,
            COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount ELSE 0 END), 0)::NUMERIC(15, 2) AS exp
        FROM public.transactions t
        WHERE t.user_id = v_user_id
          AND t.type IN ('income', 'expense')
          AND t.transaction_date >= v_range_start
          AND t.transaction_date < v_range_end
        GROUP BY 1
    )
    SELECT
        EXTRACT(YEAR FROM ms.m_date)::INT,
        EXTRACT(MONTH FROM ms.m_date)::INT,
        ms.m_date,
        COALESCE(tg.inc, 0)::NUMERIC(15, 2),
        COALESCE(tg.exp, 0)::NUMERIC(15, 2),
        (COALESCE(tg.inc, 0) - COALESCE(tg.exp, 0))::NUMERIC(15, 2)
    FROM month_series ms
    LEFT JOIN tx_grouped tg ON tg.m_date = ms.m_date
    ORDER BY ms.m_date ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_monthly_cashflow_trend(INT, INT, INT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_monthly_cashflow_trend(INT, INT, INT, TEXT) TO authenticated, service_role;

-- 6.3 Breakdown Kategori Bulanan (Donut Chart & Peringkat)
CREATE OR REPLACE FUNCTION public.get_monthly_category_breakdown(
    p_year     INT,
    p_month    INT,
    p_type     public.category_type DEFAULT 'expense',
    p_timezone TEXT DEFAULT 'Asia/Jakarta'
)
RETURNS TABLE (
    category_id       UUID,
    category_name     TEXT,
    icon_name         TEXT,
    color_hex         TEXT,
    total_amount      NUMERIC(15, 2),
    transaction_count BIGINT,
    percentage        NUMERIC(5, 2)
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_start   TIMESTAMPTZ;
    v_end     TIMESTAMPTZ;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Autentikasi diperlukan';
    END IF;

    IF p_month < 1 OR p_month > 12 THEN
        RAISE EXCEPTION 'Bulan tidak valid (%). Gunakan nilai 1-12.', p_month;
    END IF;

    v_start := make_date(p_year, p_month, 1)::TIMESTAMP AT TIME ZONE p_timezone;
    v_end   := (make_date(p_year, p_month, 1) + INTERVAL '1 month')::TIMESTAMP AT TIME ZONE p_timezone;

    RETURN QUERY
    WITH category_totals AS (
        SELECT
            c.id AS cat_id,
            c.name AS cat_name,
            c.icon_name AS cat_icon,
            c.color_hex AS cat_color,
            SUM(t.amount)::NUMERIC(15, 2) AS cat_total,
            COUNT(t.id) AS tx_count
        FROM public.transactions t
        INNER JOIN public.categories c ON c.id = t.category_id
        WHERE t.user_id = v_user_id
          AND t.type::TEXT = p_type::TEXT
          AND t.transaction_date >= v_start
          AND t.transaction_date < v_end
        GROUP BY c.id, c.name, c.icon_name, c.color_hex
    )
    SELECT
        ct.cat_id,
        ct.cat_name,
        ct.cat_icon,
        ct.cat_color,
        ct.cat_total,
        ct.tx_count,
        CASE
            WHEN SUM(ct.cat_total) OVER () > 0
            THEN ROUND((ct.cat_total / SUM(ct.cat_total) OVER ()) * 100, 2)::NUMERIC(5, 2)
            ELSE 0::NUMERIC(5, 2)
        END
    FROM category_totals ct
    ORDER BY ct.cat_total DESC, ct.tx_count DESC, ct.cat_name ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_monthly_category_breakdown(INT, INT, public.category_type, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_monthly_category_breakdown(INT, INT, public.category_type, TEXT) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 7. REALTIME PUBLICATION (Idempotent)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        IF NOT EXISTS (
            SELECT 1 FROM pg_publication_tables
            WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'wallets'
        ) THEN
            ALTER PUBLICATION supabase_realtime ADD TABLE public.wallets;
        END IF;

        IF NOT EXISTS (
            SELECT 1 FROM pg_publication_tables
            WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'transactions'
        ) THEN
            ALTER PUBLICATION supabase_realtime ADD TABLE public.transactions;
        END IF;
    END IF;
END
$$;

-- ----------------------------------------------------------------------------
-- 8. TABLE & SCHEMA GRANTS (Least-Privilege for PostgREST Data API)
-- ----------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

REVOKE ALL ON TABLE
    public.profiles,
    public.wallets,
    public.categories,
    public.transactions
FROM PUBLIC, anon;

GRANT SELECT, UPDATE ON TABLE public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
    public.wallets,
    public.categories,
    public.transactions
TO authenticated;

GRANT ALL ON TABLE
    public.profiles,
    public.wallets,
    public.categories,
    public.transactions
TO service_role;
