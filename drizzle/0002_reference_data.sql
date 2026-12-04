-- Reference data every installation needs. Idempotent, so it is safe on databases
-- where a seed script already inserted some of these rows.

INSERT INTO vehicle_categories (code, name) VALUES
  ('motorcycle', 'Motorcycle'),
  ('car', 'Car'),
  ('rickshaw', 'Rickshaw / loader'),
  ('commercial', 'Pickup, van & truck'),
  ('tractor', 'Tractor')
ON CONFLICT (code) DO NOTHING;
--> statement-breakpoint

INSERT INTO part_categories (name)
SELECT c.name FROM (VALUES
  ('Engine'), ('Clutch & transmission'), ('Brakes'), ('Suspension & steering'), ('Electrical & ignition'),
  ('Filters'), ('Lighting & body'), ('Cooling'), ('Exhaust'), ('Fuel system'), ('Chain & sprocket'),
  ('Bearings'), ('Gaskets & seals'), ('Tyres & wheels'), ('Lubricants & fluids'), ('Cables'), ('Accessories')
) AS c(name)
WHERE NOT EXISTS (
  SELECT 1 FROM part_categories p WHERE p.tenant_id IS NULL AND p.parent_id IS NULL AND lower(p.name) = lower(c.name)
);
