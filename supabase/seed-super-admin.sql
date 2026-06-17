-- Super admin: tucasales@gmail.com
-- Execute no SQL Editor APÓS criar o usuário em Authentication → Users

INSERT INTO public.app_config (app_name, super_admin_emails)
SELECT 'BarbeiroPro AI', ARRAY['tucasales@gmail.com']::text[]
WHERE NOT EXISTS (SELECT 1 FROM public.app_config);

UPDATE public.app_config
SET super_admin_emails = ARRAY['tucasales@gmail.com']::text[],
    updated_at = now();

INSERT INTO public.user_roles (user_id, role)
SELECT id, 'super_admin'::public.app_role
FROM auth.users
WHERE lower(email) = 'tucasales@gmail.com'
ON CONFLICT (user_id, role) DO NOTHING;

-- Verificar
SELECT super_admin_emails FROM public.app_config;
SELECT u.email, r.role
FROM auth.users u
JOIN public.user_roles r ON r.user_id = u.id
WHERE lower(u.email) = 'tucasales@gmail.com';
