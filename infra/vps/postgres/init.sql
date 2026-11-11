-- Runs once, when Postgres starts on an empty data directory: Temporal's two databases, owned by
-- its user. Their tables come from the temporal-schema service.
--   temporal_history     its state: workflows, their histories, timers, task queues
--   temporal_visibility  its index of workflows, which the UI lists and searches
CREATE DATABASE temporal_history OWNER temporal;
CREATE DATABASE temporal_visibility OWNER temporal;
