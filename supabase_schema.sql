    -- TRAVELLEDGER PRO: DATABASE SYNC & REPAIR SCRIPT
    -- RUN THIS IN SUPABASE SQL EDITOR TO FIX "COLUMN NOT FOUND" ERRORS

    -- 1. Ensure the Currency Enum exists
    DO $$ 
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'currency_enum') THEN
            CREATE TYPE public.currency_enum AS ENUM ('SAR', 'PKR');
        END IF;
    END $$;

    -- 2. Ensure the Accounts table has the branding columns
    ALTER TABLE public.accounts 
    ADD COLUMN IF NOT EXISTS currency public.currency_enum NOT NULL DEFAULT 'PKR',
    ADD COLUMN IF NOT EXISTS company_name TEXT,
    ADD COLUMN IF NOT EXISTS contact_number TEXT,
    ADD COLUMN IF NOT EXISTS logo_url TEXT;

    -- 2.1 Haji Master Table
    CREATE TABLE IF NOT EXISTS public.haji_master (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        haji_id TEXT UNIQUE NOT NULL,
        full_name TEXT NOT NULL,
        passport_number TEXT UNIQUE, -- Removed NOT NULL to allow multiple NULLs for manual entries
        contact_number TEXT,
        nationality TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
    );

    -- Grant permissions for Haji Master
    ALTER TABLE public.haji_master DISABLE ROW LEVEL SECURITY;
    GRANT ALL ON public.haji_master TO anon, authenticated, service_role;

    -- 3. Ensure App Config has all necessary columns
    ALTER TABLE public.app_config 
    ADD COLUMN IF NOT EXISTS font_size INTEGER DEFAULT 16,
    ADD COLUMN IF NOT EXISTS account_name_case TEXT DEFAULT 'Sentence Case',
    ADD COLUMN IF NOT EXISTS banks JSONB DEFAULT '[]',
    ADD COLUMN IF NOT EXISTS auto_backup_enabled BOOLEAN DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS auto_backup_interval_enabled BOOLEAN DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS auto_backup_interval_hours INTEGER DEFAULT 6,
    ADD COLUMN IF NOT EXISTS show_hotels_list BOOLEAN DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS auto_refresh_enabled BOOLEAN DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS auto_refresh_interval_minutes INTEGER DEFAULT 5,
    ADD COLUMN IF NOT EXISTS hotel_policies_show BOOLEAN DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS hotel_policies_text TEXT DEFAULT 'The usual check-in time is 2:00/4:00 PM hours however this might vary from hotel to hotel and with different destinations.\n\nRooms may not be available for early check-in, unless especially required in advance. However, luggage may be deposited at the hotel reception and collected once the room is allotted.\n\nNote that reservation may be canceled automatically after 18:00 hours if hotel is not informed about the approximate time of late arrivals.\n\nThe usual checkout time is at 12:00 hours however this might vary from hotel to hotel and with different destinations. Any late checkout may involve additional charges. Please check with the hotel reception in advance.\n\nFor any specific queries related to a particular hotel, kindly reach out to local support team for further assistance';

    -- 4. Ensure Ledger Entries has the voucher_num column for better tracking
    ALTER TABLE public.ledger_entries 
    ADD COLUMN IF NOT EXISTS voucher_num TEXT DEFAULT '-';

    -- 4.1 Update voucher_type_enum to include missing types
    DO $$
    DECLARE
        v_type TEXT;
    BEGIN
        IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'voucher_type_enum') THEN
            FOR v_type IN SELECT * FROM unnest(ARRAY['AV', 'RV', 'PV'])
            LOOP
                IF NOT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid WHERE t.typname = 'voucher_type_enum' AND e.enumlabel = v_type) THEN
                    EXECUTE 'ALTER TYPE public.voucher_type_enum ADD VALUE ' || quote_literal(v_type);
                END IF;
            END LOOP;
        END IF;
    END $$;

    -- 5. Re-establish the Dashboard View (depends on currency/balance)
    DROP VIEW IF EXISTS public.dashboard_stats;
    CREATE VIEW public.dashboard_stats AS
    SELECT 
        COALESCE(SUM(CASE WHEN type = 'CUSTOMER' AND balance > 0 THEN balance ELSE 0 END), 0) as total_receivables,
        COALESCE(SUM(CASE WHEN type = 'VENDOR' AND balance < 0 THEN ABS(balance) ELSE 0 END), 0) as total_payables,
        (SELECT COALESCE(SUM(total_amount_pkr), 0) FROM public.vouchers WHERE type IN ('HV', 'TV', 'VV', 'TK', 'AV')) as total_revenue,
        COALESCE(SUM(CASE WHEN type = 'CASH_BANK' THEN balance ELSE 0 END), 0) as total_cash_bank
    FROM public.accounts;

    -- 6. Efficient Account Balance Sync System
    -- This ensures the 'balance' column in 'accounts' and 'balance_after' in 'ledger_entries' stay in sync.
    
    -- First, drop ALL existing triggers to ensure a clean state
    DO $$ 
    DECLARE 
        r RECORD;
    BEGIN
        FOR r IN (SELECT trigger_name FROM information_schema.triggers WHERE event_object_table = 'ledger_entries' AND trigger_schema = 'public') LOOP
            EXECUTE 'DROP TRIGGER IF EXISTS ' || quote_ident(r.trigger_name) || ' ON public.ledger_entries';
        END LOOP;
    END $$;

    -- 7. RECALCULATE ALL BALANCES (The Source of Truth)
    -- Added SECURITY DEFINER to ensure it runs with full permissions
    CREATE OR REPLACE FUNCTION public.recalculate_all_balances()
    RETURNS void AS $$
    BEGIN
        -- Update head balances from the sum of ledger entries
        UPDATE public.accounts a
        SET balance = COALESCE((
            SELECT SUM(debit - credit)
            FROM public.ledger_entries
            WHERE account_id = a.id
        ), 0)
        WHERE true;

        -- Update running balances (balance_after) using window functions
        UPDATE public.ledger_entries le
        SET balance_after = sub.running_bal
        FROM (
            SELECT id, account_id, SUM(debit - credit) OVER (PARTITION BY account_id ORDER BY date ASC, id ASC) as running_bal
            FROM public.ledger_entries
        ) sub
        WHERE le.id = sub.id;
    END;
    $$ LANGUAGE plpgsql SECURITY DEFINER;

    -- 8. ROW-LEVEL SYNC TRIGGER
    -- This is more reliable for knowing which account to update.
    -- Added SECURITY DEFINER to fix permission issues.
    CREATE OR REPLACE FUNCTION public.sync_account_balances_fn()
    RETURNS TRIGGER AS $$
    DECLARE
        target_account_id UUID;
    BEGIN
        -- Prevent infinite recursion
        IF pg_trigger_depth() > 1 THEN
            RETURN NULL;
        END IF;

        target_account_id := COALESCE(NEW.account_id, OLD.account_id);

        -- 1. Update the specific account's head balance
        UPDATE public.accounts
        SET balance = (
            SELECT COALESCE(SUM(debit - credit), 0)
            FROM public.ledger_entries
            WHERE account_id = target_account_id
        )
        WHERE id = target_account_id;

        -- 2. Update running balances for ONLY this account
        UPDATE public.ledger_entries le
        SET balance_after = sub.running_bal
        FROM (
            SELECT id, SUM(debit - credit) OVER (ORDER BY date ASC, id ASC) as running_bal
            FROM public.ledger_entries
            WHERE account_id = target_account_id
        ) sub
        WHERE le.id = sub.id AND le.account_id = target_account_id;

        RETURN NULL;
    END;
    $$ LANGUAGE plpgsql SECURITY DEFINER;

    CREATE TRIGGER trg_sync_account_balances
    AFTER INSERT OR UPDATE OR DELETE ON public.ledger_entries
    FOR EACH ROW EXECUTE FUNCTION public.sync_account_balances_fn();

    -- Run it once to fix current data
    SELECT public.recalculate_all_balances();

    -- 9. UPDATE BRANDING (Optional, sets new defaults)
    UPDATE public.app_config 
    SET company_name = 'Hashmi Travel Solutions',
        app_subtitle = 'Travel Solutions by Shuja Anwar',
        company_phone = '0313-2710182',
        company_cell = '0313-2710182',
        company_email = 'Shujaanwaar@gmail.com'
    WHERE id = '00000000-0000-0000-0000-000000000001';

    -- 10. Ensure Extensions
    CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

    -- 11. Haji Action Resolutions Table
    CREATE TABLE IF NOT EXISTS public.haji_action_resolutions (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        haji_id TEXT NOT NULL, -- haji_id from haji_master OR Pax Name
        action_key TEXT NOT NULL,
        voucher_id UUID,
        resolved_at TIMESTAMPTZ DEFAULT NOW(),
        resolved_by TEXT,
        UNIQUE(haji_id, action_key, voucher_id)
    );

    -- Indexes for faster lookups
    CREATE INDEX IF NOT EXISTS idx_haji_resolutions_haji_id ON public.haji_action_resolutions(haji_id);
    CREATE INDEX IF NOT EXISTS idx_haji_resolutions_action_key ON public.haji_action_resolutions(action_key);

    ALTER TABLE public.haji_action_resolutions DISABLE ROW LEVEL SECURITY;
    GRANT ALL ON public.haji_action_resolutions TO anon, authenticated, service_role;

    -- Add explicit policy just in case RLS gets enabled or for better compatibility
    DO $$ 
    BEGIN
        CREATE POLICY "Allow all access to haji_action_resolutions" ON public.haji_action_resolutions
            FOR ALL USING (true) WITH CHECK (true);
    EXCEPTION
        WHEN duplicate_object THEN NULL;
    END $$;

    -- 12. DETAILED ACCOMMODATION VOUCHER MODULE (ALL-IN-ONE TABLES)
    ALTER TABLE public.app_config
      ADD COLUMN IF NOT EXISTS detailed_voucher_prefix TEXT DEFAULT 'UB-',
      ADD COLUMN IF NOT EXISTS detailed_voucher_urdu_terms JSONB DEFAULT '[]';

    CREATE TABLE IF NOT EXISTS public.detailed_vouchers (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      voucher_no TEXT UNIQUE NOT NULL,
      manual_no TEXT,
      booking_ref TEXT,
      date DATE NOT NULL DEFAULT CURRENT_DATE,
      customer_id UUID REFERENCES public.accounts(id),
      vendor_id UUID REFERENCES public.accounts(id),
      brand_name TEXT,
      type_label TEXT DEFAULT 'ALL IN ONE TRAVEL VOUCHER',
      package_name TEXT,
      package_code TEXT,
      whatsapp TEXT,
      family_head TEXT,
      status TEXT DEFAULT 'Draft',
      special_instructions TEXT,
      terms_json JSONB DEFAULT '[]',
      visa_details JSONB,
      ticket_details JSONB,
      currency TEXT DEFAULT 'PKR',
      roe NUMERIC DEFAULT 1,
      customer_amount NUMERIC DEFAULT 0,
      vendor_amount NUMERIC DEFAULT 0,
      income_account_id UUID REFERENCES public.accounts(id),
      show_rates_on_document BOOLEAN DEFAULT FALSE,
      audit_log JSONB DEFAULT '[]',
      created_by TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );

    ALTER TABLE public.detailed_vouchers
      ADD COLUMN IF NOT EXISTS booking_ref TEXT,
      ADD COLUMN IF NOT EXISTS visa_details JSONB,
      ADD COLUMN IF NOT EXISTS ticket_details JSONB,
      ADD COLUMN IF NOT EXISTS currency TEXT DEFAULT 'PKR',
      ADD COLUMN IF NOT EXISTS roe NUMERIC DEFAULT 1,
      ADD COLUMN IF NOT EXISTS customer_amount NUMERIC DEFAULT 0,
      ADD COLUMN IF NOT EXISTS vendor_amount NUMERIC DEFAULT 0,
      ADD COLUMN IF NOT EXISTS income_account_id UUID REFERENCES public.accounts(id),
      ADD COLUMN IF NOT EXISTS show_rates_on_document BOOLEAN DEFAULT FALSE;

    CREATE TABLE IF NOT EXISTS public.voucher_mutamers (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      voucher_id UUID NOT NULL REFERENCES public.detailed_vouchers(id) ON DELETE CASCADE,
      sort_order INTEGER DEFAULT 0,
      passport TEXT,
      name TEXT NOT NULL,
      gender TEXT DEFAULT 'M',
      pax_type TEXT DEFAULT 'Adult',
      bed TEXT DEFAULT 'Yes',
      mofa_no TEXT,
      grp_no TEXT,
      visa_no TEXT,
      pnr TEXT
    );

    CREATE TABLE IF NOT EXISTS public.voucher_accommodations (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      voucher_id UUID NOT NULL REFERENCES public.detailed_vouchers(id) ON DELETE CASCADE,
      sort_order INTEGER DEFAULT 0,
      city TEXT,
      country TEXT,
      hotel TEXT,
      or_similar BOOLEAN DEFAULT FALSE,
      view TEXT,
      meal TEXT,
      meals JSONB DEFAULT '[]',
      conf_no TEXT,
      room_type TEXT,
      num_rooms INTEGER DEFAULT 1,
      adults INTEGER DEFAULT 2,
      children INTEGER DEFAULT 0,
      check_in_time_note TEXT DEFAULT '4:00 PM - 06:00 PM',
      checkin DATE,
      checkout DATE,
      nights INTEGER DEFAULT 0,
      customer_rate NUMERIC DEFAULT 0,
      vendor_rate NUMERIC DEFAULT 0,
      roe NUMERIC DEFAULT 1,
      vendor_id UUID REFERENCES public.accounts(id)
    );

    ALTER TABLE public.voucher_accommodations
      ADD COLUMN IF NOT EXISTS country TEXT,
      ADD COLUMN IF NOT EXISTS meals JSONB DEFAULT '[]',
      ADD COLUMN IF NOT EXISTS num_rooms INTEGER DEFAULT 1,
      ADD COLUMN IF NOT EXISTS adults INTEGER DEFAULT 2,
      ADD COLUMN IF NOT EXISTS children INTEGER DEFAULT 0,
      ADD COLUMN IF NOT EXISTS check_in_time_note TEXT DEFAULT '4:00 PM - 06:00 PM',
      ADD COLUMN IF NOT EXISTS customer_rate NUMERIC DEFAULT 0,
      ADD COLUMN IF NOT EXISTS vendor_rate NUMERIC DEFAULT 0,
      ADD COLUMN IF NOT EXISTS roe NUMERIC DEFAULT 1,
      ADD COLUMN IF NOT EXISTS vendor_id UUID REFERENCES public.accounts(id);

    CREATE TABLE IF NOT EXISTS public.voucher_transports (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      voucher_id UUID NOT NULL REFERENCES public.detailed_vouchers(id) ON DELETE CASCADE,
      sort_order INTEGER DEFAULT 0,
      travel_date DATE,
      sector TEXT,
      custom_label TEXT,
      vehicle TEXT,
      num_vehicles INTEGER DEFAULT 1,
      is_multi_sector BOOLEAN DEFAULT FALSE,
      sub_sectors JSONB DEFAULT '[]',
      transporter TEXT,
      type TEXT,
      driver_name TEXT,
      driver_contact TEXT,
      transport_booked BOOLEAN DEFAULT FALSE,
      confirmed_vendor_name TEXT,
      description TEXT,
      customer_rate NUMERIC DEFAULT 0,
      vendor_rate NUMERIC DEFAULT 0,
      roe NUMERIC DEFAULT 1,
      vendor_id UUID REFERENCES public.accounts(id)
    );

    ALTER TABLE public.voucher_transports
      ADD COLUMN IF NOT EXISTS sector TEXT,
      ADD COLUMN IF NOT EXISTS custom_label TEXT,
      ADD COLUMN IF NOT EXISTS vehicle TEXT,
      ADD COLUMN IF NOT EXISTS num_vehicles INTEGER DEFAULT 1,
      ADD COLUMN IF NOT EXISTS is_multi_sector BOOLEAN DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS sub_sectors JSONB DEFAULT '[]',
      ADD COLUMN IF NOT EXISTS driver_name TEXT,
      ADD COLUMN IF NOT EXISTS driver_contact TEXT,
      ADD COLUMN IF NOT EXISTS transport_booked BOOLEAN DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS confirmed_vendor_name TEXT,
      ADD COLUMN IF NOT EXISTS customer_rate NUMERIC DEFAULT 0,
      ADD COLUMN IF NOT EXISTS vendor_rate NUMERIC DEFAULT 0,
      ADD COLUMN IF NOT EXISTS roe NUMERIC DEFAULT 1,
      ADD COLUMN IF NOT EXISTS vendor_id UUID REFERENCES public.accounts(id);

    CREATE TABLE IF NOT EXISTS public.voucher_flights (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      voucher_id UUID NOT NULL REFERENCES public.detailed_vouchers(id) ON DELETE CASCADE,
      sort_order INTEGER DEFAULT 0,
      direction TEXT NOT NULL DEFAULT 'departure',
      flight_no TEXT,
      airline TEXT,
      pnr TEXT,
      sector TEXT,
      dep_datetime TEXT,
      arr_datetime TEXT
    );

    ALTER TABLE public.voucher_flights
      ADD COLUMN IF NOT EXISTS airline TEXT,
      ADD COLUMN IF NOT EXISTS pnr TEXT;

    ALTER TABLE public.detailed_vouchers DISABLE ROW LEVEL SECURITY;
    ALTER TABLE public.voucher_mutamers DISABLE ROW LEVEL SECURITY;
    ALTER TABLE public.voucher_accommodations DISABLE ROW LEVEL SECURITY;
    ALTER TABLE public.voucher_transports DISABLE ROW LEVEL SECURITY;
    ALTER TABLE public.voucher_flights DISABLE ROW LEVEL SECURITY;

    GRANT ALL ON public.detailed_vouchers TO anon, authenticated, service_role;
    GRANT ALL ON public.voucher_mutamers TO anon, authenticated, service_role;
    GRANT ALL ON public.voucher_accommodations TO anon, authenticated, service_role;
    GRANT ALL ON public.voucher_transports TO anon, authenticated, service_role;
    GRANT ALL ON public.voucher_flights TO anon, authenticated, service_role;

    -- 13. CRITICAL: FORCE SCHEMA CACHE RELOAD
    -- TIMESTAMP: 2026-11-30 07:00:00
    NOTIFY pgrst, 'reload schema';
