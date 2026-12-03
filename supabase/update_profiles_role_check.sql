-- Run in Supabase SQL editor
-- Adds universal + all new business types to profiles_role_check

ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_role_check;

ALTER TABLE profiles ADD CONSTRAINT profiles_role_check CHECK (
  role IN (
    'admin',
    'universal',
    'restaurant', 'restaurant_staff',
    'grooming', 'grooming_staff',
    'landscaping', 'landscaping_staff',
    'contractor', 'contractor_staff',
    'spa', 'spa_staff',
    'clinic', 'clinic_staff',
    'gym', 'gym_staff',
    'photography', 'photography_staff',
    'auto', 'cleaning', 'realestate',
    'foodtruck', 'other'
  )
);
