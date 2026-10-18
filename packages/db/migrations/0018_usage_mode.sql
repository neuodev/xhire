-- How each request reached its model: straight to the API, answered in the same call (direct;
-- Clef always), or through Anthropic's Batch API, billed at half the list prices (batch).
--
-- From here on the price columns hold the model's list prices, and cost_usd is what was billed:
-- the tokens at those prices, halved for a batch. A batched claude-sonnet-5-5 request of 10,000
-- input and 4,000 output tokens keeps input_price 2 and output_price 10, and costs
-- (10,000 × 2 + 4,000 × 10) / 1,000,000 × 0.5 = 0.03 USD.
--
-- Every row before this one is Clef's, sent directly, hence the default.
ALTER TABLE model_usage
ADD COLUMN mode TEXT NOT NULL DEFAULT 'direct' CHECK (mode IN ('direct', 'batch'));
