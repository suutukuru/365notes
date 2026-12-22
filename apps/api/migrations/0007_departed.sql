-- 退会した人の作品の持ち主。退会すると、その人の作品はみなこの一つに付けかえる（だれのものだったかは残さない）。
-- account の行がないのでログインはできず、ユーザーIDが空なので、書き手のページも開けない
INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt")
VALUES ('departed', '', 'departed@invalid', 0, '2026-12-22T00:00:00.000Z', '2026-12-22T00:00:00.000Z');
INSERT INTO profiles (user_id, handle, display_name, created_at, updated_at)
VALUES ('departed', '', '退会した書き手', '2026-12-22T00:00:00.000Z', '2026-12-22T00:00:00.000Z');
