-- WIDGET-02: the calendar says „keine, eine, mehrere“ instead of a number.
-- Only texts still carrying the former default change; own wording stays.
UPDATE availability_widget_settings
SET settings = jsonb_set(settings, '{levels,available,label}', '"Mehrere Fotoboxen verfügbar"')
WHERE settings #>> '{levels,available,label}' = 'Verfügbar';
UPDATE availability_widget_settings
SET settings = jsonb_set(settings, '{levels,booked,label}', '"Keine Fotobox verfügbar"')
WHERE settings #>> '{levels,booked,label}' = 'Ausgebucht';
