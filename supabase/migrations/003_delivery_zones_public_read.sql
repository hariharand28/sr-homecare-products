-- Allow guests and authenticated customers to read active delivery zones
-- so district and PIN code dropdowns populate for all accounts.

ALTER TABLE public.delivery_zones ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'delivery_zones'
      AND policyname = 'delivery_zones_select_active'
  ) THEN
    CREATE POLICY delivery_zones_select_active
      ON public.delivery_zones
      FOR SELECT
      TO anon, authenticated
      USING (is_active = true);
  END IF;
END $$;
