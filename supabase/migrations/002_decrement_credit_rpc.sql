-- Credit Decrement RPC Function
-- Safely decrements credits_remaining by 1 only if credits > 0.
-- This uses a conditional UPDATE to prevent race conditions and negative credits.
--
-- Usage: SELECT decrement_credit(p_user_id := '<uuid>');

CREATE OR REPLACE FUNCTION public.decrement_credit(p_user_id UUID)
RETURNS void AS $$
BEGIN
  UPDATE public.profiles
  SET credits_remaining = credits_remaining - 1
  WHERE id = p_user_id
    AND credits_remaining > 0;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
