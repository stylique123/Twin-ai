-- 0324: let an edit project actually PAUSE for the creator's review.
--
-- 0102 (review gate) added the `awaiting_review` stage: its transition trigger
-- allows directing -> awaiting_review -> compiling, the reconciler skips it, and
-- submit_review requires it. But nobody widened the status CHECK from 0078, so
-- the first project the gate tries to pause raises a check violation and the
-- edit fails. Confirmed on prod 11 Dec 2026 (read-only): edit_projects_status_check
-- still lists only the 0078 values. Harmless while the gate is off, fatal the
-- moment it is turned on.
--
-- Pure widening: every existing row already satisfies the new list, so the
-- re-add validates instantly and nothing else changes.

alter table public.edit_projects drop constraint if exists edit_projects_status_check;

alter table public.edit_projects add constraint edit_projects_status_check
  check (status in ('queued','inspecting','transcribing','analyzing','directing',
                    'awaiting_review',
                    'compiling','rendering','validating','completed','failed','cancelled'));
