-- An application's charges, cancelled ones too, which transactions_charge leaves out: a fresh run
-- of the application workflow reads them to rebuild its Temporal state (Applications.getFullState).
CREATE INDEX transactions_by_application ON transactions (application_id, stage)
WHERE kind = 'charge';
