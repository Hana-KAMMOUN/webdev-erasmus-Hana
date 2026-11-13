-- Migration 002: Prevent registrations for events that have already started (AC-23)

CREATE OR REPLACE FUNCTION check_event_not_started()
RETURNS TRIGGER AS $$
DECLARE
  event_start TIMESTAMPTZ;
BEGIN
  SELECT start_time INTO event_start
  FROM events
  WHERE id = NEW.event_id;

  IF event_start IS NOT NULL AND event_start <= clock_timestamp() THEN
    RAISE EXCEPTION 'Registration is closed because this event has already started.'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_check_event_not_started ON registrations;

CREATE TRIGGER trg_check_event_not_started
  BEFORE INSERT ON registrations
  FOR EACH ROW
  EXECUTE FUNCTION check_event_not_started();
