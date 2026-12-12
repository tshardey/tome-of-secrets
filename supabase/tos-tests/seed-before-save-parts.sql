-- Applied by scripts/test-db.sh (as postgres, committed) just before the
-- 20261212120000_tos-save-parts migration, to stand in for the saves that
-- already exist in production when the maintainer runs `supabase db push`.
-- seeded.test.sql then checks what the migration's backfill made of them.

insert into auth.users (id, email) values
  ('5eed0000-0000-0000-0000-00000000000a', 'seed-a@tos.test'),
  ('5eed0000-0000-0000-0000-00000000000b', 'seed-b@tos.test'),
  ('5eed0000-0000-0000-0000-00000000000c', 'seed-c@tos.test'),
  ('5eed0000-0000-0000-0000-00000000000d', 'seed-d@tos.test'),
  ('5eed0000-0000-0000-0000-00000000000e', 'seed-e@tos.test'),
  ('5eed0000-0000-0000-0000-00000000000f', 'seed-f@tos.test');

insert into public.tos_saves (user_id, data, snapshot_hash, schema_version, saved_at) values
  -- A typical save, including values that look empty but aren't.
  ('5eed0000-0000-0000-0000-00000000000a',
   '{"version": 20, "updatedAt": "2026-12-11T23:57:12.000Z", "data": {
      "formData": {"level": "6", "keeperName": "", "smp": "0"},
      "characterState": {"books": {"b1": {"title": "Dune", "cover": null}}, "series": null,
                         "dustyBlueprints": 0, "completedWings": [], "flag": false},
      "monthlyCompletedBooks": ["b1"]}}',
   'djb2-a', 20, '2026-12-11T23:57:12Z'),
  -- An old save with no version and no monthlyCompletedBooks.
  ('5eed0000-0000-0000-0000-00000000000b',
   '{"updatedAt": "2026-01-01T00:00:00.000Z", "data": {"formData": {"level": "1"}, "characterState": {}}}',
   'djb2-b', null, null),
  -- Nothing to split.
  ('5eed0000-0000-0000-0000-00000000000c', '{}', null, null, null),
  -- Odd shapes real data might hold: data not an object; null / non-object
  -- groups and a JSON-null monthlyCompletedBooks.
  ('5eed0000-0000-0000-0000-00000000000d', '{"version": 20, "data": [1, 2]}', null, 20, null),
  ('5eed0000-0000-0000-0000-00000000000e',
   '{"version": 20, "data": {"formData": null, "characterState": [1], "monthlyCompletedBooks": null}}', null, 20, null),
  ('5eed0000-0000-0000-0000-00000000000f', 'null', null, null, null);
