-- 040 — 2FA obligatoire immédiatement pour tous les admins (anciens et nouveaux) : fin du délai de grâce.
-- Retour arrière temporaire (ex. admin bloqué) : select admin.security_set_mfa_deadline(<admin>, now() + interval '1 day');
--   ou, depuis le SQL Editor : update admin.security_settings set mfa_enforce_after = now() + interval '1 day' where id = 1;
update admin.security_settings set mfa_enforce_after = now() where id = 1;
