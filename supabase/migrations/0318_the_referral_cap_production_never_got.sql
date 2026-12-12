-- 0318: put back the referral cap from 0031 that production never got.
--
-- Found 10 Dec 2026 by the deploy-drift check: production's redeem_referral is
-- still the 0021 body. 0031's per-referrer cap (25 lifetime) was never applied,
-- so one account can mint credits with any number of throwaway invitees.
-- 0031 itself must NOT be re-run: it also carries an old
-- kick_discovery_on_new_niche that 0259 replaced.
--
-- This is 0031's redeem_referral, byte for byte in behaviour. Re-runnable
-- (create or replace); grants are kept by create or replace.
create or replace function public.redeem_referral(p_invitee uuid, p_code text, p_reward integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_referrer uuid; v_created timestamptz;
begin
  if p_reward is null or p_reward <= 0 then raise exception 'INVALID_REWARD'; end if;
  select id into v_referrer from public.profiles where referral_code = upper(btrim(p_code));
  if v_referrer is null then return jsonb_build_object('ok', false, 'reason', 'invalid_code'); end if;
  if v_referrer = p_invitee then return jsonb_build_object('ok', false, 'reason', 'self'); end if;
  select created_at into v_created from public.profiles where id = p_invitee;
  if v_created is null or v_created < now() - interval '14 days' then
    return jsonb_build_object('ok', false, 'reason', 'not_eligible');
  end if;
  -- Lifetime cap per referrer.
  if (select count(*) from public.referrals where referrer_id = v_referrer) >= 25 then
    return jsonb_build_object('ok', false, 'reason', 'referrer_cap');
  end if;
  begin
    insert into public.referrals (referrer_id, invitee_id, code, reward_credits)
    values (v_referrer, p_invitee, upper(btrim(p_code)), p_reward);
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'reason', 'already_redeemed');
  end;
  update public.profiles set credits = credits + p_reward where id = v_referrer;
  update public.profiles set credits = credits + p_reward where id = p_invitee;
  insert into public.credit_events (user_id, delta, reason) values
    (v_referrer, p_reward, 'referral_bonus'),
    (p_invitee, p_reward, 'referral_bonus');
  return jsonb_build_object('ok', true, 'reward', p_reward);
end;
$$;
