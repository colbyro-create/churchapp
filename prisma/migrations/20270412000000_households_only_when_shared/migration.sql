-- Households only when shared (docs/07 § 121).
-- Until now every self-made record got a household of its own (§ 119), so
-- people looked "already in a household" when someone tried to add them.
-- Close every household that has only one person in it — unless it has an
-- open invite or a family request waiting — and leave that person in no
-- household. Nothing is deleted: the household is soft-deleted (deleted_at)
-- and the person's own record is untouched.
CREATE TEMP TABLE solo_households AS
SELECT h.id
FROM households h
WHERE h.deleted_at IS NULL
  AND (
    SELECT count(*) FROM household_members hm
    JOIN people p ON p.id = hm.person_id AND p.deleted_at IS NULL
    WHERE hm.household_id = h.id
  ) = 1
  AND NOT EXISTS (
    SELECT 1 FROM household_invites i
    WHERE i.household_id = h.id AND i.accepted_at IS NULL
      AND i.revoked_at IS NULL AND i.expires_at > now()
  )
  AND NOT EXISTS (
    SELECT 1 FROM household_requests r
    WHERE r.household_id = h.id AND r.decided_at IS NULL
  );

UPDATE people SET household_id = NULL
WHERE household_id IN (SELECT id FROM solo_households);

DELETE FROM household_members
WHERE household_id IN (SELECT id FROM solo_households);

UPDATE households SET deleted_at = now(), primary_person_id = NULL
WHERE id IN (SELECT id FROM solo_households);

DROP TABLE solo_households;
